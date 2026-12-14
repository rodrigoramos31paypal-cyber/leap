-- Prepared locally. Existing gifts retain their automatic delivery mode.
-- No historical confirmations, notifications or voucher emails are replayed on installation.
alter table public.leap_pack_gifts add column manual_delivery boolean not null default false;
alter table public.leap_pack_gifts add column delivered_at timestamptz;

create table public.leap_pack_gift_vouchers (
 purchase_id uuid primary key references public.leap_pack_gifts(purchase_id) on delete cascade,
 state text not null default 'pending' check(state in ('pending','sending','sent')),
 lease_token uuid,
 lease_at timestamptz,
 first_attempt_at timestamptz,
 sent_at timestamptz,
 attempts integer not null default 0 check(attempts between 0 and 5),
 provider_message_id text check(length(provider_message_id)<=200),
 last_error_code text check(length(last_error_code)<=80),
 created_at timestamptz not null default now(),
 check((state='sending')=(lease_token is not null)),
 check((state='sent')=(sent_at is not null)),
 check(state<>'sending' or lease_at is not null),
 check(state<>'sent' or nullif(btrim(provider_message_id),'') is not null),
 check((attempts=0 and first_attempt_at is null) or (attempts>0 and first_attempt_at is not null))
);
alter table public.leap_pack_gift_vouchers enable row level security;
revoke all on public.leap_pack_gift_vouchers from public,anon,authenticated,service_role;
grant select,insert,update on public.leap_pack_gift_vouchers to service_role;
create index leap_pack_gift_vouchers_pending on public.leap_pack_gift_vouchers(created_at,purchase_id) where state<>'sent';

