-- Disable grants, preserving existing complimentary access and constraints.
create or replace function public.leap_owner_action(p_actor uuid,p_target uuid,p_action text)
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
