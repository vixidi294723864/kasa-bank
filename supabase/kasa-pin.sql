-- Addytywny etap. Nie zmienia istniejących tabel i nie przełącza ruchu.
begin;
create schema if not exists kasa_private;
revoke all on schema kasa_private from public,anon,authenticated,service_role;
create table if not exists kasa_private.people (
  staff_id text primary key, store_id text not null,
  role text not null check(role in ('owner','manager','seller','viewer')),
  pin text not null check(pin ~ '^[a-f0-9]{64}$'),
  active boolean not null default true,
  revision bigint not null default 1
);
create table if not exists kasa_private.sessions (
  token text primary key, staff_id text not null references kasa_private.people,
  revision bigint not null, expires_at timestamptz not null
);
create table if not exists kasa_private.pin_attempts (
  bucket text primary key, started timestamptz not null, attempts integer not null
);
create table if not exists kasa_private.bootstrap (
  singleton boolean primary key check(singleton), completed_at timestamptz not null
);
create table if not exists kasa_private.backups (
  batch bigint primary key, payload jsonb not null, digest bytea not null
);
create table if not exists kasa_private.bank_checkouts (
 operation_id uuid primary key, store_id text not null references public.stores(id),
 staff_id text not null, digest text not null, amount integer not null check (amount > 0),
 payload jsonb not null, status text not null default 'pending'
   check (status in ('pending','paid','declined','cancelled')),
 created_at timestamptz not null default now()
);
create unique index if not exists bank_checkout_pending_store on kasa_private.bank_checkouts(store_id)
 where status='pending';
create or replace function kasa_private.checkout_pending(p_store text) returns boolean
language sql security definer set search_path='' as $$
 select exists (select 1 from kasa_private.bank_checkouts where store_id=p_store and status='pending');
$$;
revoke all on function kasa_private.checkout_pending(text) from public,anon,authenticated,service_role;
revoke all on all tables in schema kasa_private from public,anon,authenticated,service_role;
grant select on public.staff,public.stores to service_role;

create or replace function public.kasa_pin_ready() returns boolean
language sql stable security definer set search_path='' as $$
 select not exists (
   select 1 from unnest(array['admins','stores','staff','categories','products','discounts','promotions','customers','coupons','app_settings','shifts','pay_rates','pay_bonuses','receipts','refunds']) t
   cross join unnest(array['anon','authenticated']) r
   where pg_catalog.has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE')
      or pg_catalog.has_any_column_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE')
 );
$$;

