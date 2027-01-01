-- Zachowuje historyczne paragony card/cash i dopuszcza płatności bank.
begin;
alter table public.receipts
  drop constraint receipts_payment_check,
  add constraint receipts_payment_check check (payment in ('card', 'cash', 'bank'));
commit;
