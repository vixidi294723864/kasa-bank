-- W tej samej sesji wcześniej ustaw bank.restore_batch na numer kopii.
-- Próba odtworzenia w tabeli tymczasowej. Pokazuje wyłącznie liczniki.
begin;
create temporary table bank_recovered (like public.bank_records including all) on commit drop;
insert into bank_recovered(id,data,updated_at)
select id,data,updated_at from bank_private.snapshots
where batch=current_setting('bank.restore_batch')::bigint;
do $$
begin
 if not exists(select 1 from bank_recovered where id='demo') or exists(
   select 1 from bank_recovered r join bank_private.snapshots s using(id)
   where s.batch=current_setting('bank.restore_batch')::bigint
     and (sha256(convert_to(r.data::text,'UTF8'))<>s.digest or r.updated_at<>s.updated_at)
 ) then raise exception 'Nie udało się zweryfikować odtworzenia'; end if;
end $$;
select count(*) as documents, sum(jsonb_array_length(data->'accounts')) as accounts,
 sum(jsonb_array_length(data->'txs')) as transactions,
 sum(jsonb_array_length(data->'kasaLinks')) as links from bank_recovered;
rollback;
