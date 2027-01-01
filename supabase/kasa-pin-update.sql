-- Addytywny grant dla serwera banku do rozliczenia gotówki kasy (UP-21).
-- Tylko odczyt zwrotów; anon i authenticated bez zmian.
begin;
grant select on public.refunds to service_role;
commit;