create or replace function public.kasa_pin_bootstrap(p_staff text,p_pin text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  insert into kasa_private.bootstrap values(true,now()) on conflict do nothing;
  if not found then return false; end if;
  insert into kasa_private.people(staff_id,store_id,role,pin)
    select s.id,s.store_id,'owner',p_pin from public.staff s join public.stores t on t.id=s.store_id
    where s.id=p_staff and s.role='owner' and not t.blocked;
  if not found then raise exception 'Nie znaleziono właściciela'; end if;
  return true;
end $$;

create or replace function public.kasa_pin_login(p_staff text,p_store text,p_pin text,p_token text) returns text
language plpgsql security definer set search_path='' as $$
declare person kasa_private.people%rowtype;
declare attempts_count integer;
begin
  insert into kasa_private.pin_attempts as a values ('*',now(),1)
    on conflict(bucket) do update set
      started=case when a.started<=now()-interval '1 minute' then now() else a.started end,
      attempts=case when a.started<=now()-interval '1 minute' then 1 else least(a.attempts+1,31) end
    returning attempts into attempts_count;
  if attempts_count>30 then return 'limited'; end if;
  select p.* into person from kasa_private.people p join public.staff s on s.id=p.staff_id
    join public.stores t on t.id=p.store_id
    where p.staff_id=p_staff and p.store_id=p_store and p.active and not t.blocked
      and s.store_id=p.store_id and s.role=p.role for update of p;
  if not found then return 'denied'; end if;
  insert into kasa_private.pin_attempts as a values ('staff:'||p_staff,now(),1)
    on conflict(bucket) do update set
      started=case when a.started<=now()-interval '15 minutes' then now() else a.started end,
      attempts=case when a.started<=now()-interval '15 minutes' then 1 else least(a.attempts+1,6) end
    returning attempts into attempts_count;
  if attempts_count>5 then return 'limited'; end if;
  if person.pin<>p_pin then return 'denied'; end if;
  delete from kasa_private.pin_attempts where bucket='staff:'||p_staff;
  delete from kasa_private.sessions where expires_at<=now();
  insert into kasa_private.sessions values(p_token,p_staff,person.revision,now()+interval '8 hours');
  return 'ok';
end $$;

create or replace function public.kasa_pin_session(p_token text)
returns table(staff_id text,store_id text,role text)
language sql stable security definer set search_path='' as $$
 select p.staff_id,p.store_id,p.role from kasa_private.sessions x
 join kasa_private.people p on p.staff_id=x.staff_id
 join public.staff s on s.id=p.staff_id
 join public.stores t on t.id=p.store_id
 where x.token=p_token and x.expires_at>now() and x.revision=p.revision
  and p.active and not t.blocked and s.store_id=p.store_id and s.role=p.role;
$$;

create or replace function public.kasa_pin_logout(p_token text) returns void
language sql security definer set search_path='' as $$
 delete from kasa_private.sessions where token=p_token;
$$;

create or replace function public.kasa_pin_issue(p_token text,p_staff text,p_pin text,p_active boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare requester record;
declare target record;
begin
  select * into requester from public.kasa_pin_session(p_token) where role='owner';
  if not found then return false; end if;
  select id,store_id,role into target from public.staff where id=p_staff and store_id=requester.store_id for share;
  if not found or (target.role='owner' and target.id<>requester.staff_id)
    or (not p_active and target.id=requester.staff_id) then return false; end if;
  -- Any private identity keeps its assigned role. The public row cannot grant a promotion.
  if exists(select 1 from kasa_private.people p where p.staff_id=p_staff and (p.role<>target.role or p.store_id<>target.store_id)) then
    return false;
  end if;
  -- Newly enrolled roles come from staff only after the legacy public write paths have been closed.
  if not public.kasa_pin_ready() and not exists(select 1 from kasa_private.people p where p.staff_id=p_staff) then
    return false;
  end if;
  insert into kasa_private.people as p(staff_id,store_id,role,pin,active)
    values(target.id,target.store_id,target.role,p_pin,p_active)
    on conflict(staff_id) do update set pin=excluded.pin,active=excluded.active,revision=p.revision+1
    where p.store_id=excluded.store_id and p.role=excluded.role;
  if not found then return false; end if;
  delete from kasa_private.sessions where staff_id=p_staff;
  delete from kasa_private.pin_attempts where bucket='staff:'||p_staff;
  return true;
end $$;

create or replace function kasa_private.revoke_staff_sessions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from kasa_private.sessions where staff_id=old.id;
  if tg_op='DELETE' then
    update kasa_private.people set active=false,revision=revision+1 where staff_id=old.id;
    return old;
  end if;
  return new;
end $$;
revoke all on function kasa_private.revoke_staff_sessions() from public,anon,authenticated,service_role;
drop trigger if exists kasa_revoke_staff_update on public.staff;
create trigger kasa_revoke_staff_update after update of role,store_id,pin_hash on public.staff
 for each row when (old.role is distinct from new.role or old.store_id is distinct from new.store_id
                    or old.pin_hash is distinct from new.pin_hash)
 execute function kasa_private.revoke_staff_sessions();
drop trigger if exists kasa_revoke_staff_delete on public.staff;
create trigger kasa_revoke_staff_delete after delete on public.staff
 for each row execute function kasa_private.revoke_staff_sessions();

create or replace function kasa_private.revoke_store_sessions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from kasa_private.sessions where staff_id in
    (select staff_id from kasa_private.people where store_id=old.id);
  return new;
end $$;
revoke all on function kasa_private.revoke_store_sessions() from public,anon,authenticated,service_role;
drop trigger if exists kasa_revoke_store_block on public.stores;
create trigger kasa_revoke_store_block after update of blocked on public.stores
 for each row when(old.blocked is distinct from new.blocked)
 execute function kasa_private.revoke_store_sessions();

do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
  and proname in ('kasa_pin_ready','kasa_pin_bootstrap','kasa_pin_login','kasa_pin_session','kasa_pin_logout','kasa_pin_issue')
 loop
  execute 'revoke all on function '||f||' from public,anon,authenticated';
  execute 'grant execute on function '||f||' to service_role';
 end loop;
end $$;
commit;
