begin;
create or replace function public.kasa_pin_catalog_read(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'categories',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.categories x where x.store_id=p.store_id),'[]'::jsonb),
   'products',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.products x where x.store_id=p.store_id),'[]'::jsonb),
   'discounts',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.discounts x where x.store_id=p.store_id),'[]'::jsonb)
 )
 from public.kasa_pin_session(p_token) p
 where p.role in ('owner','manager') and public.kasa_pin_ready();
$$;
revoke all on function public.kasa_pin_catalog_read(text) from public,anon,authenticated;
grant execute on function public.kasa_pin_catalog_read(text) to service_role;
create or replace function public.kasa_pin_catalog_write(p_token text,p_work jsonb,p_action text,p_rows jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare actor record;
declare item jsonb;
declare product public.products%rowtype;
declare category public.categories%rowtype;
declare discount public.discounts%rowtype;
begin
 select * into actor from public.kasa_pin_session(p_token) where role in ('owner','manager');
 if not found or not public.kasa_pin_ready() then return 'denied'; end if;
 perform 1 from public.stores where id=actor.store_id for update;
 -- Ceny/katalog/rabaty nie mogą się zmienić podczas oczekującej rezerwacji bankowej.
 if kasa_private.checkout_pending(actor.store_id) then return 'conflict'; end if;
 if public.kasa_pin_work_read(p_token) is distinct from p_work then return 'conflict'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 200 then return 'denied'; end if;
 for item in select value from jsonb_array_elements(p_rows) loop
   case p_action
   when 'products' then
     product := jsonb_populate_record(null::public.products,item||jsonb_build_object('store_id',actor.store_id));
     if not exists(select 1 from public.categories c where c.store_id=actor.store_id and c.id=product.category_id)
        or exists(select 1 from public.products p where p.store_id=actor.store_id and p.id<>product.id and p.barcode=product.barcode) then
       raise exception 'Invalid category or barcode';
     end if;
     insert into public.products(id,store_id,name,price,vat,category_id,image,by_weight,unit,barcode)
       values(product.id,actor.store_id,product.name,product.price,product.vat,product.category_id,product.image,product.by_weight,product.unit,product.barcode)
       on conflict(id) do update set name=excluded.name,price=excluded.price,vat=excluded.vat,
         category_id=excluded.category_id,image=excluded.image,by_weight=excluded.by_weight,unit=excluded.unit,barcode=excluded.barcode
       where products.store_id=actor.store_id;
     if not found then raise exception 'Product belongs to another store'; end if;
   when 'categories' then
     category := jsonb_populate_record(null::public.categories,item);
     insert into public.categories(id,store_id,name,emoji,color,sort_order)
       values(category.id,actor.store_id,category.name,category.emoji,category.color,category.sort_order)
       on conflict(id) do update set name=excluded.name,emoji=excluded.emoji,color=excluded.color,sort_order=excluded.sort_order
       where categories.store_id=actor.store_id;
     if not found then raise exception 'Category belongs to another store'; end if;
   when 'discounts' then
     discount := jsonb_populate_record(null::public.discounts,item);
     insert into public.discounts(id,store_id,name,type,value) values(discount.id,actor.store_id,discount.name,discount.type,discount.value)
       on conflict(id) do update set name=excluded.name,type=excluded.type,value=excluded.value
       where discounts.store_id=actor.store_id;
     if not found then raise exception 'Discount belongs to another store'; end if;
   when 'deleteProduct' then
     delete from public.products where id=item->>'id' and store_id=actor.store_id;
   when 'deleteCategory' then
     if exists(select 1 from public.products where store_id=actor.store_id and category_id=item->>'id') then
       raise exception 'Category contains products';
     end if;
     delete from public.categories where id=item->>'id' and store_id=actor.store_id;
   when 'deleteDiscount' then
     delete from public.discounts where id=item->>'id' and store_id=actor.store_id;
   else return 'denied';
   end case;
 end loop;
 return 'ok';
end $$;
revoke all on function public.kasa_pin_catalog_write(text,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.kasa_pin_catalog_write(text,jsonb,text,jsonb) to service_role;
commit;
