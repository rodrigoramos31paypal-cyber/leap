-- A paid gift is a real purchase from day one, with no spendable owner until claim.
-- This keeps revenue/payment reporting on its existing source, without duplicates.
alter table public.purchases add column gift_buyer_id uuid references public.profiles(id);
alter table public.purchases alter column client_id drop not null;
alter table public.purchases add constraint purchase_has_client_or_gift_buyer check(client_id is not null or gift_buyer_id is not null);
create table public.leap_pack_gifts(
 purchase_id uuid primary key references public.purchases(id) on delete cascade,
 buyer_id uuid not null references public.profiles(id),
 recipient_name text not null check(length(recipient_name) between 2 and 100),
 recipient_email text not null check(recipient_email=lower(btrim(recipient_email)) and length(recipient_email) between 3 and 254),
 recipient_phone text not null check(recipient_phone~'^[0-9]{9,15}$'),
 message text not null default '' check(length(message)<=500),
 validity_days integer check(validity_days is null or validity_days>0),
 request_id uuid not null,
 claimed_at timestamptz,
 created_at timestamptz not null default now(),
 unique(buyer_id,request_id)
);
alter table public.leap_pack_gifts enable row level security;
revoke all on public.leap_pack_gifts from public,anon,authenticated;
grant select,insert,update,delete on public.leap_pack_gifts to service_role;
create index leap_pack_gifts_recipient on public.leap_pack_gifts(recipient_email,recipient_phone) where claimed_at is null;
create function public.leap_gift_phone(p_phone text) returns text language sql immutable set search_path='' as $$
 select case when length(d)=12 and left(d,3)='351' then right(d,9) when length(d)=14 and left(d,5)='00351' then right(d,9) else d end
 from (select regexp_replace(coalesce(p_phone,''),'[^0-9]','','g') d) s;
$$;
revoke all on function public.leap_gift_phone(text) from public,anon;
grant execute on function public.leap_gift_phone(text) to authenticated,service_role;

-- Service role cannot SELECT auth.users in production. Expose only the exact
-- identity fields needed here through private, service-only helpers, never the
-- auth table or credentials. Public/client roles cannot execute these helpers.
create function public.leap_pack_gift_identity(p_client uuid)
returns table(email text,phone text,eligible boolean) language sql security definer set search_path='' as $$
 select lower(btrim(u.email)),public.leap_gift_phone(p.phone),
 u.email_confirmed_at is not null and p.role='client' and p.approval_status='approved' and p.access_blocked is not true and p.banned is not true
 from auth.users u join public.profiles p on p.id=u.id where u.id=p_client;
$$;
revoke all on function public.leap_pack_gift_identity(uuid) from public,anon,authenticated;
grant execute on function public.leap_pack_gift_identity(uuid) to service_role;
create function public.leap_find_pack_gift_recipient(p_email text,p_phone text) returns uuid
language sql security definer set search_path='' as $$
 select p.id from auth.users u join public.profiles p on p.id=u.id
 where lower(btrim(u.email))=lower(btrim(p_email)) and u.email_confirmed_at is not null
 and public.leap_gift_phone(p.phone)=public.leap_gift_phone(p_phone)
 and p.role='client' and p.approval_status='approved' and p.access_blocked is not true and p.banned is not true limit 1;
$$;
revoke all on function public.leap_find_pack_gift_recipient(text,text) from public,anon,authenticated;
grant execute on function public.leap_find_pack_gift_recipient(text,text) to service_role;

create function public.leap_claim_pack_gifts_for_client(p_client uuid) returns integer
language plpgsql security invoker set search_path='' as $$
declare v_email text;v_phone text;v_purchase public.purchases%rowtype;v_gift public.leap_pack_gifts%rowtype;v_count integer:=0;
begin
 select i.email,i.phone into v_email,v_phone from public.leap_pack_gift_identity(p_client) i where i.eligible;
 if v_email is null or length(v_phone)<9 then return 0;end if;
 for v_purchase in select p.* from public.purchases p join public.leap_pack_gifts g on g.purchase_id=p.id
 where p.status='confirmed' and p.client_id is null and p.gift_buyer_id<>p_client and g.claimed_at is null and g.recipient_email=v_email and g.recipient_phone=v_phone
 order by p.id for update of p skip locked loop
  select * into v_gift from public.leap_pack_gifts where purchase_id=v_purchase.id for update;
  if v_gift.claimed_at is not null then continue;end if;
  update public.purchases set client_id=p_client,expires_at=case when v_gift.validity_days is null then null else now()+make_interval(days=>v_gift.validity_days) end where id=v_purchase.id;
  update public.leap_pack_gifts set claimed_at=now() where purchase_id=v_purchase.id;
  insert into public.notifications(user_id,type,title,body,link) values(p_client,'purchase_confirmed','Recebeste um pack de treino!',format('Ofereceram-te %s sessões na LEAP. Já estão na tua conta.',v_purchase.sessions_total)||case when v_gift.message<>'' then E'\n\n'||v_gift.message else '' end,'/app/dashboard');
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function public.leap_claim_pack_gifts_for_client(uuid) from public,anon,authenticated;
grant execute on function public.leap_claim_pack_gifts_for_client(uuid) to service_role;
create function public.claim_my_pack_gifts() returns integer language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Acesso restrito.';end if;
 return public.leap_claim_pack_gifts_for_client(auth.uid());
