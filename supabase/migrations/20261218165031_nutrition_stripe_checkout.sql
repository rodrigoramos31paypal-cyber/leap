-- Only LEAP+. Do not extend the payment_method enum shared with packs.
-- The old RPC still returns the manual method for legacy orders. NULL denotes
-- hosted checkout, whose actual method is only known on payment.
alter table public.nutrition_orders
  alter column payment_method drop not null,
  add column stripe_mode text check (stripe_mode in ('test','live')),
  add column stripe_session text unique,
  add column stripe_intent text unique,
  add column stripe_fee_cents integer check (stripe_fee_cents >= 0),
  add column stripe_refunded_cents integer not null default 0 check (stripe_refunded_cents between 0 and amount_cents),
  add column stripe_method text,
  add constraint nutrition_provider check (
    (payment_method is null) = (stripe_mode is not null)
    and (stripe_mode is not null or (stripe_session is null and stripe_intent is null
      and stripe_fee_cents is null and stripe_method is null and stripe_refunded_cents=0))
    and (stripe_mode is null or (
      (status='cancelled' or decided_by is null)
      and ((status in ('confirmed','cancelled')) = (stripe_intent is not null))
      and (stripe_intent is null or stripe_session is not null)
    ))
  );
-- No new column grants to app users. Stripe identifiers and fees stay private.
create table public.nutrition_stripe_events (
  event_id text primary key,
  order_id uuid not null references public.nutrition_orders(id),
  action text not null check (action in ('paid','failed','expired','refund','fees')),
  received_at timestamptz not null default now()
);
create index nutrition_stripe_events_order on public.nutrition_stripe_events(order_id);
alter table public.nutrition_stripe_events enable row level security;
revoke all on public.nutrition_stripe_events from public,anon,authenticated,service_role;
grant select,insert on public.nutrition_stripe_events to service_role;

