-- Run as the database owner after staging verification and a write freeze.
-- In the same connection set kasa.restore_batch to the verified pre-cutover kasa-pin-backup batch.
-- No source rows, credentials or policies are recreated by this script.
begin;
do $$
declare batch kasa_private.backups%rowtype;
declare name text;
declare column_name text;
declare source_rows jsonb;
declare tables constant text[] := array[
 'admins','stores','staff','categories','products','discounts','promotions','customers',
 'coupons','app_settings','shifts','pay_rates','pay_bonuses','receipts','refunds'
];
begin
 select * into strict batch from kasa_private.backups as saved where saved.batch=pg_catalog.current_setting('kasa.restore_batch')::bigint;
 if sha256(convert_to(batch.payload::text,'UTF8')) is distinct from batch.digest then
   raise exception 'Kopia kasy jest niespójna';
 end if;

 foreach name in array tables loop
   execute format('lock table public.%I in access exclusive mode',name);
 end loop;
 if exists(select 1 from kasa_private.bank_checkouts where status='pending')
   or exists(select 1 from kasa_private.payout_batches where result is null) then
   raise exception 'Najpierw uzgodnij płatności i wypłaty';
 end if;

 foreach name in array tables loop
   execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)),''[]''::jsonb) from public.%I r',name)
     into source_rows;
   if source_rows is distinct from batch.payload->name then
     raise exception 'Dane tabeli % zmieniły się od wykonania kopii', name;
   end if;
   execute format('revoke all on table public.%I from public,anon,authenticated',name);
   for column_name in select a.attname from pg_catalog.pg_attribute a
      where a.attrelid=format('public.%I',name)::regclass and a.attnum>0 and not a.attisdropped
   loop
     execute format('revoke all (%I) on table public.%I from public,anon,authenticated',column_name,name);
   end loop;
 end loop;
 if not public.kasa_pin_ready() then raise exception 'Role publiczne nadal mają uprawnienia do kasy'; end if;
end $$;

-- Minimum privileges needed by the direct server-side PostgREST queries.
grant select(id,name,address,points_percent,paper_width,blocked),update(blocked) on public.stores to service_role;
grant select(id,name,role,store_id) on public.staff to service_role;
grant select(id,store_id,first_name,last_name,number,points,created_at) on public.customers to service_role;
grant select(id,total,created_at) on public.receipts to service_role;
select public.kasa_pin_ready() as cutover_ready;

-- Uprawnienia dla starego UI przez przekaźnik /api/kasa-db.
grant all on
  public.admins, public.stores, public.staff, public.categories, public.products,
  public.discounts, public.promotions, public.customers, public.coupons,
  public.app_settings, public.shifts, public.pay_rates, public.pay_bonuses,
  public.receipts, public.refunds
to service_role;
commit;
