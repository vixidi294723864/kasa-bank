-- Staging after kasa-pin-pay.sql. Set the private payout baseline only after reconciling historical payroll.
begin;
create table if not exists kasa_private.payout_cutovers (
 store_id text primary key references public.stores(id), payroll_after timestamptz not null
);
create table if not exists kasa_private.payout_batches (
 id uuid primary key, store_id text not null references public.stores(id), actor text not null,
 period text not null, items jsonb not null, result jsonb, created_at timestamptz not null default now()
);
create unique index if not exists payout_pending_store on kasa_private.payout_batches(store_id) where result is null;
create table if not exists kasa_private.payout_sources (
 store_id text not null, staff_id text not null, source text not null,
 batch uuid not null references kasa_private.payout_batches(id),
 primary key(store_id,staff_id,source)
);
revoke all on kasa_private.payout_cutovers,kasa_private.payout_batches,kasa_private.payout_sources
 from public,anon,authenticated,service_role;

create or replace function public.kasa_pin_payout_sources(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'snapshot',reports,
   'cutoff',c.payroll_after,
   'adjustments',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.pay_bonuses a
     where a.store_id=c.store_id and a.created_at>=c.payroll_after and a.staff_id in
       (select x->>'id' from jsonb_array_elements(reports->'staff') x)),'[]'::jsonb),
   'claims',coalesce((select jsonb_agg(jsonb_build_array(a.staff_id,a.source) order by a.staff_id,a.source)
     from kasa_private.payout_sources a where a.store_id=c.store_id),'[]'::jsonb)
 )
 from public.kasa_pin_reports(p_token) reports
 join kasa_private.payout_cutovers c on c.store_id=reports->'work'->>'store'
 where reports is not null;
$$;

create or replace function public.kasa_pin_payout_read(p_token text,p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',b.id,'storeId',b.store_id,'period',b.period,'items',b.items,'result',b.result)
 from public.kasa_pin_session(p_token) p join kasa_private.payout_batches b on b.store_id=p.store_id
 where public.kasa_pin_ready() and (p.role='owner' or (p.role='manager' and b.actor=p.staff_id))
 and case when p_id is null then b.result is null else b.id=p_id end;
$$;

create or replace function public.kasa_pin_payout_reserve(
 p_token text,p_id uuid,p_before jsonb,p_period text,p_items jsonb,p_claims jsonb
) returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare current jsonb;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager');
 if not found or not public.kasa_pin_ready() then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 if exists(select 1 from kasa_private.payout_batches where store_id=actor.store_id and result is null) then return 'conflict'; end if;
 current := public.kasa_pin_payout_sources(p_token);
 if current is null then return 'denied'; end if;
 if current is distinct from p_before then return 'conflict'; end if;
 insert into kasa_private.payout_batches(id,store_id,actor,period,items)
 values(p_id,actor.store_id,actor.staff_id,p_period,p_items) on conflict(id) do nothing;
 if not found then return 'conflict'; end if;
 insert into kasa_private.payout_sources(store_id,staff_id,source,batch)
 select actor.store_id,x->>0,x->>1,p_id from jsonb_array_elements(p_claims) x;
 return 'ok';
end $$;

create or replace function public.kasa_pin_payout_finish(p_token text,p_id uuid,p_result jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor record;
declare batch kasa_private.payout_batches%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager');
 if not found or not public.kasa_pin_ready() then return null; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 select * into batch from kasa_private.payout_batches where id=p_id and store_id=actor.store_id;
 if not found or (actor.role='manager' and batch.actor<>actor.staff_id) then return null; end if;
 if batch.result is null then
   if p_result->>'id' is distinct from p_id::text or p_result->>'orderId' is null
      or jsonb_typeof(p_result->'items') is distinct from 'array' then return null; end if;
   update kasa_private.payout_batches set result=p_result where id=p_id;
   delete from kasa_private.payout_sources s where s.batch=p_id
     and not exists(select 1 from jsonb_array_elements(p_result->'items') x
       where x->>'staffId'=s.staff_id and x->>'status'='paid');
 end if;
 return public.kasa_pin_payout_read(p_token,p_id);
end $$;

revoke all on function public.kasa_pin_payout_sources(text),public.kasa_pin_payout_read(text,uuid),
 public.kasa_pin_payout_reserve(text,uuid,jsonb,text,jsonb,jsonb),public.kasa_pin_payout_finish(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_payout_sources(text),public.kasa_pin_payout_read(text,uuid),
 public.kasa_pin_payout_reserve(text,uuid,jsonb,text,jsonb,jsonb),public.kasa_pin_payout_finish(text,uuid,jsonb) to service_role;
commit;
