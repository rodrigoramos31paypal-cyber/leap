-- Only the signed-in, approved client can read their own monthly adjustment.
create function public.get_my_activity_adjustments(p_month date)
returns table(delta integer,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
 select a.delta,a.updated_at from leap_ranking.activity_adjustments a
 join public.profiles p on p.id=a.client_id
 where a.client_id=auth.uid() and a.month_start=p_month
 and p.role='client' and p.approval_status='approved' and p.access_blocked is not true;
$$;
revoke all on function public.get_my_activity_adjustments(date) from public,anon;
grant execute on function public.get_my_activity_adjustments(date) to authenticated;
