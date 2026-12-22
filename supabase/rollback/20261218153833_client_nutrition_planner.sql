-- After reverting the application. Retain the private data for restoration.
revoke all on public.client_nutrition_plans from public, anon, authenticated, service_role;
drop policy if exists nutrition_plan_read on public.client_nutrition_plans;
drop policy if exists nutrition_plan_create on public.client_nutrition_plans;
drop policy if exists nutrition_plan_write on public.client_nutrition_plans;
alter table public.client_nutrition_plans rename to archived_client_nutrition_plans_20261218;
