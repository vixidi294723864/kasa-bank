-- Administracja promocjami, kuponami i ustawieniami automatu w trybie jednego PIN.
-- Wąskie polecenia: serwer wyznacza sklep i rolę, pilnuje blokady sklepu przy oczekującym rozliczeniu bankowym.
begin;

create or replace function public.kasa_pin_promotions_read(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'promotions',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at,x.id) from public.promotions x where x.store_id=p.store_id),'[]'::jsonb),
   'coupons',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id) from public.coupons x where x.store_id=p.store_id),'[]'::jsonb),
   'settings',coalesce((select jsonb_object_agg(a.key,a.value) from public.app_settings a where a.store_id=p.store_id and a.key in ('auto_promo_settings','coupon_settings')),'{}'::jsonb)
 )
 from public.kasa_pin_session(p_token) p
 where p.role in ('owner','manager') and public.kasa_pin_ready();
$$;
revoke all on function public.kasa_pin_promotions_read(text) from public,anon,authenticated;
grant execute on function public.kasa_pin_promotions_read(text) to service_role;

create or replace function public.kasa_pin_promotion_write(p_token text,p_work jsonb,p_id text,p_before jsonb,p_data jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare previous jsonb;
declare item public.promotions%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager');
 if not found or not public.kasa_pin_ready() or p_id is null or length(p_id) not between 1 and 100 then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
 if public.kasa_pin_work_read(p_token) is distinct from p_work then return 'conflict'; end if;
 select to_jsonb(x) into previous from public.promotions x where x.store_id=actor.store_id and x.id=p_id;
 if previous is distinct from p_before then return 'conflict'; end if;
 -- Promocje systemowe („Auto”) administruje tylko właściciel.
 if actor.role='manager' and ((previous is not null and previous->>'source'='auto') or (p_data is not null and p_data->>'source'='auto')) then return 'denied'; end if;
 if p_data is null then
   if previous is null then return 'ok'; end if;
   delete from public.promotions where id=p_id and store_id=actor.store_id;
   return 'ok';
 end if;
 item := jsonb_populate_record(null::public.promotions,p_data||jsonb_build_object('store_id',actor.store_id));
 if item.name is null or length(trim(item.name)) not between 1 and 150 or item.id is distinct from p_id then return 'denied'; end if;
 if item.kind not in ('product','cart','loyalty') or item.source not in ('manual','auto') then return 'denied'; end if;
 if item.product_id is not null and not exists(select 1 from public.products x where x.store_id=actor.store_id and x.id=item.product_id) then return 'denied'; end if;
 if item.category_id is not null and not exists(select 1 from public.categories x where x.store_id=actor.store_id and x.id=item.category_id) then return 'denied'; end if;
 if item.kind='product' and item.product_id is null then return 'denied'; end if;
 if item.scope in ('category','category_except') and item.category_id is null then return 'denied'; end if;
 if item.kind='loyalty' and item.scope='product' and item.product_id is null then return 'denied'; end if;
 if item.value is null or item.value<0 or item.value>100000000 or item.min_qty is null or item.min_qty<1 or item.extra_qty is null or item.extra_qty<1
    or item.threshold is null or item.threshold<0 then return 'denied'; end if;
 if item.discount_type in ('percent','next_percent') and item.value>100 then return 'denied'; end if;
 if item.discount_type not in ('percent','amount','amount_per_unit','bundle_price','next_free','next_penny','next_percent','next_price','next_amount') then return 'denied'; end if;
 if previous is null then
   if exists(select 1 from public.promotions x where x.id=p_id) then return 'conflict'; end if;
   insert into public.promotions(id,store_id,name,kind,active,product_id,mode,min_qty,extra_qty,threshold,scope,category_id,discount_type,value,source,expires_at,usage_limit,usage_count,auto_day)
   values(p_id,actor.store_id,trim(item.name),item.kind,item.active,item.product_id,item.mode,item.min_qty,item.extra_qty,item.threshold,item.scope,item.category_id,item.discount_type,item.value,item.source,item.expires_at,item.usage_limit,0,item.auto_day);
 else
   update public.promotions set name=trim(item.name),kind=item.kind,active=item.active,product_id=item.product_id,mode=item.mode,
     min_qty=item.min_qty,extra_qty=item.extra_qty,threshold=item.threshold,scope=item.scope,category_id=item.category_id,
     discount_type=item.discount_type,value=item.value,source=item.source,expires_at=item.expires_at,usage_limit=item.usage_limit,auto_day=item.auto_day
   where id=p_id and store_id=actor.store_id;
   if not found then return 'conflict'; end if;
 end if;
 return 'ok';
exception when unique_violation then return 'conflict';
when invalid_text_representation or check_violation or foreign_key_violation or not_null_violation then return 'denied';
end $$;
revoke all on function public.kasa_pin_promotion_write(text,jsonb,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_promotion_write(text,jsonb,text,jsonb,jsonb) to service_role;

create or replace function public.kasa_pin_coupon_write(p_token text,p_work jsonb,p_id text,p_before jsonb,p_data jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare previous jsonb;
declare item public.coupons%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role='owner';
 if not found or not public.kasa_pin_ready() or p_id is null or length(p_id) not between 1 and 100 then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
 if public.kasa_pin_work_read(p_token) is distinct from p_work then return 'conflict'; end if;
 select to_jsonb(x) into previous from public.coupons x where x.store_id=actor.store_id and x.id=p_id;
 if previous is distinct from p_before then return 'conflict'; end if;
 if p_data is null then
   if previous is null then return 'ok'; end if;
   delete from public.coupons where id=p_id and store_id=actor.store_id;
   return 'ok';
 end if;
 if previous is not null and previous->>'status'='used' then return 'conflict'; end if;
 item := jsonb_populate_record(null::public.coupons,p_data||jsonb_build_object('store_id',actor.store_id));
 if item.name is null or length(trim(item.name)) not between 1 and 200 or item.id is distinct from p_id then return 'denied'; end if;
 if item.type not in ('percent','amount','bundle_price','next_free','free_product','penny_product','zloty_product') then return 'denied'; end if;
 if item.status is null or item.status not in ('active','cancelled') then return 'denied'; end if;
 if item.source not in ('manual','auto') then return 'denied'; end if;
 if item.value is null or item.value<0 or item.value>100000000 or item.min_qty is null or item.min_qty<1 or item.extra_qty is null or item.extra_qty<1 then return 'denied'; end if;
 if item.type='percent' and item.value>100 then return 'denied'; end if;
 if item.type in ('bundle_price','next_free','free_product','penny_product','zloty_product') and item.product_id is null then return 'denied'; end if;
 if item.product_id is not null and not exists(select 1 from public.products x where x.store_id=actor.store_id and x.id=item.product_id) then return 'denied'; end if;
 if not exists(select 1 from public.customers x where x.store_id=actor.store_id and x.id=item.customer_id) then return 'denied'; end if;
 if previous is null then
   if exists(select 1 from public.coupons x where x.id=p_id) then return 'conflict'; end if;
   insert into public.coupons(id,store_id,customer_id,name,type,value,product_id,min_qty,extra_qty,status,source,auto_day,created_at,expires_at,used_at,used_receipt_id)
   values(p_id,actor.store_id,item.customer_id,trim(item.name),item.type,item.value,item.product_id,item.min_qty,item.extra_qty,item.status,item.source,item.auto_day,coalesce(item.created_at,now()),item.expires_at,null,null);
 else
   update public.coupons set customer_id=item.customer_id,name=trim(item.name),type=item.type,value=item.value,product_id=item.product_id,
     min_qty=item.min_qty,extra_qty=item.extra_qty,status=item.status,source=item.source,auto_day=item.auto_day,expires_at=item.expires_at
   where id=p_id and store_id=actor.store_id;
   if not found then return 'conflict'; end if;
 end if;
 return 'ok';
exception when unique_violation then return 'conflict';
when invalid_text_representation or check_violation or foreign_key_violation or not_null_violation then return 'denied';
end $$;
revoke all on function public.kasa_pin_coupon_write(text,jsonb,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_coupon_write(text,jsonb,text,jsonb,jsonb) to service_role;

create or replace function public.kasa_pin_setting_write(p_token text,p_work jsonb,p_key text,p_before jsonb,p_data jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare previous jsonb;
begin
 select * into actor from public.kasa_pin_session(p_token) where role='owner';
 if not found or not public.kasa_pin_ready() or p_key not in ('auto_promo_settings','coupon_settings') then return 'denied'; end if;
 if p_data is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>20000 then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
 if public.kasa_pin_work_read(p_token) is distinct from p_work then return 'conflict'; end if;
 select a.value into previous from public.app_settings a where a.store_id=actor.store_id and a.key=p_key;
 if previous is distinct from p_before then return 'conflict'; end if;
 insert into public.app_settings(store_id,key,value,updated_at) values(actor.store_id,p_key,p_data,now())
 on conflict(store_id,key) do update set value=excluded.value,updated_at=now();
 return 'ok';
end $$;
revoke all on function public.kasa_pin_setting_write(text,jsonb,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_setting_write(text,jsonb,text,jsonb,jsonb) to service_role;

commit;
