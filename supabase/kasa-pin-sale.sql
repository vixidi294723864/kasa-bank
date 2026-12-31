-- Isolated staging only. Run after management and work migrations.
begin;
create table if not exists kasa_private.pos_operations (
 store_id text not null, operation_id uuid not null, staff_id text not null, digest text not null,
 result jsonb not null, created_at timestamptz not null default now(),
 primary key(store_id,operation_id)
);
revoke all on kasa_private.pos_operations from public,anon,authenticated,service_role;

create or replace function public.kasa_pin_sale_read(p_token text, p_customer text, p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'work',public.kasa_pin_work_read(p_token),
   'counter',st.receipt_counter,'percent',st.points_percent,
   'categories',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.categories x where x.store_id=p.store_id),'[]'::jsonb),
   'products',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.products x where x.store_id=p.store_id),'[]'::jsonb),
   'discounts',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.discounts x where x.store_id=p.store_id),'[]'::jsonb),
   'promotions',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.promotions x where x.store_id=p.store_id),'[]'::jsonb),
   'customer',(select to_jsonb(c) from public.customers c where c.store_id=p.store_id and c.id=coalesce(
      p_customer,(select r.customer_id from public.receipts r where r.store_id=p.store_id and r.id=p_receipt
        and (p.role<>'seller' or r.staff_id=p.staff_id)))),
   'coupons',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.coupons x where x.store_id=p.store_id and x.customer_id=p_customer),'[]'::jsonb),
   'receipt',(select to_jsonb(r) from public.receipts r where r.store_id=p.store_id and r.id=p_receipt
      and (p.role<>'seller' or r.staff_id=p.staff_id))
 )
 from public.kasa_pin_session(p_token) p join public.stores st on st.id=p.store_id
 where p.role in ('owner','manager','seller') and public.kasa_pin_ready();
$$;

create or replace function public.kasa_pin_sale_result(p_token text,p_operation uuid,p_digest text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when l.staff_id=p.staff_id and l.digest=p_digest then l.result else '{"status":"conflict"}'::jsonb end
 from public.kasa_pin_session(p_token) p join kasa_private.pos_operations l on l.store_id=p.store_id
 where l.operation_id=p_operation and public.kasa_pin_ready();
$$;

create or replace function kasa_private.checkout_insert(next_receipt public.receipts,p_data jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
   update public.stores set receipt_counter=receipt_counter+1 where id=next_receipt.store_id;
   insert into public.receipts select next_receipt.*;
   update public.promotions set usage_count=coalesce(usage_count,0)+1,
     active=case when usage_limit>0 and coalesce(usage_count,0)+1>=usage_limit then false else active end
   where store_id=next_receipt.store_id and id in (select jsonb_array_elements_text(p_data->'promotion_ids'));
   if p_data->>'coupon_id' is not null then
     update public.coupons set status='used',used_at=next_receipt.created_at,used_receipt_id=next_receipt.id
       where id=p_data->>'coupon_id' and store_id=next_receipt.store_id and customer_id=next_receipt.customer_id and status='active';
     if not found then raise exception 'Coupon conflict'; end if;
   end if;
   if p_data->>'points' is not null then
     update public.customers set points=(p_data->>'points')::numeric
       where id=next_receipt.customer_id and store_id=next_receipt.store_id;
     if not found then raise exception 'Customer conflict'; end if;
   end if;
end $$;
revoke all on function kasa_private.checkout_insert(public.receipts,jsonb) from public,anon,authenticated,service_role;

create or replace function public.kasa_pin_sale_commit(
 p_token text,p_operation uuid,p_digest text,p_before jsonb,p_data jsonb,p_customer text default null,p_receipt text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;
declare prev jsonb;
declare next_receipt public.receipts%rowtype;
declare next_refund public.refunds%rowtype;
declare changed integer;
declare result jsonb;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
 if not found or not public.kasa_pin_ready() then return '{"status":"denied"}'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 prev := public.kasa_pin_sale_result(p_token,p_operation,p_digest);
 if prev is not null then return prev; end if;
 if kasa_private.checkout_pending(actor.store_id) then return '{"status":"conflict"}'; end if;
 prev := public.kasa_pin_sale_read(p_token,p_customer,p_receipt);
 if prev is null then return '{"status":"denied"}'; end if;
 if prev is distinct from p_before then return '{"status":"conflict"}'; end if;

 next_receipt := jsonb_populate_record(null::public.receipts,p_data->'receipt');
 if next_receipt.store_id is distinct from actor.store_id then return '{"status":"denied"}'; end if;
 if p_receipt is null then
   if next_receipt.staff_id is distinct from actor.staff_id then return '{"status":"denied"}'; end if;
   perform kasa_private.checkout_insert(next_receipt,p_data);
 else
   if next_receipt.id is distinct from p_receipt or prev->'receipt'='null'::jsonb then return '{"status":"denied"}'; end if;
   next_refund := jsonb_populate_record(null::public.refunds,p_data->'refund');
   if next_refund.store_id is distinct from actor.store_id or next_refund.staff_id is distinct from actor.staff_id
      or next_refund.receipt_id is distinct from p_receipt then return '{"status":"denied"}'; end if;
   update public.receipts set items=next_receipt.items,refunded_total=next_receipt.refunded_total
      where id=p_receipt and store_id=actor.store_id;
   insert into public.refunds select next_refund.*;
 end if;
 if p_receipt is not null and p_data->>'points' is not null then
   update public.customers set points=(p_data->>'points')::numeric where id=next_receipt.customer_id and store_id=actor.store_id;
   get diagnostics changed = row_count;
   if changed<>1 then raise exception 'Customer conflict'; end if;
 end if;
 result := jsonb_build_object('status','ok','receipt',p_data->'receipt','refund',p_data->'refund');
 insert into kasa_private.pos_operations(store_id,operation_id,staff_id,digest,result)
   values(actor.store_id,p_operation,actor.staff_id,p_digest,result);
 return result;
end $$;

create or replace function public.kasa_pin_sale_history(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id),'[]'::jsonb)
 from (select r.* from public.kasa_pin_session(p_token) p join public.receipts r on r.store_id=p.store_id
       where p.role in ('owner','manager','seller') and (p.role<>'seller' or r.staff_id=p.staff_id)
       and public.kasa_pin_ready() order by r.created_at desc,r.id limit 50) r;
$$;
revoke all on function public.kasa_pin_sale_history(text) from public,anon,authenticated;
grant execute on function public.kasa_pin_sale_history(text) to service_role;
revoke all on function public.kasa_pin_sale_read(text,text,text),public.kasa_pin_sale_result(text,uuid,text),
 public.kasa_pin_sale_commit(text,uuid,text,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.kasa_pin_sale_read(text,text,text),public.kasa_pin_sale_result(text,uuid,text),
 public.kasa_pin_sale_commit(text,uuid,text,jsonb,jsonb,text,text) to service_role;
commit;
