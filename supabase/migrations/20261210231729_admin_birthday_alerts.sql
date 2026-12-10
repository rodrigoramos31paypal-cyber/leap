begin;
-- Private delivery receipts: never exposed via the Data API.
create table public.leap_admin_birthday_receipts (
 owner_id uuid not null references public.profiles(id) on delete cascade,
 client_id uuid not null references public.profiles(id) on delete cascade,
 birthday_year integer not null,
 primary key(owner_id,client_id,birthday_year)
);
alter table public.leap_admin_birthday_receipts enable row level security;
revoke all on public.leap_admin_birthday_receipts from public,anon,authenticated,service_role;

create function public.leap_notify_admin_birthdays() returns integer
language plpgsql security definer set search_path='' as $$
declare local_now timestamp := now() at time zone 'Europe/Lisbon';
 today date := local_now::date; delivered integer;
begin
 -- The two UTC slots below cover 09:00 both in winter and summer.
 if extract(hour from local_now)<9 then return 0; end if;
 with claimed as (
  insert into public.leap_admin_birthday_receipts(owner_id,client_id,birthday_year)
  select o.id,c.id,extract(year from today)::integer
  from public.profiles o cross join public.profiles c
  where o.role='owner' and o.access_blocked is not true
   and c.role='client' and c.approval_status='approved' and c.access_blocked is not true
   and (c.email is null or c.email not ilike '%@removido.invalid')
   and c.date_of_birth<=today
   and (
    to_char(c.date_of_birth,'MM-DD')=to_char(today,'MM-DD')
    -- In non-leap years, 29 February birthdays are remembered on 28 February.
    or (to_char(c.date_of_birth,'MM-DD')='02-29' and to_char(today,'MM-DD')='02-28'
     and extract(day from (date_trunc('month',today)+interval '1 month - 1 day'))=28)
   )
  on conflict do nothing returning owner_id,client_id
 )
 insert into public.notifications(user_id,type,title,body,link)
 select k.owner_id,'client_birthday_admin','🎂 Aniversário hoje',
  'Hoje é aniversário de '||coalesce(nullif(btrim(c.full_name),''),'um cliente LEAP')||'.',
  '/admin/clientes/'||c.id::text
 from claimed k join public.profiles c on c.id=k.client_id;
 get diagnostics delivered=row_count;
 return delivered;
end;
$$;
revoke all on function public.leap_notify_admin_birthdays() from public,anon,authenticated,service_role;
select cron.schedule('leap-admin-birthdays','0 8,9 * * *','select public.leap_notify_admin_birthdays();');
commit;
