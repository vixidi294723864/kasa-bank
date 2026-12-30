-- ============================================================================
-- KasaSklep – schemat bazy Supabase (PostgreSQL)
-- Jak użyć: Supabase -> SQL Editor -> New query -> wklej cały plik -> Run.
-- Potem uruchom supabase/seed.sql (dane sklepu demo: kategorie, produkty, pracownicy, rabaty, klienci).
--
-- Uwaga o bezpieczeństwie: aplikacja loguje użytkowników sama (login sklepu + PIN),
-- dlatego polityki RLS poniżej pozwalają kluczowi publicznemu (publishable sb_publishable_..., role anon)
-- na odczyt i zapis wierszy.
-- To wystarcza do nauki i zabawy. Nie przechowuj tu prawdziwych danych osobowych.
-- ============================================================================

-- Konta administratora systemu (warstwa 0)
create table if not exists admins (
  id text primary key,
  login text not null unique,
  password_hash text not null
);

-- Sklepy (warstwa 1: login i hasło sklepu)
create table if not exists stores (
  id text primary key,
  name text not null,
  address text not null default '',
  login text not null unique,
  password_hash text not null,
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  points_percent numeric(6, 2) not null default 5,
  paper_width int not null default 58,
  receipt_counter int not null default 0
);

-- Pracownicy kasy (warstwa 2: 4-cyfrowy PIN)
create table if not exists staff (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner', 'manager', 'seller', 'viewer')),
  pin_hash text not null,
  card_code text,
  created_at timestamptz not null default now()
);
-- Kod karty menedżera/właściciela (9 cyfr, zaczyna się od 8). Dla istniejących baz:
alter table staff add column if not exists card_code text;
create index if not exists staff_store_idx on staff (store_id);

-- Kategorie produktów
create table if not exists categories (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  name text not null,
  emoji text not null default '🛒',
  color text not null default '#e2e8f0',
  sort_order int not null default 0
);
create index if not exists categories_store_idx on categories (store_id);

-- Produkty (cena w groszach; VAT jako tekst: '23', '8', '5', '0', 'zw')
create table if not exists products (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  name text not null,
  price int not null,
  vat text not null default '23',
  category_id text not null,
  image text not null default '/images/placeholder.svg',
  by_weight boolean not null default false,
  unit text not null default 'szt',
  barcode text,
  created_at timestamptz not null default now()
);
create index if not exists products_store_idx on products (store_id);
create index if not exists products_barcode_idx on products (store_id, barcode);

-- Rabaty sklepu (kategoria „Rabaty” na kasie)
create table if not exists discounts (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  name text not null,
  type text not null check (type in ('percent', 'amount')),
  value numeric(12, 2) not null default 0
);
create index if not exists discounts_store_idx on discounts (store_id);

-- Promocje sklepu (zakładka „Promocje”: na artykuł, na zakupy, z kartą lojalnościową)
-- discount_type: percent | amount | amount_per_unit | bundle_price | next_free | next_penny | next_percent | next_price | next_amount
-- (next_* to promocja „kup N + M”: min_qty = N (sztuki w pełnej cenie), extra_qty = M (dodatkowe sztuki w promocji),
--  pełna grupa ma N+M sztuk; stare promocje 2+1 mają extra_qty = 1)
-- source: manual (właściciel/menedżer) albo auto (automat systemowy)
-- expires_at: koniec terminu (null = bez terminu), usage_limit: limit użyć (null = bez limitu), usage_count: ile razy użyto
create table if not exists promotions (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  name text not null default '',
  kind text not null default 'product' check (kind in ('product', 'cart', 'loyalty')),
  active boolean not null default true,
  product_id text,
  mode text not null default 'always',
  min_qty numeric(10, 3) not null default 1,
  extra_qty numeric(10, 3) not null default 1,
  threshold int not null default 0,
  scope text not null default 'all',
  category_id text,
  discount_type text not null default 'percent',
  value numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  source text not null default 'manual',
  expires_at timestamptz,
  usage_limit int,
  usage_count int not null default 0,
  auto_day text
);
create index if not exists promotions_store_idx on promotions (store_id);
-- Liczba dodatkowych sztuk M w promocji „kup N + M” (dla istniejących baz; domyślnie 1 = 2+1):
alter table promotions add column if not exists extra_qty numeric(10, 3) not null default 1;
-- Automatyczne promocje, wygasanie i limit użyć (dla istniejących baz):
alter table promotions add column if not exists source text not null default 'manual';
alter table promotions add column if not exists expires_at timestamptz;
alter table promotions add column if not exists usage_limit int;
alter table promotions add column if not exists usage_count int not null default 0;
alter table promotions add column if not exists auto_day text;

