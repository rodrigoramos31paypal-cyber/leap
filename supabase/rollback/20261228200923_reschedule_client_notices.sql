begin;

-- Keep all pre-existing checks, grants and scheduling rules. Abort on schema drift.
do $patch$
declare
  item record;
  src text;
begin
  for item in select * from (values
    ('public.leap_admin_move(uuid,timestamptz,integer,boolean,boolean,text)'::regprocedure,$before$p_old_booking_id,p_starts_at,p_duration_min,true,p_force,p_message))$before$,$after$p_old_booking_id,p_starts_at,p_duration_min,p_notify_client,p_force,p_message))$after$),
    ('public.booking_change(uuid,text,uuid,timestamptz,text,uuid)'::regprocedure,$before$if p_action in ('ask','accept') then
   perform public.leap_schedule_chat(
     case when p_action='ask' then r.id else gen_random_uuid() end,
     bid,r.members[1],r.staff_id,sender,r.group_id,r.original,r.proposed,p_action='ask',body);
 else
   perform public.booking_change_event(r,sender,body);
 end if;$before$,$after$perform public.booking_change_event(r,sender,body);$after$),
    ('public.leap_post_reschedule_chat(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,text)'::regprocedure,$before$  if p_sender=p_staff then
    -- Same staff alias as leap_send_chat_message and leap_group_for_booking.
    v_staff:=case when p_staff='a444e83b-e56a-4d5f-95d0-ea0976f01a89'::uuid
           then 'c4a7bb71-540e-4d41-ad53-c49f7085602b'::uuid else p_staff end;
    perform public.leap_schedule_chat(p_id,p_booking,p_client,v_staff,v_staff,null,
      p_previous,p_start,false,
      case when p_note is null then 'Sessão reagendada para ' ||
        to_char(p_start at time zone 'Europe/Lisbon','DD/MM "às" HH24:MI') || '.'
        else 'Sessão reagendada' || E'\n\n' || p_note end);
    return v_staff;
  end if;
  -- Individual sessions and groups without enough linked accounts keep their$before$,$after$  -- Individual sessions and groups without enough linked accounts keep their$after$),
    ('public.leap_notify_group_chat()'::regprocedure,$before$declare
  g_chat public.leap_group_chats%rowtype;
  req public.booking_change_requests%rowtype;
begin
  if new.booking_id is not null and new.kind='message' then
    select * into strict g_chat from public.leap_group_chats where id=new.group_id;
    if new.rescheduled_from is not null and new.booking_starts_at is not null
      and (new.sender_id=g_chat.staff_id or exists(
        select from public.booking_change_requests r where r.booking_id=new.booking_id
          and r.group_id=new.group_id and r.state='accepted' and r.actor=new.sender_id
          and r.original=new.rescheduled_from and r.proposed=new.booking_starts_at and r.decided_at=now()
      )) then
      perform public.leap_schedule_notices(new.id,g_chat.members,g_chat.staff_id,new.sender_id,
        new.group_id,new.rescheduled_from,new.booking_starts_at,false);
      return new;
    elsif new.sender_id=g_chat.staff_id and new.booking_starts_at is null then
      select * into req from public.booking_change_requests
        where id=new.id and booking_id=new.booking_id and group_id=new.group_id and state='pending';
      if found then
        perform public.leap_schedule_notices(new.id,g_chat.members,g_chat.staff_id,new.sender_id,
          new.group_id,req.original,req.proposed,true);
        return new;
      end if;
    end if;
  end if;
  insert into public.notifications(user_id,type,title,body,link)$before$,$after$begin
  insert into public.notifications(user_id,type,title,body,link)$after$),
    ('public.leap_post_reschedule_chat(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,text)'::regprocedure,$before$      -- This booking already generated a group alert. Keep the optional text private
      -- without a second, generic push to the primary account.
      p_staff:=case when p_staff='a444e83b-e56a-4d5f-95d0-ea0976f01a89'::uuid
             then 'c4a7bb71-540e-4d41-ad53-c49f7085602b'::uuid else p_staff end;
      insert into public.leap_chat_messages(id,client_id,staff_id,sender_id,body,booking_id,booking_starts_at)
      values(gen_random_uuid(),p_client,p_staff,p_staff,p_note,p_booking,p_start);$before$,$after$      perform public.leap_send_chat_message(
        gen_random_uuid(),p_client,p_staff,p_sender,p_note,p_booking,p_start
      );$after$)
  ) as patches(fn, fragment, replacement)
  loop
    src:=pg_get_functiondef(item.fn);
    if length(src)-length(replace(src,item.fragment,''))<>length(item.fragment)
       or strpos(src,item.replacement)>0 and strpos(item.fragment,item.replacement)=0 then
      raise exception 'Unexpected definition for %',item.fn;
    end if;
    execute replace(src,item.fragment,item.replacement);
  end loop;
end
$patch$;
drop function public.leap_schedule_chat(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,boolean,text);
drop function public.leap_schedule_notices(uuid,uuid[],uuid,uuid,uuid,timestamptz,timestamptz,boolean);
commit;
