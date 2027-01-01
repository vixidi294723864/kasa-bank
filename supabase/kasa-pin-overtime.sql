-- Staging after kasa-pin-pay.sql. All grant changes serialize with work, sales and reports.
begin;
create or replace function public.kasa_pin_overtime_read(p_token text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('work',w,'staff',coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'role',s.role) order by s.id)
    from public.staff s where s.store_id=w->>'store' and s.role in ('manager','seller')
 ),'[]'::jsonb))
 from public.kasa_pin_work_read(p_token) w
 where w is not null and public.kasa_pin_ready();
$$;

create or replace function public.kasa_pin_overtime_save(
 p_token text,p_operation uuid,p_digest text,p_before jsonb,p_grants jsonb
) returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare prev jsonb;
declare current_snapshot jsonb;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
 if not found or not public.kasa_pin_ready() then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 prev := public.kasa_pin_sale_result(p_token,p_operation,p_digest);
 if prev is not null then return prev->>'status'; end if;
 current_snapshot := public.kasa_pin_overtime_read(p_token);
 if current_snapshot is null then return 'denied'; end if;
 if current_snapshot is distinct from p_before then return 'conflict'; end if;
 if jsonb_typeof(p_grants) is distinct from 'array' then return 'denied'; end if;
 insert into public.app_settings(store_id,key,value)
   values(actor.store_id,'overtime_grants',p_grants)
   on conflict(store_id,key) do update set value=excluded.value,updated_at=now();
 insert into kasa_private.pos_operations(store_id,operation_id,staff_id,digest,result)
   values(actor.store_id,p_operation,actor.staff_id,p_digest,'{"status":"ok"}');
 return 'ok';
end $$;
revoke all on function public.kasa_pin_overtime_read(text),public.kasa_pin_overtime_save(text,uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_overtime_read(text),public.kasa_pin_overtime_save(text,uuid,text,jsonb,jsonb) to service_role;
commit;
