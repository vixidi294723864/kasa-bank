-- Apply after kasa-pin.sql. Existing credentials and business rows are preserved.
begin;
create or replace function public.kasa_pin_management_ready() returns boolean
language sql stable security definer set search_path='' as $$
 select not exists (
   select 1 from unnest(array['public.admins','public.stores','public.staff']) t
   cross join unnest(array['anon','authenticated']) r
   where pg_catalog.has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE')
      or pg_catalog.has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE')
 );
$$;

create or replace function public.kasa_pin_manage_staff(
 p_token text,p_id text,p_name text,p_role text,p_pin text,p_active boolean,p_create boolean
) returns boolean
language plpgsql security definer set search_path='' as $$
declare owner record;
declare target public.staff%rowtype;
begin
  if not public.kasa_pin_management_ready() then return false; end if;
  select * into owner from public.kasa_pin_session(p_token) where role='owner';
  if not found or p_role not in ('manager','seller','viewer') or p_name is null
     or length(trim(p_name)) not between 2 and 100 or p_pin !~ '^[a-f0-9]{64}$'
     or p_pin is null or p_active is null then return false; end if;
  -- Serialize owner administration in this shop. Never change the owner or move staff across stores.
  perform 1 from public.stores where id=owner.store_id for update;
  if not exists(select 1 from public.kasa_pin_session(p_token) where role='owner') then return false; end if;
  select * into target from public.staff where id=p_id for update;
  if p_create then
    if found then return false; end if;
    insert into public.staff(id,store_id,name,role,pin_hash) values(p_id,owner.store_id,trim(p_name),p_role,'server-pin-only');
  else
    if not found or target.store_id<>owner.store_id or target.role='owner' then return false; end if;
    update public.staff set name=trim(p_name),role=p_role where id=p_id;
  end if;
  insert into kasa_private.people as p(staff_id,store_id,role,pin,active)
    values(p_id,owner.store_id,p_role,p_pin,p_active)
    on conflict(staff_id) do update set role=excluded.role,pin=excluded.pin,active=excluded.active,revision=p.revision+1
    where p.store_id=excluded.store_id;
  if not found then raise exception 'Niezgodne przypisanie pracownika'; end if;
  delete from kasa_private.sessions where staff_id=p_id;
  delete from kasa_private.pin_attempts where bucket='staff:'||p_id;
  return true;
end $$;

create or replace function public.kasa_pin_store_settings(
 p_token text,p_name text,p_address text,p_points numeric,p_paper integer
) returns boolean
language plpgsql security definer set search_path='' as $$
declare owner record;
begin
  if not public.kasa_pin_management_ready() then return false; end if;
  select * into owner from public.kasa_pin_session(p_token) where role='owner';
  if not found or p_name is null or length(trim(p_name)) not between 2 and 100 or
     p_address is null or length(p_address)>250 or p_points is null or p_points not between 0 and 100
     or p_paper is null or p_paper not in (58,80) then return false; end if;
  update public.stores set name=trim(p_name),address=trim(p_address),points_percent=p_points,paper_width=p_paper
  where id=owner.store_id and not blocked and exists(select 1 from public.kasa_pin_session(p_token) where role='owner');
  return found;
end $$;

revoke all on function public.kasa_pin_management_ready() from public,anon,authenticated;
revoke all on function public.kasa_pin_manage_staff(text,text,text,text,text,boolean,boolean) from public,anon,authenticated;
revoke all on function public.kasa_pin_store_settings(text,text,text,numeric,integer) from public,anon,authenticated;
grant execute on function public.kasa_pin_management_ready(),public.kasa_pin_manage_staff(text,text,text,text,text,boolean,boolean),public.kasa_pin_store_settings(text,text,text,numeric,integer) to service_role;
commit;
