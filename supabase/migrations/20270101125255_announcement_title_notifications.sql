-- Only genuine new publications reach this trigger (including a published
-- podium). No backfill, draft changes, retries ON CONFLICT or withdrawals.
create function public.leap_announce_to_clients() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.notifications(user_id, type, title, body, link)
  select p.id, 'announcement', new.title, 'Toca para ler o comunicado na LEAP.',
         '/app/comunicados?aviso=' || new.id::text
    from public.profiles p
   where p.role = 'client' and p.approval_status = 'approved'
     and p.access_blocked is not true;
  return new;
end;
$$;
revoke all on function public.leap_announce_to_clients() from public, anon, authenticated;

-- The existing booking title rewrite must not rename an announcement.
do $$
begin
  if exists (select 1 from pg_trigger where tgrelid = 'public.notifications'::regclass
             and tgname = 'trg_rewrite_notification_title' and tgfoid = to_regprocedure('public.rewrite_notification_title()')
             and tgtype = 7 and tgnargs = 0 and tgqual is null and tgenabled = 'O') then
    create or replace trigger trg_rewrite_notification_title before insert on public.notifications
    for each row when (new.type is distinct from 'announcement')
    execute function public.rewrite_notification_title();
  end if;
end;
$$;

create trigger leap_notify_announcement after insert on public.leap_announcements
for each row when (new.active and new.published_at <= now() and new.expires_at > now())
execute function public.leap_announce_to_clients();

-- A client may read the popup without ever opening the bell.
create function public.leap_announcement_notice_read() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.notifications set read_at = new.read_at
   where user_id = new.client_id and type = 'announcement' and read_at is null
     and link = '/app/comunicados?aviso=' || new.announcement_id::text;
  return new;
end;
$$;
revoke all on function public.leap_announcement_notice_read() from public, anon, authenticated;
create trigger leap_sync_announcement_read after insert on public.leap_announcement_reads
for each row execute function public.leap_announcement_notice_read();
