-- BankSawrk: nowe tabele banku (prefiks bank_). Nie rusza tabel kasy.
-- bank_records: cały stan banku (konta, karty, przelewy, kody, lokaty, kredyty, podatki, wypłaty)
-- Nowa instalacja wymaga również bank-cutover.sql przed uruchomieniem serwera.
create table if not exists bank_records (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table bank_records enable row level security;

revoke all on table bank_records from public, anon, authenticated;
drop policy if exists "bank_anon_all" on bank_records;
grant select, insert, update on table bank_records to service_role;