create or replace function public.leap_claim_pack_gifts_for_client(p_client uuid) returns integer
language plpgsql security invoker set search_path='' as $$
declare v_email text;v_phone text;v_purchase public.purchases%rowtype;v_gift public.leap_pack_gifts%rowtype;v_count integer:=0;
begin
 select i.email,i.phone into v_email,v_phone from public.leap_pack_gift_identity(p_client) i where i.eligible;
 if v_email is null or length(v_phone)<9 then return 0;end if;
 for v_purchase in select p.* from public.purchases p join public.leap_pack_gifts g on g.purchase_id=p.id
 where p.status='confirmed' and p.client_id is null and p.gift_buyer_id<>p_client and g.claimed_at is null and (not g.manual_delivery or g.delivered_at is not null) and g.recipient_email=v_email and g.recipient_phone=v_phone
 order by p.id for update of p skip locked loop
  select * into v_gift from public.leap_pack_gifts where purchase_id=v_purchase.id for update;
  if v_gift.claimed_at is not null or (v_gift.manual_delivery and v_gift.delivered_at is null) then continue;end if;
  update public.purchases set client_id=p_client,expires_at=case when v_gift.validity_days is null then null else now()+make_interval(days=>v_gift.validity_days) end where id=v_purchase.id;
  update public.leap_pack_gifts set claimed_at=now() where purchase_id=v_purchase.id;
  insert into public.notifications(user_id,type,title,body,link) values(p_client,'purchase_confirmed','Recebeste um pack de treino!',format('Ofereceram-te %s sessões na LEAP. Já estão na tua conta.',v_purchase.sessions_total)||case when v_gift.message<>'' then E'\n\n'||v_gift.message else '' end,'/app/dashboard');
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function public.leap_claim_pack_gifts_for_client(uuid) from public,anon,authenticated;
grant execute on function public.leap_claim_pack_gifts_for_client(uuid) to service_role;
create or replace function public.leap_create_pack_gift(p_buyer uuid,p_pack uuid,p_method public.payment_method,p_name text,p_email text,p_phone text,p_message text,p_request uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_pack public.packs%rowtype;v_id uuid;v_days integer;v_price integer;
begin
 if not exists(select 1 from public.profiles where id=p_buyer and role='client' and approval_status='approved' and access_blocked is not true and banned is not true) then raise exception 'Acesso restrito.';end if;
 if p_method not in ('manual_mbway','manual_revolut') or p_name is null or length(btrim(p_name)) not between 2 and 100 or p_email is null or p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(p_email)>254 or public.leap_gift_phone(p_phone)!~'^[0-9]{9,15}$' or length(coalesce(p_message,''))>500 or p_request is null then raise exception 'Preenche os dados de quem recebe a oferta.';end if;
 if exists(select 1 from public.leap_pack_gift_identity(p_buyer) where email=lower(btrim(p_email))) then raise exception 'O desconto de oferta é para ofereceres a outra pessoa.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_buyer::text||p_request::text,0));
 select purchase_id into v_id from public.leap_pack_gifts where buyer_id=p_buyer and request_id=p_request;
 if found then return v_id;end if;
 select p.* into v_pack from public.packs p join public.trainers t on t.id=p.trainer_id where p.id=p_pack and p.active and t.active for share of p;
 if not found or v_pack.price_cents<1 then raise exception 'Pack indisponível.';end if;
 v_price:=round(v_pack.price_cents::numeric*0.90)::integer;
 select coalesce(v_pack.validity_days,s.default_pack_validity_days) into v_days from public.trainer_settings s where s.trainer_id=v_pack.trainer_id;
 v_days:=coalesce(v_days,v_pack.validity_days);
 insert into public.purchases(client_id,gift_buyer_id,trainer_id,pack_id,pack_snapshot,session_type,sessions_total,sessions_remaining,amount_cents,status,payment_method,expires_at)
 values(null,p_buyer,v_pack.trainer_id,v_pack.id,jsonb_build_object('name',v_pack.name,'sessions',v_pack.sessions,'price_cents',v_price,'original_price_cents',v_pack.price_cents,'gift_discount_percent',10,'session_type',v_pack.session_type,'gift',true,'gift_recipient_name',btrim(p_name)),v_pack.session_type,v_pack.sessions,v_pack.sessions,v_price,'awaiting_confirmation',p_method,null) returning id into v_id;
 insert into public.leap_pack_gifts(purchase_id,buyer_id,recipient_name,recipient_email,recipient_phone,message,validity_days,request_id,manual_delivery)
 values(v_id,p_buyer,btrim(p_name),lower(btrim(p_email)),public.leap_gift_phone(p_phone),coalesce(p_message,''),v_days,p_request,true);
 insert into public.payments(purchase_id,method,amount_cents,status,gateway) values(v_id,p_method,v_price,'pending','manual');
 insert into public.notifications(user_id,type,title,body,link) select id,'payment_pending','Oferta de pack por confirmar',format('Oferta de %s para %s.',v_pack.name,btrim(p_name)),'/admin/pagamentos?tab=pendentes' from public.profiles where role='owner' or id=(select profile_id from public.trainers where id=v_pack.trainer_id);
 return v_id;
end $$;
revoke all on function public.leap_create_pack_gift(uuid,uuid,public.payment_method,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.leap_create_pack_gift(uuid,uuid,public.payment_method,text,text,text,text,uuid) to service_role;

create or replace function public.leap_decide_pack_gift(p_purchase uuid,p_actor uuid,p_decision text,p_reason text default null) returns void
language plpgsql security invoker set search_path='' as $$
declare v_purchase public.purchases%rowtype;v_gift public.leap_pack_gifts%rowtype;v_client uuid;
begin
 select * into v_purchase from public.purchases where id=p_purchase and gift_buyer_id is not null for update;
 if not found then raise exception 'Oferta indisponível.';end if;
 if not exists(select 1 from public.profiles a where a.id=p_actor and a.access_blocked is not true and (a.role='owner' or a.role='trainer' and exists(select 1 from public.trainers t where t.id=v_purchase.trainer_id and t.profile_id=p_actor))) then raise exception 'Acesso restrito.';end if;
 select * into v_gift from public.leap_pack_gifts where purchase_id=p_purchase for update;
 if p_decision='confirm' then
  if v_purchase.status='confirmed' then return;end if;
  if v_purchase.status not in ('awaiting_confirmation','pending_payment') then raise exception 'Esta oferta já foi encerrada.';end if;
  update public.purchases set status='confirmed',confirmed_at=now(),confirmed_by=p_actor where id=p_purchase;
  insert into public.leap_pack_gift_vouchers(purchase_id) values(p_purchase) on conflict(purchase_id) do nothing;
  insert into public.credit_transactions(purchase_id,delta,reason,created_by,notes) values(p_purchase,v_purchase.sessions_total,'purchase',p_actor,'Pack oferecido — pagamento confirmado');
  update public.payments set status='paid',paid_at=now() where purchase_id=p_purchase and status='pending';
  insert into public.notifications(user_id,type,title,body,link) values(v_gift.buyer_id,'purchase_confirmed','Oferta confirmada','O pagamento da tua oferta foi confirmado. As sessões ficam reservadas para o destinatário.','/app/oferecer/'||p_purchase::text);
  v_client:=public.leap_find_pack_gift_recipient(v_gift.recipient_email,v_gift.recipient_phone);
  if v_client is not null then perform public.leap_claim_pack_gifts_for_client(v_client);end if;
 elsif p_decision='reject' then
  if v_purchase.status='rejected' then return;end if;
  if v_purchase.status not in ('awaiting_confirmation','pending_payment') then raise exception 'Só podes rejeitar ofertas pendentes.';end if;
  update public.purchases set status='rejected',rejection_reason=p_reason where id=p_purchase;
  update public.payments set status='failed' where purchase_id=p_purchase and status='pending';
  insert into public.notifications(user_id,type,title,body,link) values(v_gift.buyer_id,'purchase_rejected','Oferta não confirmada',coalesce(p_reason,'Contacta o estúdio para confirmar o pagamento da oferta.'),'/app/oferecer/'||p_purchase::text);
 elsif p_decision='cancel' then
  if v_purchase.status='cancelled' then return;end if;
  if v_purchase.status<>'confirmed' or not exists(select 1 from public.profiles where id=p_actor and role='owner') then raise exception 'Acesso restrito.';end if;
  update public.purchases set status='cancelled',sessions_remaining=0,rejection_reason=p_reason where id=p_purchase;
  if v_purchase.sessions_remaining>0 then insert into public.credit_transactions(purchase_id,delta,reason,created_by,notes) values(p_purchase,-v_purchase.sessions_remaining,'refund',p_actor,'Cancelamento de oferta confirmada');end if;
  update public.payments set status='refunded' where purchase_id=p_purchase and status='paid';
  insert into public.notifications(user_id,type,title,body,link) values(v_gift.buyer_id,'purchase_rejected','Oferta cancelada',coalesce(p_reason,'O estúdio cancelou esta oferta.'),'/app/oferecer/'||p_purchase::text);
 else raise exception 'Decisão inválida.';end if;
end $$;
revoke all on function public.leap_decide_pack_gift(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.leap_decide_pack_gift(uuid,uuid,text,text) to service_role;

-- Release is an explicit action by the buyer, after payment. Lock purchase then gift,
-- matching confirmation, recipient correction and automatic claim lock order.
create function public.leap_deliver_pack_gift(p_purchase uuid,p_buyer uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare v_purchase public.purchases%rowtype;v_gift public.leap_pack_gifts%rowtype;v_client uuid;
begin
 if not exists(select 1 from public.profiles p where p.id=p_buyer and p.role='client'
  and p.approval_status='approved' and p.access_blocked is not true and p.banned is not true) then
  raise exception 'Acesso restrito.';
 end if;
 select * into v_purchase from public.purchases where id=p_purchase and gift_buyer_id=p_buyer for update;
 if not found then raise exception 'Oferta indisponível.';end if;
 select * into v_gift from public.leap_pack_gifts where purchase_id=p_purchase and buyer_id=p_buyer for update;
 if not found then raise exception 'Oferta indisponível.';end if;
 if v_purchase.status<>'confirmed' then raise exception 'Só podes entregar uma oferta com pagamento confirmado.';end if;
 if not v_gift.manual_delivery then raise exception 'Esta oferta já segue o modo de entrega automático.';end if;
 if v_gift.delivered_at is null then
  update public.leap_pack_gifts set delivered_at=now() where purchase_id=p_purchase;
 end if;
 v_client:=public.leap_find_pack_gift_recipient(v_gift.recipient_email,v_gift.recipient_phone);
 if v_client is not null then perform public.leap_claim_pack_gifts_for_client(v_client);end if;
end $$;
revoke all on function public.leap_deliver_pack_gift(uuid,uuid) from public,anon,authenticated;
grant execute on function public.leap_deliver_pack_gift(uuid,uuid) to service_role;

-- Explicit staff request for a previously paid gift. This never repeats confirmation,
-- releases a surprise, alters credits, or resets an already sent voucher receipt.
create function public.leap_request_pack_gift_voucher(p_purchase uuid,p_actor uuid) returns text
language plpgsql security invoker set search_path='' as $$
declare v_purchase public.purchases%rowtype;v_gift public.leap_pack_gifts%rowtype;v_state text;
begin
 select * into v_purchase from public.purchases where id=p_purchase and gift_buyer_id is not null for update;
 if not found then raise exception 'Oferta indisponível.';end if;
 if not exists(select 1 from public.profiles p where p.id=p_actor and p.access_blocked is not true and p.banned is not true
  and (p.role='owner' or p.role='trainer' and exists(select 1 from public.trainers t where t.id=v_purchase.trainer_id and t.profile_id=p_actor))) then
  raise exception 'Acesso restrito.';
 end if;
 select * into v_gift from public.leap_pack_gifts where purchase_id=p_purchase for update;
 if not found then raise exception 'Oferta indisponível.';end if;
 if v_purchase.status<>'confirmed' then raise exception 'O vale só está disponível depois de confirmar o pagamento.';end if;
 insert into public.leap_pack_gift_vouchers(purchase_id) values(p_purchase) on conflict(purchase_id) do nothing;
 select v.state into v_state from public.leap_pack_gift_vouchers v where v.purchase_id=p_purchase;
 return v_state;
end $$;
revoke all on function public.leap_request_pack_gift_voucher(uuid,uuid) from public,anon,authenticated;
grant execute on function public.leap_request_pack_gift_voucher(uuid,uuid) to service_role;

-- The worker derives its provider idempotency key from purchase_id. Wait ten minutes
-- between leases and stop automatic retries after five attempts or 23 hours, inside
-- the provider's 24-hour deduplication window. Old pending rows need manual review.
create function public.leap_claim_pack_gift_vouchers(p_purchase uuid default null,p_limit integer default 20)
returns table(purchase_id uuid,lease_token uuid,attempts integer)
language plpgsql security invoker set search_path='' as $$
begin
 -- Expired unknown sends outside the safe retry budget require manual review.
 update public.leap_pack_gift_vouchers v
 set state='pending',lease_token=null,last_error_code=case when v.attempts>=5 then 'retry_attempts_exhausted' else 'retry_window_expired' end
 where v.state='sending' and v.lease_at<=now()-interval '10 minutes'
  and (p_purchase is null or v.purchase_id=p_purchase)
  and (v.attempts>=5 or v.first_attempt_at<=now()-interval '23 hours');
 return query
 with candidates as (
  select v.purchase_id from public.leap_pack_gift_vouchers v
  join public.purchases p on p.id=v.purchase_id
  join public.leap_pack_gifts g on g.purchase_id=v.purchase_id
  where v.state in ('pending','sending') and v.attempts<5
   and (p_purchase is null or v.purchase_id=p_purchase)
   and p.status='confirmed'
   and (v.lease_at is null or v.lease_at<=now()-interval '10 minutes')
   and (v.first_attempt_at is null or v.first_attempt_at>now()-interval '23 hours')
  order by v.created_at,v.purchase_id
  limit least(greatest(coalesce(p_limit,20),1),20)
  for update of v skip locked
 )
 update public.leap_pack_gift_vouchers v
 set state='sending',lease_token=gen_random_uuid(),lease_at=now(),
  first_attempt_at=coalesce(v.first_attempt_at,now()),attempts=v.attempts+1
 from candidates c where v.purchase_id=c.purchase_id
 returning v.purchase_id,v.lease_token,v.attempts;
end $$;
revoke all on function public.leap_claim_pack_gift_vouchers(uuid,integer) from public,anon,authenticated;
grant execute on function public.leap_claim_pack_gift_vouchers(uuid,integer) to service_role;

create function public.leap_finish_pack_gift_voucher(p_purchase uuid,p_lease uuid,p_sent boolean,
 p_provider_message_id text default null,p_error_code text default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare changed integer;
begin
 if p_sent is null then raise exception 'Indica o resultado do envio.';end if;
 if p_sent and nullif(btrim(p_provider_message_id),'') is null then
  raise exception 'Confirma o identificador do envio.';
 end if;
 update public.leap_pack_gift_vouchers v
 set state=case when p_sent then 'sent' else 'pending' end,lease_token=null,
  sent_at=case when p_sent then now() else null end,
  provider_message_id=case when p_sent then p_provider_message_id else null end,
  last_error_code=case when p_sent then null else left(p_error_code,80) end
 where v.purchase_id=p_purchase and v.state='sending' and v.lease_token=p_lease;
 get diagnostics changed=row_count;
 return changed=1;
end $$;
revoke all on function public.leap_finish_pack_gift_voucher(uuid,uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function public.leap_finish_pack_gift_voucher(uuid,uuid,boolean,text,text) to service_role;

