-- Service-only records. The availability view exposes anonymous intervals only.
create table public.booking_change_requests (
 id uuid primary key default gen_random_uuid(),
 booking_id uuid not null references public.bookings on delete cascade,
 trainer_id uuid not null, staff_id uuid not null, members uuid[] not null, group_id uuid,
 original timestamptz not null, original_end timestamptz not null,
 proposed timestamptz not null, proposed_end timestamptz not null,
 state text not null check(state in ('pending','counter','accepted','declined','expired','withdrawn')),
 created_at timestamptz not null default now(), expires_at timestamptz not null,
 reminded_at timestamptz, decided_at timestamptz, actor uuid not null,
 check(proposed_end>proposed and expires_at<least(original,proposed))
);
alter table public.booking_change_requests enable row level security;
revoke all on public.booking_change_requests from public,anon,authenticated;
grant select on public.booking_change_requests to service_role;
create unique index booking_one_change on public.booking_change_requests(booking_id) where state in ('pending','counter');
create index booking_pending_by_trainer on public.booking_change_requests(trainer_id,expires_at) where state in ('pending','counter');

create or replace view public.public_busy_times with (security_invoker=false) as
 select id,trainer_id,starts_at,ends_at from public.bookings where status in ('booked','confirmed')
 union all select id,trainer_id,proposed,proposed_end from public.booking_change_requests
 where state in ('pending','counter') and expires_at>now();

create function public.guard_change_hold() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.starts_at,new.ends_at,new.trainer_id,new.client_id,new.partner_client_id,new.partner2_client_id,new.session_type)
 is not distinct from (old.starts_at,old.ends_at,old.trainer_id,old.client_id,old.partner_client_id,old.partner2_client_id,old.session_type)
 and new.status in ('booked','confirmed') and old.status in ('booked','confirmed') then return new; end if;
 if tg_op='UPDATE' then
 update public.booking_change_requests set state='withdrawn',decided_at=now() where booking_id=old.id and state in ('pending','counter');
 end if;
 if new.status in ('booked','confirmed') then
 perform pg_advisory_xact_lock(hashtextextended(new.trainer_id::text,0));
 if exists(select from public.booking_change_requests where trainer_id=new.trainer_id and state in ('pending','counter')
 and expires_at>now() and proposed<new.ends_at and proposed_end>new.starts_at) then
 raise exception 'Horário reservado para um pedido de reagendamento.'; end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_change_hold() from public,anon,authenticated;
create trigger guard_change_hold before insert or update on public.bookings for each row execute function public.guard_change_hold();

