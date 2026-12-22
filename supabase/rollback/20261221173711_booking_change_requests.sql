-- Revert app first. Do not remove active holds or historical requests.
do $$begin
 if exists(select from public.booking_change_requests where state in ('pending','counter') and expires_at>now()) then raise exception 'Há pedidos ativos';end if;
end$$;
create or replace view public.public_busy_times with (security_invoker=false) as
 select id,trainer_id,starts_at,ends_at from public.bookings where status in ('booked','confirmed');
drop trigger guard_change_hold on public.bookings;
drop function public.guard_change_hold();
drop function public.booking_change(uuid,text,uuid,timestamptz,text,uuid);
drop function public.booking_change_event(public.booking_change_requests,uuid,text);
alter table public.booking_change_requests rename to archived_booking_change_requests_20261221;
