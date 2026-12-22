alter table public.nutrition_orders
 drop constraint nutrition_orders_payment_method_check,
 add constraint nutrition_orders_payment_method_check check(payment_method in ('manual_mbway','manual_revolut','manual_cash')),
 add column archived_at timestamptz,
 add constraint archive_final_only check(archived_at is null or status <> 'pending');

create function public.leap_owner_action(p_actor uuid,p_target uuid,p_action text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare sale uuid;
begin
 if not exists(select from public.profiles where id=p_actor and role='owner' and access_blocked is not true and banned is not true)
 then raise exception 'Acesso recusado'; end if;
 if p_action='cash' then
   perform pg_advisory_xact_lock(hashtextextended('nutrition:'||p_target::text,0));
   if exists(select from public.nutrition_orders where client_id=p_target and
     (status='pending' or (status='confirmed' and expires_at>now()))) then return null; end if;
   insert into public.nutrition_orders(client_id,payment_method) values(p_target,'manual_cash') returning id into sale;
   if public.decide_nutrition_order(sale,p_actor,'confirm') is not true then raise exception 'Venda recusada'; end if;
 elsif p_action in ('archive','restore') then
   update public.nutrition_orders set archived_at=case when p_action='archive' then now() end
    where id=p_target and status<>'pending' and stripe_mode is distinct from 'test'
    and (archived_at is null)=(p_action='archive') returning id into sale;
 end if;
 return sale;
end $$;
revoke all on function public.leap_owner_action(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.leap_owner_action(uuid,uuid,text) to service_role;
-- Only server-side calls after requireOwner. No changes to purchases or credits.
create or replace function public.owner_payment_list(p_actor uuid,p_trainers uuid[],p_tab text,p_kind text,p_query text,p_client uuid,p_order uuid,p_page int)
returns jsonb language sql stable security invoker set search_path='' as $$
with entries as (
 select p.id,p.created_at,coalesce(p.gift_buyer_id,p.client_id) as client_id,p.status::text as state,
 case when p.pack_snapshot->>'gift'='true' then 'ofertas' else 'packs' end as kind,
 'LEAP-'||upper(left(p.id::text,6)) as ref,
 jsonb_build_object('id',p.id,'client_id',p.client_id,'status',p.status,'pack_snapshot',p.pack_snapshot,
 'amount_cents',p.amount_cents,'payment_method',p.payment_method,'created_at',p.created_at) as item
 from public.purchases p where p.trainer_id=any(p_trainers) and p_order is null
 union all
 select n.id,n.created_at,n.client_id,
 case when n.status='pending' and n.stripe_mode is not null then 'processing' else n.status end,
 'leap',n.reference,
 jsonb_build_object('id',n.id,'reference',n.reference,'payment_method',n.payment_method,'status',n.status,'archived',n.archived_at is not null,
 'amount_cents',n.amount_cents,'created_at',n.created_at,'expires_at',n.expires_at,'stripe_method',n.stripe_method,
 'stripe_fee_cents',n.stripe_fee_cents,'stripe_refunded_cents',n.stripe_refunded_cents)
 from public.nutrition_orders n where (p_order is null or n.id=p_order) and (p_order is not null or (n.archived_at is not null)=(p_tab='arquivo')) and n.stripe_mode is distinct from 'test'
), matched as (
 select e.*,c.full_name from entries e left join public.profiles c on c.id=e.client_id
 where (p_kind='todos' or e.kind=p_kind) and (p_client is null or p_client=e.client_id)
 and (p_query='' or strpos(lower(concat_ws(' ',e.ref,c.full_name,c.email,c.phone,e.item->'pack_snapshot'->>'gift_recipient_name')),lower(p_query))>0)
), filtered as (
 select * from matched where p_order is not null or p_tab='cliente' or case p_tab
 when 'arquivo' then kind='leap' when 'pendentes' then state in ('pending','pending_payment','awaiting_confirmation')
 when 'confirmados' then state='confirmed'
 else state in ('rejected','cancelled','processing') end
), paged as (
 select * from filtered order by created_at desc,id desc,kind limit 10 offset 10::bigint*greatest(0,p_page-1)
)
select jsonb_build_object('pending',(select count(*) from matched where state in ('pending','pending_payment','awaiting_confirmation')),
 'total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(item||jsonb_build_object('kind',kind,
 'profiles',jsonb_build_object('full_name',full_name),'client',case when client_id is not null then jsonb_build_object('full_name',full_name) end)
 order by created_at desc,id desc,kind) from paged),'[]'::jsonb))
where exists(select 1 from public.profiles where id=p_actor and role='owner' and access_blocked is not true and banned is not true)
$$;
