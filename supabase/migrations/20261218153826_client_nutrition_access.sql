-- Nutrição Livre is a digital product. An order must never create PT credits,
-- change a pack's validity or grant access to the external Projeto 21 Dias.
create table public.nutrition_orders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.profiles(id) on delete set null,
  reference text not null unique default ('NL-' || upper(left(replace(gen_random_uuid()::text, '-', ''),12))),
  payment_method public.payment_method not null check (payment_method in ('manual_mbway','manual_revolut')),
  amount_cents integer not null default 2490 check (amount_cents = 2490),
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  expires_at timestamptz,
  check ((status = 'pending') = (decided_at is null)),
  check ((status in ('confirmed','cancelled')) = (confirmed_at is not null)),
  check ((expires_at is null) = (confirmed_at is null)),
  check (expires_at > confirmed_at)
);

create unique index nutrition_orders_one_pending on public.nutrition_orders(client_id) where status='pending';
create index nutrition_orders_by_client on public.nutrition_orders(client_id,created_at desc);
create index nutrition_orders_by_status on public.nutrition_orders(status,created_at desc);
alter table public.nutrition_orders enable row level security;
revoke all on public.nutrition_orders from public,anon,authenticated,service_role;
grant select,insert,update on public.nutrition_orders to service_role;
grant select (id,client_id,reference,payment_method,amount_cents,status,created_at,confirmed_at,expires_at)
  on public.nutrition_orders to authenticated;

create policy nutrition_read_own on public.nutrition_orders for select to authenticated
using (
  client_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role='client'
      and p.approval_status='approved' and p.access_blocked is not true
  )
);

-- A single clock and predicate are used by both the app and RLS.
create function public.current_nutrition_order()
returns table (status text, reference text, payment_method public.payment_method, amount_cents integer, expires_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select case when n.status = 'confirmed' then 'active' else 'pending' end,
    n.reference,n.payment_method,n.amount_cents,n.expires_at
  from public.nutrition_orders n where n.client_id=(select auth.uid())
    and (n.status='pending' or (n.status='confirmed' and n.confirmed_at<=now() and n.expires_at>now()))
  order by (n.status='confirmed') desc,n.created_at desc limit 1
$$;
revoke all on function public.current_nutrition_order() from public,anon,authenticated;
grant execute on function public.current_nutrition_order() to authenticated;

create function public.has_nutrition_access() returns boolean
language sql stable security invoker set search_path='' as $$
  select exists (select 1 from public.current_nutrition_order() where status='active')
$$;
revoke all on function public.has_nutrition_access() from public,anon,authenticated;
grant execute on function public.has_nutrition_access() to authenticated;

-- These two mutations run exclusively on the server after authentication.
-- Serialize a client's purchases and decisions, including cross-device retries.
create function public.start_nutrition_order(p_client uuid, p_method public.payment_method)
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
    select id,'payment_pending','Nutrição Livre por confirmar',v_reference||' · 24,90 € · 12 meses',
      '/admin/pagamentos/nutricao' from public.profiles where role='owner' and access_blocked is not true;
  return v_id;
end $$;
revoke all on function public.start_nutrition_order(uuid,public.payment_method) from public,anon,authenticated;
grant execute on function public.start_nutrition_order(uuid,public.payment_method) to service_role;

create function public.decide_nutrition_order(p_order uuid,p_actor uuid,p_decision text)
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
      values(v_client,'purchase_confirmed','Nutrição Livre ativa','Já podes planear as tuas refeições em «O meu dia».','/app/o-meu-dia');
  else
    update public.nutrition_orders set status=case when p_decision='reject' then 'rejected' else 'cancelled' end,
      decided_by=p_actor,decided_at=now() where id=p_order;
    insert into public.notifications(user_id,type,title,body,link)
      values(v_client,'purchase_rejected',case when p_decision='reject' then 'Pagamento de Nutrição Livre não confirmado' else 'Acesso a Nutrição Livre cancelado' end,
        'Se já pagaste, fala com o teu PT antes de fazeres outro pagamento.','/app/mensagens');
  end if;
  return true;
end $$;
revoke all on function public.decide_nutrition_order(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.decide_nutrition_order(uuid,uuid,text) to service_role;
