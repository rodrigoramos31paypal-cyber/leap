drop trigger if exists leap_sale_notice on public.nutrition_orders;
drop function if exists public.leap_sale_notice();
drop function if exists public.owner_payment_list(uuid,uuid[],text,text,text,uuid,uuid,int),public.owner_leap_kpis(uuid,uuid[],date);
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
    select id,'payment_pending','Nutrição Livre por confirmar',v_reference||' · 24,90 € · 12 meses',
      '/admin/pagamentos/nutricao' from public.profiles where role='owner' and access_blocked is not true;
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
