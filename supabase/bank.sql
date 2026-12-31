-- BankSawrk: nowe tabele banku (prefiks bank_). Nie rusza tabel kasy.
-- bank_records: cały stan banku (konta, karty, przelewy, kody, lokaty, kredyty, podatki, wypłaty)
-- trzymany jako jeden dokument JSON; zapis i odczyt przez klucz publiczny (anon).
create table if not exists bank_records (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table bank_records enable row level security;

grant select, insert, update, delete on table bank_records to anon, authenticated;

drop policy if exists "bank_anon_all" on bank_records;
create policy "bank_anon_all" on bank_records for all to anon, authenticated using (true) with check (true);
