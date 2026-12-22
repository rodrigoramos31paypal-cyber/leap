-- Route before inserting a private row: its insert already generates a notification.
-- The caller holds the booking lock. Only the existing booking RPCs may invoke this.
create function public.leap_post_reschedule_chat(
  p_id uuid, p_client uuid, p_staff uuid, p_sender uuid,
  p_booking uuid, p_start timestamptz, p_previous timestamptz, p_note text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_group uuid := public.leap_group_for_booking(p_booking);
  v_staff uuid;
begin
  if v_group is not null then
    select staff_id into strict v_staff from public.leap_group_chats where id = v_group;
    insert into public.leap_group_chat_messages
      (id,group_id,sender_id,body,booking_id,booking_starts_at,rescheduled_from)
    values (p_id,v_group,case when p_sender=p_client then p_client else v_staff end,
            'Sessão reagendada',p_booking,p_start,p_previous);

    -- A coach's optional text was addressed only to the primary client.
    -- Keep it private as an ordinary message, without a second reschedule event.
    if p_note is not null then
      perform public.leap_send_chat_message(
        gen_random_uuid(),p_client,p_staff,p_sender,p_note,p_booking,p_start
      );
    end if;
    -- The client RPC also notifies other owners, excluding this chat's staff identity.
    return v_staff;
  end if;

  -- Individual sessions and groups without enough linked accounts keep their
  -- original private notification, including the previous time and optional note.
  perform public.leap_send_chat_message(
    p_id,p_client,p_staff,p_sender,
    case when p_note is null then
      'Sessão reagendada para ' || to_char(p_start at time zone 'Europe/Lisbon','DD/MM "às" HH24:MI') || '.'
    else 'Sessão reagendada' || E'\n\n' || p_note end,
    p_booking,p_start
  );
  update public.leap_chat_messages set rescheduled_from=p_previous
    where id=p_id returning staff_id into strict v_staff;
  return v_staff;
end;
$$;
revoke all on function public.leap_post_reschedule_chat(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,text)
  from public,anon,authenticated,service_role;

-- Historical copies remain in storage. Suppress only the old machine-generated
-- message for the very same event, group participants and sender. Never infer
-- a match from the current booking membership, a preview, or a rounded minute.
create index leap_group_chat_reschedule_event_idx
  on public.leap_group_chat_messages(booking_id,created_at)
  where rescheduled_from is not null or kind='cancellation';

create view public.leap_private_chat_feed with (security_invoker=true) as
select m.id,m.client_id,m.staff_id,m.sender_id,
       case when pair.format='note' then substr(m.body,length(E'Sessão reagendada\n\n')+1)
            else m.body end as body,
       m.booking_id,m.booking_starts_at,m.created_at,m.read_at,
       case when pair.format='note' then null else m.rescheduled_from end as rescheduled_from,
       m.kind
from public.leap_chat_messages m
left join lateral (
  select case
    when m.kind='cancellation' then 'automatic'
    when m.body='Sessão reagendada para ' ||
      to_char(m.booking_starts_at at time zone 'Europe/Lisbon','DD/MM "às" HH24:MI') || '.'
      then 'automatic'
    when m.sender_id=m.staff_id and starts_with(m.body,E'Sessão reagendada\n\n')
      and length(m.body)>length(E'Sessão reagendada\n\n') then 'note'
  end as format
  from public.leap_group_chat_messages gm
  join public.leap_group_chats g on g.id=gm.group_id
  where gm.booking_id=m.booking_id and gm.created_at=m.created_at
    and gm.booking_starts_at=m.booking_starts_at
    and gm.sender_id=m.sender_id and g.staff_id=m.staff_id and m.client_id=any(g.members)
    and (
      (m.kind='message' and gm.kind='message' and gm.body='Sessão reagendada'
       and m.rescheduled_from is not null and gm.rescheduled_from=m.rescheduled_from)
      or
      (m.kind='cancellation' and gm.kind='cancellation' and m.sender_id=m.client_id
       and m.rescheduled_from is null and gm.rescheduled_from is null
       and m.body='Sem justificação indicada.' and gm.body='A sessão de grupo foi cancelada.')
    )
  limit 1
) pair on true
where pair.format is distinct from 'automatic';
revoke all on public.leap_private_chat_feed from public,anon,authenticated,service_role;
grant select on public.leap_private_chat_feed to service_role;

-- The badge needs group receipts too, now that there is no private copy to count.
create function public.leap_staff_chat_unread(p_staff uuid) returns bigint
language sql stable security invoker set search_path = '' as $$
  select (select count(*) from public.leap_private_chat_feed m
          where m.staff_id=p_staff and m.sender_id<>p_staff and m.read_at is null)
       + (select count(*) from public.leap_group_chats g
          join public.leap_group_chat_messages m on m.group_id=g.id
          where g.staff_id=p_staff and m.sender_id<>p_staff
            and not exists (select 1 from public.leap_group_chat_reads r
                            where r.message_id=m.id and r.reader_id=p_staff))
$$;
revoke all on function public.leap_staff_chat_unread(uuid) from public,anon,authenticated;
grant execute on function public.leap_staff_chat_unread(uuid) to service_role;

-- Only replace the chat blocks, without replacing the deployment's own scheduling,
-- authorisation or accounting logic. Fail atomically if a block has drifted.
do $patch$
declare
  change record;
  definition text;
begin
  for change in select * from (values
    -- Route cancellations before a private insert can notify the coach. The
    -- reason remains on the booking, never in the shared event or push body.
    ('public.cancel_booking(uuid,text)'::regprocedure,
     $old$perform public.leap_send_chat_message(v_chat_id, auth.uid(), v_trainer_profile, auth.uid(),
        case when nullif(btrim(p_reason), '') is null or p_reason = 'Cancelado pelo cliente'
          then 'Sem justificação indicada.'
          else left(btrim(p_reason), 1000) end,
        p_booking_id, v_booking.starts_at);
      update public.leap_chat_messages set kind = 'cancellation' where id = v_chat_id;$old$,
     $new$v_group_id := public.leap_group_for_booking(p_booking_id);
      if v_group_id is not null then
        insert into public.leap_group_chat_messages
          (id,group_id,sender_id,body,booking_id,booking_starts_at,kind)
        values (v_chat_id,v_group_id,auth.uid(),'A sessão de grupo foi cancelada.',
                p_booking_id,v_booking.starts_at,'cancellation');
      else
        perform public.leap_send_chat_message(v_chat_id, auth.uid(), v_trainer_profile, auth.uid(),
          case when nullif(btrim(p_reason), '') is null or p_reason = 'Cancelado pelo cliente'
            then 'Sem justificação indicada.'
            else left(btrim(p_reason), 1000) end,
          p_booking_id, v_booking.starts_at);
        update public.leap_chat_messages set kind = 'cancellation' where id = v_chat_id;
      end if;$new$),
    -- The cancellation RPC already notifies every athlete. Keep one chat
    -- alert for the coach and leave staff-authored events and normal chat alone.
    ('public.leap_notify_group_chat()'::regprocedure,
     $old$and (recipient=g.staff_id or p.approval_status='approved');$old$,
     $new$and (recipient=g.staff_id or p.approval_status='approved')
    and (new.kind<>'cancellation' or new.booking_id is null
         or new.sender_id=g.staff_id or recipient=g.staff_id);$new$),
    ('public.reschedule_booking(uuid,timestamptz,integer)'::regprocedure,
     $old$perform public.leap_send_chat_message(
      v_chat_id, v_client, v_trainer_profile, v_client,
      'Sessão reagendada para ' || v_when || '.', p_old_booking_id, p_starts_at
    );
    update public.leap_chat_messages set rescheduled_from = v_old.starts_at
      where id = v_chat_id returning staff_id into v_chat_staff;$old$,
     $new$v_chat_staff := public.leap_post_reschedule_chat(
      v_chat_id, v_client, v_trainer_profile, v_client,
      p_old_booking_id, p_starts_at, v_old.starts_at, null
    );$new$),
    ('public.reschedule_booking_admin(uuid,timestamptz,integer,boolean,boolean)'::regprocedure,
     $old$perform public.leap_send_chat_message(
        v_chat_id, v_client, v_actor, v_actor,
        'Sessão reagendada para ' || v_when || '.', p_old_booking_id, p_starts_at
      );
      update public.leap_chat_messages set rescheduled_from = v_old.starts_at where id = v_chat_id;$old$,
     $new$perform public.leap_post_reschedule_chat(
        v_chat_id, v_client, v_actor, v_actor,
        p_old_booking_id, p_starts_at, v_old.starts_at, null
      );$new$),
    ('public.reschedule_booking_admin(uuid,timestamptz,integer,boolean,boolean,text)'::regprocedure,
     $old$perform public.leap_send_chat_message(
      v_chat_id, v_client, v_actor, v_actor,
      'Sessão reagendada' || E'\n\n' || v_message, v_id, p_starts_at
    );
    update public.leap_chat_messages set rescheduled_from = v_old_start where id = v_chat_id;$old$,
     $new$perform public.leap_post_reschedule_chat(
      v_chat_id, v_client, v_actor, v_actor, v_id, p_starts_at, v_old_start, v_message
    );$new$),
    ('public.leap_conversation_list(uuid,boolean)'::regprocedure,
     'from public.leap_chat_messages m','from public.leap_private_chat_feed m'),
    ('public.leap_chat_inbox(uuid)'::regprocedure,
     'from public.leap_chat_messages m','from public.leap_private_chat_feed m')
  ) as patches(routine,original,replacement)
  loop
    definition := pg_get_functiondef(change.routine);
    if change.routine='public.cancel_booking(uuid,text)'::regprocedure
       and (position('v_group_id uuid;' in definition)=0
         or position('cancellation_reason = p_reason' in definition)=0
         or not (select prosecdef from pg_proc where oid=change.routine)) then
      raise exception 'Unexpected cancellation implementation in %',change.routine;
    end if;
    if change.replacement like '%leap_post_reschedule_chat%' and not exists (
      select from pg_proc p where p.oid=change.routine and p.prosecdef
        and has_function_privilege(p.proowner,
          'public.leap_post_reschedule_chat(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,text)','execute')
    ) then
      raise exception 'Unexpected owner or permissions in %',change.routine;
    end if;
    if cardinality(string_to_array(definition,change.original)) <> 2 then
      raise exception 'Unexpected chat implementation in %',change.routine;
    end if;
    execute replace(definition,change.original,change.replacement);
  end loop;
end;
$patch$;
