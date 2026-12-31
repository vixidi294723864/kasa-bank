begin;
create or replace function public.kasa_pin_cron_read(p_store text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'products',coalesce((select jsonb_agg(to_jsonb(p) order by id) from public.products p where p.store_id=s.id),'[]'::jsonb),
   'categories',coalesce((select jsonb_agg(to_jsonb(c) order by id) from public.categories c where c.store_id=s.id),'[]'::jsonb),
   'customers',coalesce((select jsonb_agg(to_jsonb(c) order by id) from public.customers c where c.store_id=s.id),'[]'::jsonb),
   'promotions',coalesce((select jsonb_agg(to_jsonb(p) order by id) from public.promotions p where p.store_id=s.id),'[]'::jsonb),
   'coupons',coalesce((select jsonb_agg(to_jsonb(c) order by id) from public.coupons c where c.store_id=s.id),'[]'::jsonb),
   'settings',coalesce((select jsonb_object_agg(a.key,a.value) from public.app_settings a
      where a.store_id=s.id and a.key in ('auto_promo_settings','coupon_settings')),'{}'::jsonb)
 )
 from public.stores s where s.id=p_store and not s.blocked and public.kasa_pin_ready();
$$;

create or replace function public.kasa_pin_cron_stores() returns text[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(id order by id),array[]::text[]) from public.stores
 where not blocked and public.kasa_pin_ready();
$$;

create or replace function public.kasa_pin_cron_commit(p_store text,p_before jsonb,p_promos jsonb,p_coupons jsonb,p_settings jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare item record;
declare current_snapshot jsonb;
begin
 perform 1 from public.stores where id=p_store for update;
 if kasa_private.checkout_pending(p_store) then return false; end if;
 current_snapshot := public.kasa_pin_cron_read(p_store);
 if current_snapshot is null or current_snapshot is distinct from p_before then return false; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.promotions,p_promos) p where p.store_id<>p_store or p.source<>'auto')
 or exists(select 1 from jsonb_populate_recordset(null::public.coupons,p_coupons) c where c.store_id<>p_store or c.source<>'auto'
   or not exists(select 1 from public.customers x where x.id=c.customer_id and x.store_id=p_store))
 then return false; end if;
 insert into public.promotions select * from jsonb_populate_recordset(null::public.promotions,p_promos);
 insert into public.coupons select * from jsonb_populate_recordset(null::public.coupons,p_coupons);
 for item in select key,value from jsonb_each(p_settings) loop
   if item.key not in ('auto_promo_settings','coupon_settings') then raise exception 'Unexpected automation setting'; end if;
   insert into public.app_settings(store_id,key,value) values(p_store,item.key,item.value)
     on conflict(store_id,key) do update set value=excluded.value,updated_at=now();
 end loop;
 return true;
end $$;
revoke all on function public.kasa_pin_cron_read(text),public.kasa_pin_cron_stores(),public.kasa_pin_cron_commit(text,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_cron_read(text),public.kasa_pin_cron_stores(),public.kasa_pin_cron_commit(text,jsonb,jsonb,jsonb,jsonb) to service_role;
commit;
