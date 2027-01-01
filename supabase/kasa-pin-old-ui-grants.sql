-- Uprawnienia dla starego UI (przekaźnik /api/kasa-db).
-- Zastosuj po kasa-pin-cutover.sql na produkcji.
grant usage on schema public to service_role;
grant all on
  public.admins, public.stores, public.staff, public.categories, public.products,
  public.discounts, public.promotions, public.customers, public.coupons,
  public.app_settings, public.shifts, public.pay_rates, public.pay_bonuses,
  public.receipts, public.refunds
to service_role;
PY