-- Zatwierdzanie wyjątków na paragonie (rabat niestandardowy, wyłączenie promocji)
-- prywatnym PIN-em menedżera/właściciela tego samego sklepu.
-- Serwer ustala kasjera z sesji PIN, sklep i role. Zgoda jest związana z koszykiem
-- i zakresem, wygasa po 2 minutach i może być użyta tylko raz.
begin;

create table if not exists kasa_private.discount_approvals (
  id uuid primary key default gen_random_uuid(),
  store_id text not null references public.stores(id),
  cashier_staff_id text not null,
  approver_staff_id text not null,
  scope jsonb not null,
  cart_digest text not null check (cart_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
revoke all on kasa_private.discount_approvals from public,anon,authenticated,service_role;

create or replace function public.kasa_pin_discount_manager(p_token text, p_card text)
returns text language plpgsql stable security definer set search_path='' as $$
declare actor record;
declare found_id text;
begin
  if not public.kasa_pin_ready() or p_card is null or p_card !~ '^[0-9]{6,20}$' then return null; end if;
  select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
  if not found then return null; end if;
  select s.id into found_id from public.staff s
    join kasa_private.people p on p.staff_id=s.id and p.store_id=s.store_id and p.role=s.role and p.active
    where s.store_id=actor.store_id and s.role in ('owner','manager')
      and coalesce(nullif(regexp_replace(coalesce(s.card_code,''),'[^0-9]','','g'),''),'')=p_card
    limit 1;
  return found_id;
end $$;
revoke all on function public.kasa_pin_discount_manager(text,text) from public,anon,authenticated;
grant execute on function public.kasa_pin_discount_manager(text,text) to service_role;

create or replace function public.kasa_pin_discount_approve(
  p_token text, p_manager text, p_pin text, p_scope jsonb, p_cart_digest text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;
declare approver record;
declare attempts_count integer;
declare promo_id text;
declare approval_id uuid;
begin
  if not public.kasa_pin_ready() or p_scope is null or jsonb_typeof(p_scope)<>'object'
     or length(p_scope::text)>2000 or p_cart_digest is null or p_cart_digest !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status','denied');
  end if;
  select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
  if not found or p_manager is null then return jsonb_build_object('status','denied'); end if;

  -- Wspólny limit prób, żeby zgadywanie PIN-u nie było możliwe.
  insert into kasa_private.pin_attempts as a values ('approval:'||actor.store_id||':'||p_manager,now(),1)
    on conflict(bucket) do update set
      started=case when a.started<=now()-interval '15 minutes' then now() else a.started end,
      attempts=case when a.started<=now()-interval '15 minutes' then 1 else least(a.attempts+1,31) end
    returning attempts into attempts_count;
  if attempts_count>5 then return jsonb_build_object('status','limited'); end if;
  insert into kasa_private.pin_attempts as a values ('*',now(),1)
    on conflict(bucket) do update set
      started=case when a.started<=now()-interval '1 minute' then now() else a.started end,
      attempts=case when a.started<=now()-interval '1 minute' then 1 else least(a.attempts+1,31) end
    returning attempts into attempts_count;
  if attempts_count>30 then return jsonb_build_object('status','limited'); end if;

  select p.staff_id,p.pin into approver from kasa_private.people p
    join public.staff s on s.id=p.staff_id
    where p.staff_id=p_manager and p.store_id=actor.store_id and p.active
      and p.role in ('owner','manager') and s.store_id=p.store_id and s.role=p.role
    for update of p;
  if not found or approver.pin is distinct from p_pin then return jsonb_build_object('status','denied'); end if;

  if p_scope->>'kind'='custom' then
    if p_scope->>'type' not in ('percent','amount') then return jsonb_build_object('status','denied'); end if;
    if jsonb_typeof(p_scope->'value')<>'number' or (p_scope->>'value')::numeric not in (floor((p_scope->>'value')::numeric))
       or (p_scope->>'value')::numeric<=0 or (p_scope->>'value')::numeric>100000000 then return jsonb_build_object('status','denied'); end if;
    if p_scope->>'type'='percent' and (p_scope->>'value')::numeric>100 then return jsonb_build_object('status','denied'); end if;
  elsif p_scope->>'kind'='promo_off' then
    if jsonb_typeof(p_scope->'promotionIds')<>'array' or jsonb_array_length(p_scope->'promotionIds') not between 1 and 20 then
      return jsonb_build_object('status','denied');
    end if;
    for promo_id in select value #>> '{}' from jsonb_array_elements(p_scope->'promotionIds') loop
      if promo_id is null or promo_id !~ '^[a-zA-Z0-9_:-]{1,100}$'
         or not exists(select 1 from public.promotions x where x.store_id=actor.store_id and x.id=promo_id) then
        return jsonb_build_object('status','denied');
      end if;
    end loop;
  else
    return jsonb_build_object('status','denied');
  end if;

  delete from kasa_private.pin_attempts where bucket='approval:'||actor.store_id||':'||p_manager;
  insert into kasa_private.discount_approvals(store_id,cashier_staff_id,approver_staff_id,scope,cart_digest,expires_at)
    values(actor.store_id,actor.staff_id,p_manager,p_scope,p_cart_digest,now()+interval '2 minutes')
    returning id into approval_id;
  return jsonb_build_object('status','ok','approval',approval_id,'expiresAt',now()+interval '2 minutes');
end $$;
revoke all on function public.kasa_pin_discount_approve(text,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.kasa_pin_discount_approve(text,text,text,jsonb,text) to service_role;

create or replace function public.kasa_pin_discount_consume(
  p_token text, p_approval uuid, p_scope jsonb, p_cart_digest text
) returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare row_approval kasa_private.discount_approvals%rowtype;
begin
  if not public.kasa_pin_ready() or p_approval is null or p_scope is null
     or p_cart_digest is null or p_cart_digest !~ '^[a-f0-9]{64}$' then return 'denied'; end if;
  select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager','seller');
  if not found then return 'denied'; end if;
  select * into row_approval from kasa_private.discount_approvals
    where id=p_approval and store_id=actor.store_id and cashier_staff_id=actor.staff_id for update;
  if not found or row_approval.used_at is not null then return 'denied'; end if;
  if row_approval.expires_at<=now() then return 'expired'; end if;
  if row_approval.scope is distinct from p_scope or row_approval.cart_digest is distinct from p_cart_digest then
    return 'mismatch';
  end if;
  if not exists(select 1 from public.staff s join kasa_private.people p on p.staff_id=s.id
      where s.id=row_approval.approver_staff_id and s.store_id=actor.store_id and s.role in ('owner','manager')
        and p.store_id=actor.store_id and p.active and p.role=s.role) then
    return 'denied';
  end if;
  update kasa_private.discount_approvals set used_at=now() where id=p_approval;
  return 'ok';
end $$;
revoke all on function public.kasa_pin_discount_consume(text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.kasa_pin_discount_consume(text,uuid,jsonb,text) to service_role;

commit;
