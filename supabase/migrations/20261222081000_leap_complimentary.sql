alter table public.nutrition_orders
 drop constraint nutrition_orders_payment_method_check,
 drop constraint nutrition_orders_amount_cents_check,
 add constraint nutrition_orders_payment_method_check check(payment_method in ('manual_mbway','manual_revolut','manual_cash','complimentary')),
 add constraint nutrition_orders_amount_cents_check check(case when payment_method='complimentary'
   then amount_cents=0 and status in ('confirmed','cancelled') else amount_cents=2490 end);

create or replace function public.leap_owner_action(p_actor uuid,p_target uuid,p_action text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare sale uuid; recipient uuid;
 until_date timestamptz:=((now() at time zone 'Europe/Lisbon') + interval '12 months') at time zone 'Europe/Lisbon';
begin
 if not exists(select from public.profiles where id=p_actor and role='owner' and access_blocked is not true and banned is not true)
 then raise exception 'Acesso recusado'; end if;
 if p_action='cash' then
   perform pg_advisory_xact_lock(hashtextextended('nutrition:'||p_target::text,0));
   if exists(select from public.nutrition_orders where client_id=p_target and
     (status='pending' or (status='confirmed' and expires_at>now()))) then return null; end if;
   insert into public.nutrition_orders(client_id,payment_method) values(p_target,'manual_cash') returning id into sale;
   if public.decide_nutrition_order(sale,p_actor,'confirm') is not true then raise exception 'Venda recusada'; end if;
 elsif p_action in ('gift_client','gift_pending') then
   if p_action='gift_pending' then
     select client_id into recipient from public.nutrition_orders where id=p_target and status='pending' and stripe_mode is null;
     if recipient is null then return null; end if;
   else recipient:=p_target; end if;
   perform pg_advisory_xact_lock(hashtextextended('nutrition:'||recipient::text,0));
   if not exists(select from public.profiles where id=recipient and role='client' and approval_status='approved'
       and access_blocked is not true and banned is not true)
     or exists(select from public.nutrition_orders where client_id=recipient and
       ((status='confirmed' and expires_at>now()) or (status='pending' and (p_action='gift_client' or id<>p_target))))
   then return null; end if;
   if p_action='gift_pending' then
     update public.nutrition_orders set amount_cents=0,payment_method='complimentary',status='confirmed',
       decided_by=p_actor,decided_at=now(),confirmed_at=now(),expires_at=until_date
       where client_id=recipient and id=p_target and status='pending' and stripe_mode is null returning id into sale;
     if sale is null then return null; end if;
   else
     insert into public.nutrition_orders(client_id,payment_method,amount_cents,status,decided_by,decided_at,confirmed_at,expires_at)
     values(recipient,'complimentary',0,'confirmed',p_actor,now(),now(),until_date) returning id into sale;
   end if;
   insert into public.notifications(user_id,type,title,body,link)
     values(recipient,'purchase_confirmed','O João ofereceu-te o LEAP+','Tens 12 meses de acesso gratuito aos treinos e refeições.','/app/o-meu-dia');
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
        case when v_order.payment_method='complimentary' then 'O teu acesso gratuito ao LEAP+ terminou. Se tiveres dúvidas, fala com o teu PT.' else 'Se já pagaste, fala com o teu PT antes de fazeres outro pagamento.' end,'/app/mensagens');
  end if;
  return true;
end $$;
