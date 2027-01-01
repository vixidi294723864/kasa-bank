begin;
create table if not exists kasa_private.retired_customers(
 id text primary key,store_id text not null,removed_by text not null,entry jsonb not null,
 removed_at timestamptz not null default now()
);
revoke all on kasa_private.retired_customers from public,anon,authenticated,service_role;

create or replace function public.kasa_pin_customers(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from public.customers c where c.store_id=p.store_id),'[]'::jsonb)
 from public.kasa_pin_session(p_token) p where p.role in ('owner','manager') and public.kasa_pin_ready();
$$;

create or replace function public.kasa_pin_customer_write(p_token text,p_id text,p_before jsonb,p_data jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare previous jsonb;
begin
 select * into actor from public.kasa_pin_session(p_token) where role='owner';
 if not found or not public.kasa_pin_ready() then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
 select to_jsonb(c) into previous from public.customers c where c.store_id=actor.store_id and c.id=p_id;
 if previous is distinct from p_before then return 'conflict'; end if;
 if p_data is null then
   if previous is null then return 'ok'; end if;
   insert into kasa_private.retired_customers(id,store_id,removed_by,entry)
     values(p_id,actor.store_id,actor.staff_id,previous);
   delete from public.customers where id=p_id and store_id=actor.store_id;
 elsif previous is null then
   if exists(select 1 from kasa_private.retired_customers where id=p_id) then return 'conflict'; end if;
   insert into public.customers(id,store_id,first_name,last_name,number,points)
    values(p_id,actor.store_id,p_data->>'first_name',p_data->>'last_name',p_data->>'number',(p_data->>'points')::numeric);
 else
   update public.customers set first_name=p_data->>'first_name',last_name=p_data->>'last_name',
     number=p_data->>'number',points=(p_data->>'points')::numeric where id=p_id and store_id=actor.store_id;
 end if;
 return 'ok';
exception when unique_violation then
 return 'conflict';
end $$;
revoke all on function public.kasa_pin_customers(text),public.kasa_pin_customer_write(text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_customers(text),public.kasa_pin_customer_write(text,text,jsonb,jsonb) to service_role;
commit;
