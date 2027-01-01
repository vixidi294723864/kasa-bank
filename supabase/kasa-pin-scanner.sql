-- Staging: authorized pairing, scoped to the same staff and store on both screens.
begin;
create table if not exists kasa_private.scan_pairs (
 id uuid primary key, code text not null, store_id text not null, staff_id text not null,
 pos_token text not null, phone_token text, expires_at timestamptz not null
);
create unique index if not exists kasa_scan_actor_code on kasa_private.scan_pairs(staff_id,code);
create table if not exists kasa_private.scan_events (
 id bigint generated always as identity primary key,
 pair_id uuid not null references kasa_private.scan_pairs on delete cascade,
 event_id uuid not null, barcode text not null, unique(pair_id,event_id)
);
revoke all on kasa_private.scan_pairs,kasa_private.scan_events from public,anon,authenticated,service_role;

create or replace function public.kasa_pin_scan(
 p_token text,p_action text,p_pair uuid default null,p_code text default null,p_event uuid default null,
 p_barcode text default null,p_after bigint default 0
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;
declare pair kasa_private.scan_pairs%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
 if not found or not public.kasa_pin_ready() then return '{"status":"denied"}'; end if;
 if p_action='open' then
   if p_pair is null or p_code !~ '^[0-9]{6}$' then return '{"status":"denied"}'; end if;
   perform 1 from kasa_private.people where staff_id=actor.staff_id for update;
   delete from kasa_private.scan_pairs where expires_at<=now() or (staff_id=actor.staff_id and pos_token=p_token);
   if (select count(*) from kasa_private.scan_pairs where staff_id=actor.staff_id)>=3 then return '{"status":"limit"}'; end if;
   insert into kasa_private.scan_pairs(id,code,store_id,staff_id,pos_token,expires_at)
     values(p_pair,p_code,actor.store_id,actor.staff_id,p_token,now()+interval '30 minutes') on conflict do nothing;
   if not found then return '{"status":"limit"}'; end if;
   return jsonb_build_object('status','ok','pair',p_pair,'code',p_code);
 end if;
 select * into pair from kasa_private.scan_pairs p
 where p.store_id=actor.store_id and p.staff_id=actor.staff_id and p.expires_at>now()
   and ((p_action='join' and p.code=p_code) or (p_action<>'join' and p.id=p_pair))
   and exists(select 1 from public.kasa_pin_session(p.pos_token)) for update;
 if not found then return '{"status":"denied"}'; end if;
 case p_action
 when 'join' then
   if pair.pos_token=p_token or (pair.phone_token is not null and pair.phone_token<>p_token
        and exists(select 1 from public.kasa_pin_session(pair.phone_token))) then return '{"status":"denied"}'; end if;
   update kasa_private.scan_pairs set phone_token=p_token where id=pair.id;
   return jsonb_build_object('status','ok','pair',pair.id);
 when 'send' then
   if pair.phone_token is distinct from p_token or p_event is null or p_barcode !~ '^[A-Za-z0-9-]{1,64}$' then return '{"status":"denied"}'; end if;
   if exists(select 1 from kasa_private.scan_events where pair_id=pair.id and event_id=p_event) then return '{"status":"ok"}'; end if;
   if (select count(*) from kasa_private.scan_events where pair_id=pair.id)>=300 then return '{"status":"limit"}'; end if;
   insert into kasa_private.scan_events(pair_id,event_id,barcode) values(pair.id,p_event,p_barcode);
   return '{"status":"ok"}';
 when 'poll' then
   if pair.pos_token<>p_token then return '{"status":"denied"}'; end if;
   return jsonb_build_object('status','ok','events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id)
      from (select id,barcode from kasa_private.scan_events where pair_id=pair.id and id>p_after order by id limit 50) e),'[]'::jsonb));
 when 'close' then
   if pair.pos_token<>p_token then return '{"status":"denied"}'; end if;
   delete from kasa_private.scan_pairs where id=pair.id;
   return '{"status":"ok"}';
 else return '{"status":"denied"}';
 end case;
end $$;
revoke all on function public.kasa_pin_scan(text,text,uuid,text,uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.kasa_pin_scan(text,text,uuid,text,uuid,text,bigint) to service_role;
commit;