-- Serialize with the existing manual flow. Never replace a pending transfer.
create function public.start_nutrition_stripe(p_client uuid, p_mode text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  o public.nutrition_orders%rowtype;
begin
  if p_mode is null or p_mode not in ('test','live') then raise exception 'Invalid mode'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nutrition:'||p_client::text,0));
  if not exists (select 1 from public.profiles where id=p_client and role='client'
    and approval_status='approved' and access_blocked is not true and banned is not true) then
    raise exception 'Purchase unavailable';
  end if;
  select * into o from public.nutrition_orders where client_id=p_client and
    (status='pending' or (status='confirmed' and expires_at>now()))
    order by (status='confirmed') desc limit 1 for update;
  if not found then
    insert into public.nutrition_orders(client_id,stripe_mode) values(p_client,p_mode) returning * into o;
  elsif o.status<>'pending' or o.stripe_mode is distinct from p_mode then
    return null;
  end if;
  return jsonb_build_object('id',o.id,'session',o.stripe_session);
end $$;

-- Only the winning Checkout URL may be handed to the buyer, even after a
-- request timeout or an idempotency key expiring on Stripe.
create function public.bind_nutrition_stripe(p_order uuid, p_client uuid, p_mode text, p_session text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if p_session is null or p_session !~ '^cs_(live|test)_[a-zA-Z0-9]+$'
    or split_part(p_session,'_',2) is distinct from p_mode then return false; end if;
  update public.nutrition_orders set stripe_session=p_session
    where id=p_order and client_id=p_client and stripe_mode=p_mode and status='pending'
      and (stripe_session is null or stripe_session=p_session);
  return found;
end $$;

-- Signed events only. Both the event receipt and the state change commit or
-- roll back together. No event payload, phone, email or card data is stored.
create function public.apply_nutrition_stripe(
  p_event text,p_action text,p_order uuid,p_mode text,p_session text,p_intent text,
  p_amount integer,p_currency text,p_method text,p_fee integer,p_refunded integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  o public.nutrition_orders%rowtype;
  uid uuid;
  full_refund boolean;
begin
  if p_action is null or p_action not in ('paid','expired','failed','refund','fees')
    or p_amount is distinct from 2490 or p_currency is distinct from 'eur'
    or p_refunded is null or p_refunded not between 0 and p_amount
    or p_event is null or (p_event !~ '^evt_[a-zA-Z0-9_]+$'
      and not (p_action='expired' and p_event='recovery_'||replace(p_order::text,'-','')))
    then raise exception 'Invalid event'; end if;
  select client_id into uid from public.nutrition_orders where id=p_order;
  perform pg_advisory_xact_lock(hashtextextended('nutrition:'||uid::text,0));
  select * into strict o from public.nutrition_orders where id=p_order and stripe_mode=p_mode for update;
  if o.stripe_session is null or (p_action not in ('refund','fees') and o.stripe_session is distinct from p_session)
    or o.amount_cents<>p_amount then raise exception 'Session mismatch'; end if;
  if p_action in ('paid','refund','fees') and (p_intent is null or p_intent !~ '^pi_[a-zA-Z0-9]+$'
    or (o.stripe_intent is not null and o.stripe_intent<>p_intent)) then
    raise exception 'Payment mismatch';
  end if;
  if p_action in ('refund','fees') and o.stripe_intent is null then raise exception 'Awaiting original payment'; end if;

  insert into public.nutrition_stripe_events(event_id,order_id,action)
    values(p_event,p_order,p_action) on conflict(event_id) do nothing;
  if not found then return false; end if;
  if p_action in ('expired','failed') then
    if o.status<>'pending' then return false; end if;
    update public.nutrition_orders set status='rejected',decided_at=now() where id=o.id;
    return true;
  end if;
  full_refund := greatest(o.stripe_refunded_cents,p_refunded)=o.amount_cents;
  if o.status in ('confirmed','cancelled') then
    update public.nutrition_orders set
      stripe_fee_cents=coalesce(stripe_fee_cents,p_fee),
      stripe_refunded_cents=greatest(stripe_refunded_cents,p_refunded),
      status=case when full_refund then 'cancelled' else status end
      where id=o.id;
    if full_refund and o.status='confirmed' and uid is not null then
      insert into public.notifications(user_id,type,title,body,link) values
        (uid,'purchase_rejected','LEAP+ reembolsado','O acesso terminou com o reembolso do pagamento.','/app/o-meu-dia');
    end if;
    return false;
  end if;
  if o.status<>'pending' or p_action<>'paid' or not exists (
    select 1 from public.profiles where id=uid and role='client' and approval_status='approved'
      and access_blocked is not true and banned is not true)
    or exists(select 1 from public.nutrition_orders where client_id=uid and status='confirmed' and expires_at>now())
    then raise exception 'Payment requires reconciliation'; end if;
  update public.nutrition_orders set stripe_intent=p_intent,stripe_method=p_method,stripe_fee_cents=p_fee,
    stripe_refunded_cents=p_refunded,status=case when full_refund then 'cancelled' else 'confirmed' end,
    decided_at=now(),confirmed_at=now(),
    expires_at=((now() at time zone 'Europe/Lisbon') + interval '12 months') at time zone 'Europe/Lisbon'
    where id=o.id;
  if not full_refund then
    insert into public.notifications(user_id,type,title,body,link) values
      (uid,'purchase_confirmed','LEAP+ ativo','Já podes consultar os teus treinos e refeições em «O meu dia».','/app/o-meu-dia');
  end if;
  return true;
end $$;

create function public.nutrition_stripe_totals() returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'received',coalesce(sum(amount_cents-stripe_refunded_cents),0),
    'fees',coalesce(sum(stripe_fee_cents),0),
    'missing',count(*) filter(where stripe_fee_cents is null),
    'active',count(*) filter(where status='confirmed' and expires_at>now()))
  from public.nutrition_orders where stripe_mode is not null and confirmed_at is not null
$$;

revoke all on function public.start_nutrition_stripe(uuid,text),
  public.bind_nutrition_stripe(uuid,uuid,text,text),
  public.apply_nutrition_stripe(text,text,uuid,text,text,text,integer,text,text,integer,integer),
  public.nutrition_stripe_totals() from public,anon,authenticated;
grant execute on function public.start_nutrition_stripe(uuid,text),
  public.bind_nutrition_stripe(uuid,uuid,text,text),
  public.apply_nutrition_stripe(text,text,uuid,text,text,text,integer,text,text,integer,integer),
  public.nutrition_stripe_totals() to service_role;
