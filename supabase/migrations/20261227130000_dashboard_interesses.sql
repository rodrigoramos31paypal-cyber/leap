alter table public.store_product_interests add column handled boolean not null default false;
grant update(handled) on public.store_product_interests to authenticated;
create policy "Staff manage accessible requests" on public.store_product_interests for update to authenticated
using ((select public.is_admin()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role in ('owner','trainer') and not coalesce(p.banned,false) and not coalesce(p.access_blocked,false))
 and exists(select 1 from public.store_products p where p.id=product_id and public._trainer_is_accessible(p.trainer_id)));
create index if not exists interest_inbox on public.store_product_interests(handled,created_at desc);
with studio as (select distinct trainer_id from public.store_products where active and category='suplementos'),
items(title,slug,pos) as (values
('Manteiga de amendoim · 1 kg','manteiga-de-amendoim-1000-g',30),
('Flocos de aveia · 1 kg','flocos-de-aveia-flocos-grandes-1000-g',40),
('Shaker Bottle Fusion','shaker-bottle-fusion',50))
insert into public.store_products(trainer_id,category,name,link_url,sort_order)
select s.trainer_id,'suplementos',i.title,'https://www.prozis.com/pt/pt/prozis/'||i.slug,i.pos from studio s cross join items i
where (select count(*) from studio)=1 and not exists(select 1 from public.store_products x where x.trainer_id=s.trainer_id and (lower(x.name)=lower(i.title) or x.link_url like '%'||i.slug||'%'));
