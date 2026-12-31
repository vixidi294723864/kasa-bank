-- Staging after kasa-pin-sale.sql. Server prepares the authorized reports and totals.
begin;
create or replace function public.kasa_pin_reports(p_token text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'work',public.kasa_pin_work_read(p_token),
   'shifts',coalesce((select jsonb_agg(to_jsonb(w) order by w.closed_at desc,w.id)
     from public.shifts w where w.store_id=p.store_id and w.closed_at is not null),'[]'::jsonb),
   'staff',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'role',s.role) order by s.id)
     from public.staff s where s.store_id=p.store_id and s.role in ('manager','seller')
     and (p.role='owner' or s.role='seller' or s.id=p.staff_id)),'[]'::jsonb),
   'bonuses',coalesce((select jsonb_object_agg(b.staff_id,b.total) from (
     select a.staff_id,sum(case when a.kind='penalty' then -a.amount else a.amount end) total
     from public.pay_bonuses a join public.staff s on s.id=a.staff_id and s.store_id=a.store_id
     where a.store_id=p.store_id and s.role in ('manager','seller')
       and (p.role='owner' or s.role='seller' or s.id=p.staff_id)
     group by a.staff_id
   ) b),'{}'::jsonb)
 )
 from public.kasa_pin_session(p_token) p
 where p.role in ('owner','manager') and public.kasa_pin_ready();
$$;

create or replace function public.kasa_pin_report_save(p_token text,p_id text,p_before jsonb,p_work jsonb,p_report jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare current_report jsonb;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager');
 if not found or not public.kasa_pin_ready() then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 if public.kasa_pin_work_read(p_token) is distinct from p_work then return 'conflict'; end if;
 select report into current_report from public.shifts where id=p_id and store_id=actor.store_id and closed_at is not null for update;
 if not found or current_report is null then return 'denied'; end if;
 if current_report is distinct from p_before then return 'conflict'; end if;
 if p_report->>'status'='submitted' and current_report->>'status' in ('draft','rejected') then
   null;
 elsif actor.role='owner' and current_report->>'status'='submitted' and p_report->>'status' in ('approved','rejected') then
   null;
 else return 'denied'; end if;
 update public.shifts set report=p_report where id=p_id and store_id=actor.store_id;
 return 'ok';
end $$;
revoke all on function public.kasa_pin_reports(text),public.kasa_pin_report_save(text,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_reports(text),public.kasa_pin_report_save(text,text,jsonb,jsonb,jsonb) to service_role;
commit;
