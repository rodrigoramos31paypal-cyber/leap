begin;
create table public.leap_coaching (
 id uuid primary key default gen_random_uuid(),
 client_id uuid references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('prefs','session','assignment','recipe','workout','highlight')),
 slot text not null check(length(slot) between 1 and 120),
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 revision uuid not null default gen_random_uuid(),
 check ((client_id is null) = (kind in ('recipe','workout','highlight'))),
 unique nulls not distinct (client_id,kind,slot)
);
alter table public.leap_coaching enable row level security;
revoke all on public.leap_coaching from public,anon,authenticated;
grant select,insert,update on public.leap_coaching to service_role;
commit;
-- For rollback revert the app first and retain this isolated table for recovery.
