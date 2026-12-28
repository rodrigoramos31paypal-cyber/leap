-- Owner-initiated session overlaps only. No row, trigger, signature or grant changes.
-- Refuse schema drift instead of silently replacing unrelated booking rules.
begin;
do $migration$
declare
  fn regprocedure;
  src text;
  needle text;
  replacement text;
begin
  fn := 'public.booking_change(uuid,text,uuid,timestamptz,text,uuid)'::regprocedure;
  src := pg_get_functiondef(fn);
  needle := $before$ or exists(select from public.bookings where trainer_id=b.trainer_id and id<>bid and status in ('booked','confirmed') and starts_at<finish and ends_at>target)
 or exists(select from public.booking_change_requests$before$;
  replacement := $after$ then raise exception 'invalid_time';end if;
 if exists(select from public.bookings where trainer_id=b.trainer_id and id<>bid and status in ('booked','confirmed') and starts_at<finish and ends_at>target)
 and not exists (
   select 1 from public.profiles p where p.role='owner' and p.access_blocked is not true
   and p.id=case
     when p_action='ask' and is_staff then p_actor
     when p_action='accept' and r.state='pending' then r.actor
   end
 ) then raise exception 'session_conflict';end if;
 if exists(select from public.booking_change_requests$after$;
  if (length(src)-length(replace(src,needle,''))) <> length(needle)
     or strpos(src,replacement)>0 then
    raise exception 'Unexpected reschedule definition in %',fn;
  end if;
  execute replace(src,needle,replacement);

  fn := 'public.reschedule_booking_admin(uuid,timestamptz,integer,boolean,boolean)'::regprocedure;
  src := pg_get_functiondef(fn);
  needle := $before$  if not coalesce(p_force, false) and exists (
    select 1 from bookings
    where trainer_id = v_trainer
      and id <> p_old_booking_id$before$;
  replacement := $after$  if not coalesce(p_force, false)
    and not exists (select 1 from public.profiles p where p.id=v_actor
      and p.role='owner' and p.access_blocked is not true)
    and exists (
    select 1 from bookings
    where trainer_id = v_trainer
      and id <> p_old_booking_id$after$;
  if (length(src)-length(replace(src,needle,''))) <> length(needle)
     or strpos(src,replacement)>0 then
    raise exception 'Unexpected reschedule definition in %',fn;
  end if;
  execute replace(src,needle,replacement);
end
$migration$;
commit;
