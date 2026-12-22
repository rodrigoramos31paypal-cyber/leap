-- Personal workspace, never shared with PT/other clients. The order (not a flag
-- in the plan) determines entitlement. No change to profiles, packs or bookings.
create table public.client_nutrition_plans (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  plan jsonb not null check (jsonb_typeof(plan)='object' and octet_length(plan::text) <= 98304)
);
alter table public.client_nutrition_plans enable row level security;
revoke all on public.client_nutrition_plans from public, anon, authenticated, service_role;
grant select,insert on public.client_nutrition_plans to authenticated;
grant update (plan,revision) on public.client_nutrition_plans to authenticated;
create policy nutrition_plan_read on public.client_nutrition_plans for select to authenticated
  using (client_id=(select auth.uid()) and (select public.has_nutrition_access()));
create policy nutrition_plan_create on public.client_nutrition_plans for insert to authenticated
  with check (client_id=(select auth.uid()) and (select public.has_nutrition_access()));
create policy nutrition_plan_write on public.client_nutrition_plans for update to authenticated
  using (client_id=(select auth.uid()) and (select public.has_nutrition_access()))
  with check (client_id=(select auth.uid()) and (select public.has_nutrition_access()));
