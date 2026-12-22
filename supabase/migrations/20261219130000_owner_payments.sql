-- Only server-side calls after requireOwner. No changes to purchases or credits.
create function public.owner_payment_list(p_actor uuid,p_trainers uuid[],p_tab text,p_kind text,p_query text,p_client uuid,p_order uuid,p_page int)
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
create function public.owner_leap_kpis(p_actor uuid,p_trainers uuid[],p_month date)
returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object('pending',(select count(*) from public.purchases where trainer_id=any(p_trainers)
 and status::text in ('pending_payment','awaiting_confirmation'))+count(*) filter(where status='pending' and stripe_mode is null),
 'manual',count(*) filter(where status='pending' and stripe_mode is null),
 'amount',coalesce(sum(amount_cents) filter(where status='pending' and stripe_mode is null),0),
 'revenue',coalesce(sum(amount_cents-stripe_refunded_cents) filter(where confirmed_at is not null and
 confirmed_at >= (p_month::timestamp at time zone 'Europe/Lisbon') and
 confirmed_at < ((p_month+interval '1 month') at time zone 'Europe/Lisbon')),0))
 from public.nutrition_orders where stripe_mode is distinct from 'test'
 having exists(select 1 from public.profiles where id=p_actor and role='owner' and access_blocked is not true and banned is not true)
$$;
revoke all on function public.owner_payment_list(uuid,uuid[],text,text,text,uuid,uuid,int),public.owner_leap_kpis(uuid,uuid[],date) from public,anon,authenticated;
grant execute on function public.owner_payment_list(uuid,uuid[],text,text,text,uuid,uuid,int),public.owner_leap_kpis(uuid,uuid[],date) to service_role;
create or replace function public.start_nutrition_order(p_client uuid, p_method public.payment_method)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  v_id uuid;
  v_reference text;
begin
  if p_method is null or p_method not in ('manual_mbway','manual_revolut') then
    raise exception 'Método de pagamento inválido.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nutrition:'||p_client::text,0));
  if not exists (select 1 from public.profiles where id=p_client and role='client'
    and approval_status='approved' and access_blocked is not true and banned is not true) then
    raise exception 'Compra indisponível para esta conta.';
  end if;
  select id into v_id from public.nutrition_orders where client_id=p_client and
    (status='pending' or (status='confirmed' and expires_at>now())) limit 1;
  if found then return v_id; end if;

  insert into public.nutrition_orders(client_id,payment_method)
    values(p_client,p_method) returning id,reference into v_id,v_reference;
  insert into public.notifications(user_id,type,title,body,link)
    select id,'payment_pending','LEAP+ · Pedido por verificar','24,90 € · '||case when p_method='manual_mbway' then 'MB WAY' else 'Revolut' end||' · 12 meses',
      '/admin/pagamentos?pedido='||v_id::text from public.profiles where role='owner' and access_blocked is not true;
  return v_id;
end $$;
revoke all on function public.start_nutrition_order(uuid,public.payment_method) from public,anon,authenticated;
grant execute on function public.start_nutrition_order(uuid,public.payment_method) to service_role;

create or replace function public.decide_nutrition_order(p_order uuid,p_actor uuid,p_decision text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  v_client uuid;
  v_order public.nutrition_orders%rowtype;
begin
  if not exists (select 1 from public.profiles where id=p_actor and role='owner' and access_blocked is not true)
      or p_decision is null or p_decision not in ('confirm','reject','cancel') then
    raise exception 'Acesso restrito.';
  end if;
  select client_id into v_client from public.nutrition_orders where id=p_order;
  if v_client is null then raise exception 'Pedido indisponível.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nutrition:'||v_client::text,0));
  select * into strict v_order from public.nutrition_orders where id=p_order and client_id=v_client for update;
  if v_order.stripe_mode is not null and p_decision <> 'cancel' then return false; end if;
  if (p_decision='confirm' and v_order.status='confirmed')
      or (p_decision='reject' and v_order.status='rejected')
      or (p_decision='cancel' and v_order.status='cancelled') then return false; end if;
  if (p_decision='cancel' and v_order.status<>'confirmed')
      or (p_decision<>'cancel' and v_order.status<>'pending') then
    raise exception 'O pedido já mudou de estado.';
  end if;
  if p_decision='confirm' then
    if not exists (select 1 from public.profiles where id=v_client and role='client'
          and approval_status='approved' and access_blocked is not true and banned is not true)
       or exists (select 1 from public.nutrition_orders where client_id=v_client and status='confirmed' and expires_at>now()) then
      raise exception 'A confirmação não está disponível.';
    end if;
    update public.nutrition_orders set status='confirmed',decided_by=p_actor,decided_at=now(),
      confirmed_at=now(),expires_at=((now() at time zone 'Europe/Lisbon') + interval '12 months') at time zone 'Europe/Lisbon'
      where id=p_order;
    insert into public.notifications(user_id,type,title,body,link)
      values(v_client,'purchase_confirmed','LEAP+ ativo','Já podes consultar os teus treinos e refeições em «O meu dia».','/app/o-meu-dia');
  else
    update public.nutrition_orders set status=case when p_decision='reject' then 'rejected' else 'cancelled' end,
      decided_by=p_actor,decided_at=now() where id=p_order;
    insert into public.notifications(user_id,type,title,body,link)
      values(v_client,'purchase_rejected',case when p_decision='reject' then 'Pagamento de LEAP+ não confirmado' else 'Acesso a LEAP+ cancelado' end,
        'Se já pagaste, fala com o teu PT antes de fazeres outro pagamento.','/app/mensagens');
  end if;
  return true;
end $$;
create function public.leap_sale_notice() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.notifications(user_id,type,title,body,link)
 select id,'payment_pending','LEAP+ · Pagamento confirmado','24,90 € · Stripe · Acesso ativo por 12 meses',
 '/admin/pagamentos?pedido='||new.id::text from public.profiles
 where role='owner' and access_blocked is not true and banned is not true;
 return new;
end $$;
revoke all on function public.leap_sale_notice() from public,anon,authenticated;
create trigger leap_sale_notice after update of status on public.nutrition_orders for each row
 when (old.status='pending' and new.status='confirmed' and new.stripe_mode='live')
 execute function public.leap_sale_notice();
