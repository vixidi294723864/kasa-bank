-- Uruchamia właściciel bazy w oknie serwisowym po zatrzymaniu zapisów.
begin;
lock table public.bank_records in access exclusive mode;
create schema if not exists bank_private;
revoke all on schema bank_private from public, anon, authenticated, service_role;
create table if not exists bank_private.snapshots (
  batch bigint not null, id text not null, data jsonb not null,
  updated_at timestamptz not null, digest bytea not null,
  primary key(batch,id)
);
revoke all on bank_private.snapshots from public, anon, authenticated, service_role;
insert into bank_private.snapshots
select txid_current(), id, data, updated_at, sha256(convert_to(data::text,'UTF8'))
from public.bank_records;
do $$
begin
  if exists (
    select 1 from public.bank_records b full join
    (select * from bank_private.snapshots where batch=txid_current()) s using(id)
    where b.id is null or s.id is null or b.data is distinct from s.data
       or b.updated_at is distinct from s.updated_at
       or sha256(convert_to(b.data::text,'UTF8')) is distinct from s.digest
  ) then raise exception 'Kopia banku jest niespójna'; end if;
end $$;
revoke all on public.bank_records from public, anon, authenticated;
alter table public.bank_records enable row level security;
drop policy if exists bank_anon_all on public.bank_records;
grant select, insert, update on public.bank_records to service_role;
-- Produkcja może mieć odebrane domyślne uprawnienia roli serwisowej do tabel kasy.
-- Bank wymaga wyłącznie odczytu tych tabel; nie zmieniamy uprawnień anon kasy.
grant select on public.staff, public.stores, public.receipts to service_role;
create table if not exists bank_private.login_window (
  singleton boolean primary key check(singleton), started timestamptz not null, attempts integer not null
);
revoke all on bank_private.login_window from public, anon, authenticated, service_role;
create or replace function public.bank_login_allowed() returns boolean
language sql security definer set search_path='' as $$
  insert into bank_private.login_window as w values(true,now(),1)
  on conflict(singleton) do update set
    started=case when w.started<=now()-interval '1 minute' then now() else w.started end,
    attempts=case when w.started<=now()-interval '1 minute' then 1 else w.attempts+1 end
  returning attempts<=12;
$$;
revoke all on function public.bank_login_allowed() from public,anon,authenticated;
grant execute on function public.bank_login_allowed() to service_role;
create table if not exists bank_private.payment_window (
  singleton boolean primary key check(singleton), started timestamptz not null, attempts integer not null
);
revoke all on bank_private.payment_window from public, anon, authenticated, service_role;
create or replace function public.bank_payment_allowed() returns boolean
language sql security definer set search_path='' as $$
  insert into bank_private.payment_window as w values(true,now(),1)
  on conflict(singleton) do update set
    started=case when w.started<=now()-interval '1 minute' then now() else w.started end,
    attempts=case when w.started<=now()-interval '1 minute' then 1 else least(w.attempts+1,31) end
  returning attempts<=30;
$$;
revoke all on function public.bank_payment_allowed() from public,anon,authenticated;
grant execute on function public.bank_payment_allowed() to service_role;
select txid_current() as backup_batch, count(*) as verified_rows
from bank_private.snapshots where batch=txid_current();
commit;
