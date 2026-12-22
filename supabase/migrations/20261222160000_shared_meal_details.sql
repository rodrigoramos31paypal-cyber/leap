-- Only the server after requireOwner and the coach check. No table grants.
create or replace function public.leap_shared_meals(recipient uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 with eligible as (
  select p.client_id,p.plan from public.client_nutrition_plans p
  where (recipient is null or p.client_id=recipient)
  and exists (select from public.nutrition_orders o where o.client_id=p.client_id
   and o.status='confirmed' and o.confirmed_at<=now() and o.expires_at>now() and o.stripe_mode is distinct from 'test')
 )
 select case when recipient is null then jsonb_build_object('count',(select count(*) from eligible))
 else (select jsonb_build_object(
 'reference',case when c.payload->'reference'='true'::jsonb then e.plan->'reference' end,
 'plan',case when c.payload->'food'='true'::jsonb then jsonb_build_object(
 'monday',e.plan->'monday','days',e.plan->'days','prefs',jsonb_build_object('count',e.plan#>'{prefs,count}','times',case when c.payload->'mealDetails'='true'::jsonb then e.plan#>'{prefs,times}' end),
 'portions',case when c.payload->'mealDetails'='true'::jsonb then e.plan->'portions' end,'eaten',case when c.payload->'mealDetails'='true'::jsonb then e.plan->'eaten' end,
 'carry','{}'::jsonb) end)
 from eligible e join public.leap_coaching c on c.client_id=e.client_id and c.kind='prefs' and c.slot='settings')
 end
$$;
revoke all on function public.leap_shared_meals(uuid) from public,anon,authenticated;
grant execute on function public.leap_shared_meals(uuid) to service_role;