-- Kupony lojalnościowe (karta dla konkretnego klienta; type: percent | amount | bundle_price | next_free | free_product | penny_product | zloty_product)
-- status: active | used | cancelled (kupon po terminie jest wygasły – liczony z expires_at)
create table if not exists coupons (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  customer_id text not null,
  name text not null default '',
  type text not null default 'percent',
  value numeric(12, 2) not null default 0,
  product_id text,
  min_qty numeric(10, 3) not null default 1,
  extra_qty numeric(10, 3) not null default 1,
  status text not null default 'active',
  source text not null default 'manual',
  auto_day text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  used_at timestamptz,
  used_receipt_id text
);
create index if not exists coupons_store_idx on coupons (store_id, created_at desc);

-- Ustawienia sklepu w formacie JSON (automat promocji: auto_promo_settings, kupony: coupon_settings)
create table if not exists app_settings (
  store_id text not null references stores (id) on delete cascade,
  key text not null,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (store_id, key)
);

-- Klienci programu lojalnościowego
create table if not exists customers (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  number text not null,
  points numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (store_id, number)
);
create index if not exists customers_store_idx on customers (store_id);

-- Paragony (pozycje w kolumnie jsonb items)
create table if not exists receipts (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  number text not null,
  created_at timestamptz not null default now(),
  staff_id text not null,
  staff_name text not null,
  customer_id text,
  customer_name text,
  customer_number text,
  items jsonb not null default '[]'::jsonb,
  subtotal int not null default 0,
  discount_total int not null default 0,
  discount_label text not null default '',
  points_used numeric(12, 2) not null default 0,
  total int not null default 0,
  payment text not null default 'card' check (payment in ('card', 'cash')),
  cash_given int not null default 0,
  change int not null default 0,
  points_earned numeric(12, 2) not null default 0,
  refunded_total int not null default 0
);
create index if not exists receipts_store_idx on receipts (store_id, created_at desc);

-- Zwroty (pozycje w kolumnie jsonb items)
create table if not exists refunds (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  receipt_id text not null,
  receipt_number text not null,
  created_at timestamptz not null default now(),
  staff_id text not null,
  staff_name text not null,
  customer_id text,
  customer_name text,
  items jsonb not null default '[]'::jsonb,
  amount int not null default 0,
  method text not null default 'cash' check (method in ('points', 'cash'))
);
create index if not exists refunds_store_idx on refunds (store_id, created_at desc);


-- Zmiany pracy (otwierane/zamykane przez menedżera lub właściciela; jedna otwarta zmiana na raz).
-- work: praca pracowników (odcinki pracy i przerwy, jsonb), report: raport zmiany (jsonb).
create table if not exists shifts (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  opened_at timestamptz not null default now(),
  opened_by_id text not null,
  opened_by_name text not null,
  closed_at timestamptz,
  closed_by_id text,
  closed_by_name text,
  work jsonb not null default '[]'::jsonb,
  report jsonb,
  created_at timestamptz not null default now()
);
create index if not exists shifts_store_idx on shifts (store_id, opened_at desc);

-- Stawki godzinowe pracowników i menedżerów (grosze za godzinę); ustawia tylko właściciel.
create table if not exists pay_rates (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  staff_id text not null,
  hourly_rate int not null default 0,
  updated_at timestamptz not null default now(),
  unique (store_id, staff_id)
);
create index if not exists pay_rates_store_idx on pay_rates (store_id);

-- Premie i dodatki (bonus / allowance) do wypłaty; ustawia tylko właściciel.
create table if not exists pay_bonuses (
  id text primary key,
  store_id text not null references stores (id) on delete cascade,
  staff_id text not null,
  name text not null,
  amount int not null default 0,
  kind text not null default 'bonus',
  created_at timestamptz not null default now()
);
create index if not exists pay_bonuses_store_idx on pay_bonuses (store_id, staff_id);

