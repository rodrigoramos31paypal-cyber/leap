drop function if exists public.leap_owner_action(uuid,uuid,text);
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
 jsonb_build_object('id',n.id,'reference',n.reference,'payment_method',n.payment_method,'status',n.status,
 'amount_cents',n.amount_cents,'created_at',n.created_at,'expires_at',n.expires_at,'stripe_method',n.stripe_method,
 'stripe_fee_cents',n.stripe_fee_cents,'stripe_refunded_cents',n.stripe_refunded_cents)
 from public.nutrition_orders n where (p_order is null or n.id=p_order) and n.stripe_mode is distinct from 'test'
), matched as (
 select e.*,c.full_name from entries e left join public.profiles c on c.id=e.client_id
 where (p_kind='todos' or e.kind=p_kind) and (p_client is null or p_client=e.client_id)
 and (p_query='' or strpos(lower(concat_ws(' ',e.ref,c.full_name,c.email,c.phone,e.item->'pack_snapshot'->>'gift_recipient_name')),lower(p_query))>0)
), filtered as (
 select * from matched where p_order is not null or p_tab='cliente' or case p_tab
 when 'pendentes' then state in ('pending','pending_payment','awaiting_confirmation')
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
