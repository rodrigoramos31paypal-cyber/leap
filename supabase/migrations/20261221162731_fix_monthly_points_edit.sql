CREATE OR REPLACE FUNCTION public.set_admin_client_month_activities(p_client uuid, p_actor uuid, p_month date, p_expected integer, p_total integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  current_month date := date_trunc('month', now() at time zone 'Europe/Lisbon')::date;
  current_total integer;
  can_edit boolean;
  organic integer;
begin
  if p_month is distinct from current_month then return 'stale'; end if;
  if p_total is null or p_total < 0 or p_total > 100000 then return 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_client::text || ':' || current_month::text, 0));
  select s.total, s.editable into current_total, can_edit
  from public.get_admin_client_month_activities(p_client, p_actor) s;
  if can_edit is distinct from true then return 'denied'; end if;
  if current_total is distinct from p_expected then return 'stale'; end if;
  select (case when current_month >= date '2026-12-01' then 2 else 1 end) * t.pt_done_month + t.extra_month into organic
  from leap_ranking.month_totals(p_client, current_month, now()) t;
  insert into leap_ranking.activity_adjustments (client_id, month_start, delta, updated_by)
  values (p_client, current_month, p_total - organic, p_actor)
  on conflict (client_id, month_start) do update
     set delta = excluded.delta, updated_by = excluded.updated_by, updated_at = now();
  return 'ok';
end;
$function$
;
revoke all on function public.set_admin_client_month_activities(uuid,uuid,date,integer,integer) from public,anon,authenticated;
grant execute on function public.set_admin_client_month_activities(uuid,uuid,date,integer,integer) to service_role;
