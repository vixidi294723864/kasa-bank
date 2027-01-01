-- Ustaw wcześniej SET kasa.restore_batch na numer kopii. Odtworzenie jedynie do tabel tymczasowych.
begin;
do $$
declare snapshot kasa_private.backups%rowtype;
declare item record;
declare recovered jsonb;
begin
  select * into strict snapshot from kasa_private.backups where batch=current_setting('kasa.restore_batch')::bigint;
  if sha256(convert_to(snapshot.payload::text,'UTF8'))<>snapshot.digest then
    raise exception 'Nieprawidłowy skrót kopii kasy';
  end if;
  for item in select key,value from jsonb_each(snapshot.payload) loop
    execute format('create temporary table kasa_recovered (like public.%I)',item.key);
    execute format('insert into pg_temp.kasa_recovered select * from jsonb_populate_recordset(null::public.%I, $1)',item.key) using item.value;
    select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)),'[]'::jsonb) into recovered from pg_temp.kasa_recovered r;
    if recovered is distinct from item.value then
      raise exception 'Niespójne odtworzenie tabeli %',item.key;
    end if;
    drop table pg_temp.kasa_recovered;
  end loop;
end $$;
select (select count(*) from jsonb_object_keys(payload)) as verified_tables
from kasa_private.backups where batch=current_setting('kasa.restore_batch')::bigint;
rollback;
