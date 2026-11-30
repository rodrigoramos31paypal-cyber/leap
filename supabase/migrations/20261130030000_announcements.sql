create table public.leap_announcements (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(btrim(title)) between 1 and 100),
 body text not null check(length(btrim(body)) between 1 and 3000),
 jpeg text check(length(jpeg)<=700000),
 created_by uuid references public.profiles(id) on delete set null,
 published_at timestamptz not null default now(),
 expires_at timestamptz not null,
 active boolean not null default true,
 check(expires_at>published_at)
);
create table public.leap_announcement_reads (
 announcement_id uuid references public.leap_announcements(id) on delete cascade,
 client_id uuid references public.profiles(id) on delete cascade,
 read_at timestamptz not null default now(),
 primary key(announcement_id,client_id)
);
alter table public.leap_announcements enable row level security;
alter table public.leap_announcement_reads enable row level security;
revoke all on public.leap_announcements,public.leap_announcement_reads from public,anon,authenticated;
grant select,insert,update on public.leap_announcements to service_role;
grant select,insert on public.leap_announcement_reads to service_role;
