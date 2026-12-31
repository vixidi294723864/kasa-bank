-- Apply after re-running kasa-pin.sql, kasa-pin-work.sql, kasa-pin-sale.sql and kasa-pin-cron.sql on staging.
begin;
create or replace function public.kasa_pin_checkout_read(p_token text,p_operation uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('operation',j.operation_id,'storeId',j.store_id,'status',j.status,'amount',j.amount,
   'receipt',case when j.status='paid' then j.payload->'receipt' end)
 from public.kasa_pin_session(p_token) p join kasa_private.bank_checkouts j on j.store_id=p.store_id
 where public.kasa_pin_ready() and (p.role in ('owner','manager') or (p.role='seller' and p.staff_id=j.staff_id))
 and case when p_operation is null then j.status='pending' else j.operation_id=p_operation end;
$$;

create or replace function public.kasa_pin_checkout_reserve(
 p_token text,p_operation uuid,p_digest text,p_before jsonb,p_data jsonb
) returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare reserved kasa_private.bank_checkouts%rowtype;
declare sale_receipt public.receipts%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
 if not found or not public.kasa_pin_ready() then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 select * into reserved from kasa_private.bank_checkouts where operation_id=p_operation;
 if found then
   if reserved.store_id=actor.store_id and reserved.staff_id=actor.staff_id and reserved.digest=p_digest
     then return 'ok'; end if;
   return 'conflict';
 end if;
 if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
 sale_receipt := jsonb_populate_record(null::public.receipts,p_data->'receipt');
 if sale_receipt.id is distinct from 'rcp_'||p_operation::text
   or sale_receipt.store_id is distinct from actor.store_id or sale_receipt.staff_id is distinct from actor.staff_id
   or sale_receipt.payment is distinct from 'card' or coalesce(sale_receipt.total,0)<=0 then return 'denied'; end if;
 if public.kasa_pin_sale_read(p_token,sale_receipt.customer_id,null) is distinct from p_before then return 'conflict'; end if;
 insert into kasa_private.bank_checkouts(operation_id,store_id,staff_id,digest,amount,payload)
 values(p_operation,actor.store_id,actor.staff_id,p_digest,sale_receipt.total,p_data)
 on conflict (operation_id) do nothing;
 if not found then return 'conflict'; end if;
 return 'ok';
end $$;

create or replace function public.kasa_pin_checkout_finish(p_token text,p_operation uuid,p_outcome text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;
declare reserved kasa_private.bank_checkouts%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
 if not found or not public.kasa_pin_ready() or p_outcome is null
   or p_outcome not in ('paid','declined','cancelled') then return null; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 select * into reserved from kasa_private.bank_checkouts where operation_id=p_operation and store_id=actor.store_id;
 if not found or (actor.role='seller' and actor.staff_id<>reserved.staff_id) then return null; end if;
 if reserved.status='pending' then
   if p_outcome='paid' then
     perform kasa_private.checkout_insert(jsonb_populate_record(null::public.receipts,reserved.payload->'receipt'),reserved.payload);
   end if;
   update kasa_private.bank_checkouts set status=p_outcome where operation_id=p_operation;
 end if;
 return public.kasa_pin_checkout_read(p_token,p_operation);
end $$;

create or replace function public.kasa_pin_checkout_actor(p_token text,p_operation uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.kasa_pin_ready() and exists (
  select 1 from public.kasa_pin_session(p_token) p join kasa_private.bank_checkouts j
    on j.store_id=p.store_id and j.staff_id=p.staff_id
  where j.operation_id=p_operation and j.status='pending' and p.role in ('owner','manager','seller')
 );
$$;
revoke all on function public.kasa_pin_checkout_actor(text,uuid) from public,anon,authenticated;
grant execute on function public.kasa_pin_checkout_actor(text,uuid) to service_role;

revoke all on function public.kasa_pin_checkout_read(text,uuid),
 public.kasa_pin_checkout_reserve(text,uuid,text,jsonb,jsonb),public.kasa_pin_checkout_finish(text,uuid,text) from public,anon,authenticated;
grant execute on function public.kasa_pin_checkout_read(text,uuid),
 public.kasa_pin_checkout_reserve(text,uuid,text,jsonb,jsonb),public.kasa_pin_checkout_finish(text,uuid,text) to service_role;
commit;
