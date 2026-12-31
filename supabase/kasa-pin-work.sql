-- Serwerowy etap ewidencji pracy. Uruchomić po kasa-pin-management.sql.
begin;
create or replace function kasa_private.work_ready() returns boolean
language sql stable set search_path='' as $$
 select public.kasa_pin_management_ready() and not exists (
   select 1 from unnest(array['public.shifts','public.app_settings']) t
   cross join unnest(array['anon','authenticated']) r
   where pg_catalog.has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE')
      or pg_catalog.has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE')
 );
$$;

create or replace function public.kasa_pin_work_read(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'name',s.name,'role',p.role,'staff',p.staff_id,'store',p.store_id,
   'shift',(select to_jsonb(w) from public.shifts w where w.store_id=p.store_id and w.closed_at is null
            order by w.opened_at desc,w.id desc limit 1),
   'settings',(select value from public.app_settings where store_id=p.store_id and key='work_settings'),
   'grants',(select value from public.app_settings where store_id=p.store_id and key='overtime_grants')
 )
 from public.kasa_pin_session(p_token) p join public.staff s on s.id=p.staff_id
 where kasa_private.work_ready() and p.role<>'viewer';
$$;

create or replace function public.kasa_pin_work_close_read(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select work || jsonb_build_object(
   'close_receipts',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.receipts r
     where r.store_id=work->>'store' and r.created_at >= (work->'shift'->>'opened_at')::timestamptz),'[]'::jsonb),
   'close_refunds',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.refunds r
     where r.store_id=work->>'store' and r.created_at >= (work->'shift'->>'opened_at')::timestamptz),'[]'::jsonb),
   'close_coupons',coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from public.coupons c
     where c.store_id=work->>'store' and (c.created_at >= (work->'shift'->>'opened_at')::timestamptz
       or c.used_at >= (work->'shift'->>'opened_at')::timestamptz)),'[]'::jsonb)
 )
 from public.kasa_pin_work_read(p_token) work
 where public.kasa_pin_ready() and work->>'role' in ('owner','manager') and work->'shift'<>'null'::jsonb;
$$;
revoke all on function public.kasa_pin_work_close_read(text) from public,anon,authenticated;
grant execute on function public.kasa_pin_work_close_read(text) to service_role;

create or replace function public.kasa_pin_work_save(p_token text,p_before jsonb,p_shift jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare actor record;
declare expected jsonb;
declare next_shift public.shifts%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role<>'viewer';
 if not found then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 expected := case when p_before ? 'close_receipts' then public.kasa_pin_work_close_read(p_token)
                 else public.kasa_pin_work_read(p_token) end;
 if expected is null then return 'denied'; end if;
 if expected is distinct from p_before then return 'conflict'; end if;
 next_shift := jsonb_populate_record(null::public.shifts,p_shift);
 if next_shift.store_id is distinct from actor.store_id then return 'denied'; end if;
 if expected->'shift' = 'null'::jsonb then
   if actor.role not in ('owner','manager') or next_shift.opened_by_id is distinct from actor.staff_id
      or next_shift.closed_at is not null or next_shift.work is distinct from '[]'::jsonb then return 'denied'; end if;
   insert into public.shifts(id,store_id,opened_at,opened_by_id,opened_by_name,work)
     values(next_shift.id,next_shift.store_id,next_shift.opened_at,next_shift.opened_by_id,next_shift.opened_by_name,next_shift.work);
 else
   if next_shift.id is distinct from expected->'shift'->>'id' then return 'denied'; end if;
   if next_shift.closed_at is not null then
     if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
     if not (p_before ? 'close_receipts') or actor.role not in ('owner','manager')
        or next_shift.closed_by_id is distinct from actor.staff_id or next_shift.report is null then return 'denied'; end if;
     update public.shifts set work=next_shift.work,closed_at=next_shift.closed_at,
       closed_by_id=next_shift.closed_by_id,closed_by_name=next_shift.closed_by_name,report=next_shift.report
       where id=next_shift.id and store_id=actor.store_id and closed_at is null;
   else
     update public.shifts set work=next_shift.work where id=next_shift.id and store_id=actor.store_id and closed_at is null;
   end if;
   if not found then return 'conflict'; end if;
 end if;
 return 'ok';
end $$;

revoke all on function kasa_private.work_ready() from public,anon,authenticated,service_role;
revoke all on function public.kasa_pin_work_read(text),public.kasa_pin_work_save(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_work_read(text),public.kasa_pin_work_save(text,jsonb,jsonb) to service_role;
commit;