end $$;
revoke all on function public.claim_my_pack_gifts() from public,anon;
grant execute on function public.claim_my_pack_gifts() to authenticated;

create function public.leap_create_pack_gift(p_buyer uuid,p_pack uuid,p_method public.payment_method,p_name text,p_email text,p_phone text,p_message text,p_request uuid) returns uuid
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
 insert into public.leap_pack_gifts(purchase_id,buyer_id,recipient_name,recipient_email,recipient_phone,message,validity_days,request_id)
 values(v_id,p_buyer,btrim(p_name),lower(btrim(p_email)),public.leap_gift_phone(p_phone),coalesce(p_message,''),v_days,p_request);
 insert into public.payments(purchase_id,method,amount_cents,status,gateway) values(v_id,p_method,v_price,'pending','manual');
 insert into public.notifications(user_id,type,title,body,link) select id,'payment_pending','Oferta de pack por confirmar',format('Oferta de %s para %s.',v_pack.name,btrim(p_name)),'/admin/pagamentos?tab=pendentes' from public.profiles where role='owner' or id=(select profile_id from public.trainers where id=v_pack.trainer_id);
 return v_id;
end $$;
revoke all on function public.leap_create_pack_gift(uuid,uuid,public.payment_method,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.leap_create_pack_gift(uuid,uuid,public.payment_method,text,text,text,text,uuid) to service_role;

create function public.leap_decide_pack_gift(p_purchase uuid,p_actor uuid,p_decision text,p_reason text default null) returns void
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

-- Claim after normal approval/contact correction; do not bypass approval or verification.
create function public.leap_claim_gifts_on_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.leap_claim_pack_gifts_for_client(new.id);return new;
end $$;
revoke all on function public.leap_claim_gifts_on_profile() from public,anon,authenticated;
create trigger leap_claim_gifts_on_profile after update of approval_status,phone on public.profiles for each row execute function public.leap_claim_gifts_on_profile();

create function public.leap_update_pack_gift_recipient(p_purchase uuid,p_actor uuid,p_name text,p_email text,p_phone text) returns void
language plpgsql security invoker set search_path='' as $$
declare v_purchase public.purchases%rowtype;v_client uuid;
begin
 select * into v_purchase from public.purchases where id=p_purchase and gift_buyer_id is not null for update;
 if not found or v_purchase.client_id is not null or v_purchase.status not in ('awaiting_confirmation','pending_payment','confirmed') then raise exception 'Só podes corrigir ofertas ainda não entregues.';end if;
 if not exists(select 1 from public.profiles a where a.id=p_actor and a.access_blocked is not true and (a.role='owner' or a.role='trainer' and exists(select 1 from public.trainers t where t.id=v_purchase.trainer_id and t.profile_id=p_actor))) then raise exception 'Acesso restrito.';end if;
 if p_name is null or length(btrim(p_name)) not between 2 and 100 or p_email is null or p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(p_email)>254 or public.leap_gift_phone(p_phone)!~'^[0-9]{9,15}$' then raise exception 'Contactos inválidos.';end if;
 if exists(select 1 from public.leap_pack_gift_identity(v_purchase.gift_buyer_id) where email=lower(btrim(p_email))) then raise exception 'A oferta com desconto não pode ser atribuída ao comprador.';end if;
 update public.leap_pack_gifts set recipient_name=btrim(p_name),recipient_email=lower(btrim(p_email)),recipient_phone=public.leap_gift_phone(p_phone) where purchase_id=p_purchase and claimed_at is null;
 update public.purchases set pack_snapshot=jsonb_set(pack_snapshot,'{gift_recipient_name}',to_jsonb(btrim(p_name))) where id=p_purchase;
 if v_purchase.status='confirmed' then
  v_client:=public.leap_find_pack_gift_recipient(p_email,p_phone);
  if v_client is not null then perform public.leap_claim_pack_gifts_for_client(v_client);end if;
 end if;
end $$;
revoke all on function public.leap_update_pack_gift_recipient(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.leap_update_pack_gift_recipient(uuid,uuid,text,text,text) to service_role;