create function public.booking_change_event(r public.booking_change_requests, sender uuid, body text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if r.group_id is null then
 perform public.leap_send_chat_message(gen_random_uuid(),r.members[1],r.staff_id,sender,body,null,null);
 else
 insert into public.leap_group_chat_messages(id,group_id,sender_id,body) values(gen_random_uuid(),r.group_id,sender,body);
 end if;
end $$;
revoke all on function public.booking_change_event(public.booking_change_requests,uuid,text) from public,anon,authenticated;

create function public.booking_change(p_actor uuid,p_action text,p_id uuid,p_start timestamptz default null,p_note text default '',p_staff uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 b public.bookings%rowtype; r public.booking_change_requests%rowtype;
 bid uuid; coach uuid; is_staff boolean; target timestamptz; finish timestamptz; deadline timestamptz;
 local_start timestamp; local_end timestamp; body text; grp uuid; people uuid[]; sender uuid;
begin
 if p_action is null or p_action not in ('ask','counter','accept','decline','withdraw','remind') then raise exception 'invalid'; end if;
 if p_action='ask' then bid:=p_id;
 else select booking_id into strict bid from public.booking_change_requests where id=p_id; end if;
 select * into strict b from public.bookings where id=bid and status in ('booked','confirmed') and starts_at>now() for update;
 perform pg_advisory_xact_lock(hashtextextended(b.trainer_id::text,0));
 select profile_id into strict coach from public.trainers where id=b.trainer_id;
 people:=array_remove(array[b.client_id,b.partner_client_id,b.partner2_client_id],null);
 select role in ('owner','trainer') into strict is_staff from public.profiles
 where id=p_actor and access_blocked is not true and (role='owner' or (role='trainer' and id=coach)
 or (role='client' and approval_status='approved' and id=any(people)));
 if p_action='ask' then
 if not is_staff or p_staff is null or length(p_note)>700 then raise exception 'denied'; end if;
 update public.booking_change_requests set state='expired',decided_at=now() where booking_id=bid and state in ('pending','counter') and expires_at<=now();
 grp:=public.leap_group_for_booking(bid);
 if b.session_type in ('dupla','tripla') and grp is null then raise exception 'incomplete';end if;
 if grp is not null then select staff_id into strict p_staff from public.leap_group_chats where id=grp;end if;
 else
 select * into strict r from public.booking_change_requests where id=p_id and state in ('pending','counter') and expires_at>now() for update;
 if r.members<>people or r.original<>b.starts_at or r.original_end<>b.ends_at or r.trainer_id<>b.trainer_id then raise exception 'stale';end if;
 if p_action='remind' then
 if not is_staff or r.reminded_at is not null or r.state<>'pending' or now()<(r.created_at+(r.expires_at-r.created_at)/2) then return null;end if;
 update public.booking_change_requests set reminded_at=now() where id=r.id;
 perform public.booking_change_event(r,r.staff_id,'Lembrete · Ainda podes responder ao pedido para '||to_char(r.proposed at time zone 'Europe/Lisbon','DD/MM HH24:MI')||'.');
 return null;
 end if;
 if p_action='withdraw' then
 if not is_staff then raise exception 'denied';end if;
 elsif is_staff<>(r.state='counter') or (is_staff and p_action='counter') then raise exception 'denied';end if;
 end if;
 if p_action in ('ask','counter','accept') then
 target:=case when p_action='accept' then r.proposed else p_start end;
 finish:=target+(b.ends_at-b.starts_at);
 deadline:=least(now()+interval '24 hours',least(b.starts_at,target)-interval '5 minutes');
 local_start:=target at time zone 'Europe/Lisbon'; local_end:=finish at time zone 'Europe/Lisbon';
 if target is null or not isfinite(target) or deadline<=now() or target=b.starts_at or target<>date_trunc('minute',target)
 or local_end::date<>local_start::date or (p_action='counter' and target=r.proposed)
 or exists(select from public.bookings where trainer_id=b.trainer_id and id<>bid and status in ('booked','confirmed') and starts_at<finish and ends_at>target)
 or exists(select from public.booking_change_requests where trainer_id=b.trainer_id and booking_id<>bid and state in ('pending','counter') and expires_at>now() and proposed<finish and proposed_end>target)
 or exists(select from public.trainer_blocked_times where trainer_id=b.trainer_id and starts_at<finish and ends_at>target)
 or exists(select from public.trainer_recurring_blocks rb where rb.trainer_id=b.trainer_id and active and day_of_week=extract(dow from local_start)
 and start_time<local_end::time and end_time>local_start::time and not exists(select from public.trainer_recurring_block_skips s where s.trainer_id=b.trainer_id and s.skip_date=local_start::date and (s.recurring_id is null or s.recurring_id=rb.id)))
 or public.is_reserved_slot_blocked(b.trainer_id,b.client_id,target,finish)
 then raise exception 'unavailable';end if;
 end if;
 if p_action in ('ask','counter') then
 if p_action='counter' then
 update public.booking_change_requests set state='declined',actor=p_actor,decided_at=now() where id=r.id;
 grp:=r.group_id;p_staff:=r.staff_id;
 end if;
 insert into public.booking_change_requests(booking_id,trainer_id,staff_id,members,group_id,original,original_end,proposed,proposed_end,state,expires_at,actor)
 values(bid,b.trainer_id,p_staff,people,grp,b.starts_at,b.ends_at,target,finish,case when is_staff then 'pending' else 'counter' end,deadline,p_actor) returning * into r;
 body:=case when is_staff then 'Pedido de reagendamento' else 'Alternativa proposta' end||' · '||
 to_char(b.starts_at at time zone 'Europe/Lisbon','DD/MM HH24:MI')||' → '||to_char(target at time zone 'Europe/Lisbon','DD/MM HH24:MI')||
 '. Responder até '||to_char(deadline at time zone 'Europe/Lisbon','DD/MM HH24:MI')||'. O horário original mantém-se até à confirmação.'||
 case when is_staff and btrim(p_note)<>'' then E'\n'||btrim(p_note) else '' end;
 else
 update public.booking_change_requests set state=case p_action when 'accept' then 'accepted' when 'withdraw' then 'withdrawn' else 'declined' end,actor=p_actor,decided_at=now() where id=r.id;
 if p_action='accept' then
 update public.bookings set starts_at=target,ends_at=finish where id=bid;
 body:='Reagendamento aceite · '||to_char(target at time zone 'Europe/Lisbon','DD/MM HH24:MI');
 else body:=case when p_action='withdraw' then 'Pedido retirado' else 'Pedido recusado' end||' · Mantém-se a sessão de '||to_char(b.starts_at at time zone 'Europe/Lisbon','DD/MM HH24:MI');end if;
 end if;
 sender:=case when is_staff then r.staff_id else p_actor end;
 perform public.booking_change_event(r,sender,body);
 return jsonb_build_object('booking',bid,'request',r.id,'members',people,'staff',r.staff_id,'group',r.group_id,'original',b.starts_at,'start',r.proposed);
end $$;
revoke all on function public.booking_change(uuid,text,uuid,timestamptz,text,uuid) from public,anon,authenticated;
grant execute on function public.booking_change(uuid,text,uuid,timestamptz,text,uuid) to service_role;
