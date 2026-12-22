begin;
-- Return expected conflicts as data. Existing checks, locks, chat and permissions stay in the original RPC.
create function public.leap_admin_move(p_old_booking_id uuid,p_starts_at timestamptz,
 p_duration_min integer,p_notify_client boolean,p_force boolean,p_message text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 return jsonb_build_object('id',public.reschedule_booking_admin(
 p_old_booking_id,p_starts_at,p_duration_min,p_notify_client,p_force,p_message));
exception
 when sqlstate 'P0098' or sqlstate 'P0099' then
 return jsonb_build_object('conflict',sqlstate);
end;
$$;
revoke all on function public.leap_admin_move(uuid,timestamptz,integer,boolean,boolean,text) from public,anon;
grant execute on function public.leap_admin_move(uuid,timestamptz,integer,boolean,boolean,text) to authenticated;
create index if not exists leap_recent_shared_sessions on public.leap_coaching(slot,client_id)
 where kind='session' and payload->>'share'='true';
create index if not exists leap_history_opt_in on public.leap_coaching(client_id)
 where kind='prefs' and payload->>'history'='true';
create function public.leap_session_reminder(p_booking uuid,p_recipient uuid,p_title text,p_body text,p_link text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if exists (select 1 from public.notification_preferences where user_id=p_recipient
   and kind='session_reminder' and enabled=false) then return false; end if;
 insert into public.booking_reminders(booking_id,recipient_id,channel)
 values(p_booking,p_recipient,'in_app')
 on conflict(booking_id,recipient_id,channel) do nothing;
 if not found then return false; end if;
 insert into public.notifications(user_id,type,title,body,link)
 values(p_recipient,'session_reminder',p_title,p_body,p_link);
 return true;
end;
$$;
revoke all on function public.leap_session_reminder(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.leap_session_reminder(uuid,uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
