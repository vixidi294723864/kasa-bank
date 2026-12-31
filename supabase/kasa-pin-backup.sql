-- Uruchomić po zatrzymaniu zapisów, gdy kasa_private.backups już istnieje.
begin;
do $$
declare name text;
declare content jsonb;
declare snapshot jsonb := '{}'::jsonb;
declare snap_id bigint := txid_current();
begin
  foreach name in array array['admins','stores','staff','categories','products','discounts','promotions','customers','coupons','app_settings','shifts','pay_rates','pay_bonuses','receipts','refunds'] loop
    execute format('lock table public.%I in share mode',name);
  end loop;
  foreach name in array array['admins','stores','staff','categories','products','discounts','promotions','customers','coupons','app_settings','shifts','pay_rates','pay_bonuses','receipts','refunds'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)),''[]''::jsonb) from public.%I r',name) into content;
    snapshot := jsonb_set(snapshot,array[name],content);
  end loop;
  insert into kasa_private.backups values(snap_id,snapshot,sha256(convert_to(snapshot::text,'UTF8')));
end $$;
select txid_current() as backup_batch;
commit;