-- ============================================================================
-- Dostęp dla klucza publicznego (publishable sb_publishable_... / anon; rola bazy: anon)
-- (aplikacja loguje użytkowników po stronie przeglądarki)
-- ============================================================================
grant usage on schema public to anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'admins', 'stores', 'staff', 'categories', 'products',
    'discounts', 'promotions', 'customers', 'coupons', 'app_settings', 'receipts', 'refunds',
    'shifts', 'pay_rates', 'pay_bonuses'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on table %I to anon, authenticated', t);
    execute format('drop policy if exists "kasasklep_anon_all" on %I', t);
    execute format(
      'create policy "kasasklep_anon_all" on %I for all to anon, authenticated using (true) with check (true)',
      t
    );
  end loop;
end $$;

-- ============================================================================
-- Konto administratora systemu: admin / admin123 (zmień hasło po pierwszym logowaniu!)
-- ============================================================================
insert into admins (id, login, password_hash)
values ('adm_system', 'admin', '4dc66699444eeb254e13eb82f4b16eb9ec55fd0e67d9586fb1732735b141bdb6')
on conflict (id) do nothing;

-- ============================================================================
-- Sklep demo: login "demo", hasło "sklep123" (pozycje, pracowników i klientów dodaje seed.sql)
-- ============================================================================
insert into stores (id, name, address, login, password_hash, blocked, points_percent, paper_width, receipt_counter)
values (
  'store_demo',
  'Sklep Demo Sawrka',
  'ul. Przykładowa 12, 00-001 Warszawa',
  'demo',
  'bcef309e7d32f54ae5d58564fb5dc7b2635445e0c21e68a6f6a2000c3d8b9f1c',
  false,
  5,
  58,
  0
)
on conflict (id) do nothing;

-- Sklep demo – pracownicy (właściciel 0000, menedżer 1111, sprzedawca 2222, podgląd raportów 3333)
insert into staff (id, store_id, name, role, pin_hash, card_code) values
  ('staff_owner',   'store_demo', 'Anna Kowalska',     'owner',   '553a0111279787b87d96c74f63a27980e97f3136d536e37bd804bef27d90a472', null),
  ('staff_manager', 'store_demo', 'Marek Nowak',       'manager', '5d4552c891021a0f412734a1e7e0e37e471b824004d68e6e0112216044a9f87d', null),
  ('staff_seller',  'store_demo', 'Kasia Wiśniewska',  'seller',  '637c2cb42eca9b8e880f3498d4fd3c9910e1c8f11d5d1268f174adafd0d79adb', null),
  ('staff_viewer',  'store_demo', 'Piotr Zieliński',   'viewer',  '9e5e0a231ab8fa5e93d047f2e39a86d4fe9eae82876d69e491bd748a6e5092a8', null)
on conflict (id) do nothing;

-- Sklep demo – rabaty
insert into discounts (id, store_id, name, type, value) values
  ('disc_loyal',  'store_demo', 'Karta lojalnościowa -10%', 'percent', 10),
  ('disc_week',   'store_demo', 'Promocja weekendowa -5%',  'percent', 5),
  ('disc_2zl',    'store_demo', 'Rabat 2 zł przy zakupach',  'amount',  200),
  ('disc_sale',   'store_demo', 'Wyprzedaż końcówek -20%',  'percent', 20)
on conflict (id) do nothing;

-- Sklep demo – klienci programu lojalnościowego
insert into customers (id, store_id, first_name, last_name, number, points) values
  ('cus_1', 'store_demo', 'Jan',    'Kowalski',     '12345678', 25.50),
  ('cus_2', 'store_demo', 'Maria',  'Nowak',        '23456781', 100.00),
  ('cus_3', 'store_demo', 'Piotr',  'Wiśniewski',   '34567812', 12.75),
  ('cus_4', 'store_demo', 'Anna',   'Wójcik',       '45678123', 0),
  ('cus_5', 'store_demo', 'Tomasz', 'Kamiński',     '56781234', 48.20),
  ('cus_6', 'store_demo', 'Zofia',  'Lewandowska',  '67812345', 7.90)
on conflict (id) do nothing;
