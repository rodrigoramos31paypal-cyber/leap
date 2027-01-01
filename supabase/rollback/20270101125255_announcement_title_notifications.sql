drop trigger if exists leap_sync_announcement_read on public.leap_announcement_reads;
drop function if exists public.leap_announcement_notice_read();
drop trigger if exists leap_notify_announcement on public.leap_announcements;
drop function if exists public.leap_announce_to_clients();
do $$
begin
  if exists (select 1 from pg_trigger where tgrelid = 'public.notifications'::regclass
             and tgname = 'trg_rewrite_notification_title' and tgfoid = to_regprocedure('public.rewrite_notification_title()')
             and pg_get_triggerdef(oid) like '%WHEN ((new.type IS DISTINCT FROM ''announcement''::text))%' and tgenabled = 'O') then
    create or replace trigger trg_rewrite_notification_title before insert on public.notifications
    for each row execute function public.rewrite_notification_title();
  end if;
end;
$$;
