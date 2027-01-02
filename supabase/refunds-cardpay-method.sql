-- Narrow migration: allow refunds.method = 'cardpay' for confirmed CardPay refunds.
-- Preserves existing 'points' and 'cash' rows. Apply once; safe to re-run.
begin;
alter table public.refunds drop constraint if exists refunds_method_check;
alter table public.refunds
  add constraint refunds_method_check check (method in ('points', 'cash', 'cardpay'));
commit;
