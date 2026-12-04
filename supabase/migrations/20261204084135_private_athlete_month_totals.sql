-- The athlete can read their own monthly score even when hidden from the board.
-- No client-id argument, no public visibility changes, same score calculation as the leaderboard.
create function public.get_my_athlete_month_totals()
returns table(pt_done_month integer,extra_month integer,activities_total integer)
language sql stable security definer set search_path='' as $$
 select totals.pt_done_month,totals.extra_month,totals.activities_total
 from public.profiles p
 cross join lateral leap_ranking.month_totals(p.id,date_trunc('month',now() at time zone 'Europe/Lisbon')::date,now()) totals
 where p.id=(select auth.uid()) and p.role='client' and p.approval_status='approved'
 and p.access_blocked is not true and coalesce(p.email,'') not like '%@removido.invalid';
$$;
revoke all on function public.get_my_athlete_month_totals() from public,anon,service_role;
grant execute on function public.get_my_athlete_month_totals() to authenticated;
