-- Keep the existing function/job name so no second notification schedule is added.
create or replace function public.leap_notify_top10_drop() returns void
language plpgsql set search_path='' as $$
declare month_key text:=to_char(now() at time zone 'Europe/Lisbon','YYYY-MM'); fallback_trainer uuid;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('leap-ranking-top10',0)) then return; end if;
 select id into fallback_trainer from public.trainers where active order by slug,id limit 1;
 delete from public.leap_ranking_top10_state where period<>month_key or position>5;
 with boards as (
  select distinct coalesce(p.trainer_id,fallback_trainer) trainer_id
  from public.profiles p where p.role='client' and p.approval_status='approved' and p.access_blocked is not true
 ), current_board as materialized (
  select b.trainer_id,r.client_id,r.rank as position
  from boards b cross join lateral public.get_leaderboard_month(b.trainer_id,month_key) r
  join public.profiles p on p.id=r.client_id
  where b.trainer_id is not null and p.approval_status='approved' and p.access_blocked is not true
    and coalesce(p.trainer_id,fallback_trainer)=b.trainer_id
 ), current_top as materialized (
  select * from current_board where position between 1 and 5
 ), removed as (
  delete from public.leap_ranking_top10_state s where s.period=month_key and not exists (
   select 1 from current_top c where c.trainer_id=s.trainer_id and c.client_id=s.client_id
  )
 ), saved as (
  insert into public.leap_ranking_top10_state(period,trainer_id,client_id,position)
  select month_key,trainer_id,client_id,position from current_top
  on conflict(period,trainer_id,client_id) do update set position=excluded.position
   where leap_ranking_top10_state.position<>excluded.position
 )
 insert into public.notifications(user_id,type,title,body,link)
 select c.client_id,'ranking_position_drop','Desceste no Ranking LEAP',
  format('Passaste do %s.º para o %s.º lugar.',s.position,c.position),'/app/leaderboard'
 from current_board c join public.leap_ranking_top10_state s
  on s.period=month_key and s.trainer_id=c.trainer_id and s.client_id=c.client_id
 where s.position between 1 and 5 and c.position>s.position;
end $$;
revoke execute on function public.leap_notify_top10_drop() from public,anon,authenticated;
-- No invocation here: never generate client messages while applying the migration.

-- Exercise the full emitter on isolated fixtures, not real clients/notifications.
create temporary table drop_test_profiles(id uuid,trainer_id uuid,role text,approval_status text,access_blocked boolean) on commit drop;
create temporary table drop_test_trainers(id uuid,active boolean,slug text) on commit drop;
create temporary table drop_test_board(trainer_id uuid,client_id uuid,rank integer) on commit drop;
create temporary table drop_test_state(like public.leap_ranking_top10_state including all) on commit drop;
create temporary table drop_test_notifications(user_id uuid,type text,title text,body text,link text) on commit drop;
create function pg_temp.drop_test_rank(p_trainer uuid,p_month text)
returns table(client_id uuid,rank integer) language sql set search_path='' as $$
 select b.client_id,b.rank from pg_temp.drop_test_board b where b.trainer_id=p_trainer;
$$;
do $test$
declare d text; t uuid:=gen_random_uuid(); c1 uuid:=gen_random_uuid();c2 uuid:=gen_random_uuid();c3 uuid:=gen_random_uuid();c4 uuid:=gen_random_uuid();m text:=to_char(now() at time zone 'Europe/Lisbon','YYYY-MM');
begin
 insert into drop_test_trainers values(t,true,'fixture');
 insert into drop_test_profiles values(c1,t,'client','approved',false),(c2,t,'client','approved',false),(c3,t,'client','approved',false),(c4,t,'client','approved',false);
 insert into drop_test_board values(t,c1,2),(t,c2,6),(t,c3,7),(t,c4,3);
 insert into drop_test_state values(m,t,c1,1),(m,t,c2,5),(m,t,c3,6),(m,t,c4,4);
 d:=pg_get_functiondef('public.leap_notify_top10_drop()'::regprocedure);
 d:=replace(d,'public.leap_notify_top10_drop','pg_temp.drop_test_emit');
 d:=replace(d,'leap-ranking-top10','leap-ranking-top5-isolated-test');
 d:=replace(d,'public.leap_ranking_top10_state','pg_temp.drop_test_state');
 d:=replace(d,'leap_ranking_top10_state.position','drop_test_state.position');
 d:=replace(d,'public.profiles','pg_temp.drop_test_profiles');
 d:=replace(d,'public.trainers','pg_temp.drop_test_trainers');
 d:=replace(d,'public.get_leaderboard_month','pg_temp.drop_test_rank');
 d:=replace(d,'public.notifications','pg_temp.drop_test_notifications');
 execute d;
 perform pg_temp.drop_test_emit();
 if (select count(*) from drop_test_notifications)<>2 or exists(select 1 from drop_test_notifications where user_id in(c3,c4)) then raise exception 'Top5 notification selection failed';end if;
 if exists(select 1 from drop_test_state where position>5) then raise exception 'State still includes outside top5';end if;
 perform pg_temp.drop_test_emit();
 if (select count(*) from drop_test_notifications)<>2 then raise exception 'Duplicate notification on unchanged ranking';end if;
 update drop_test_board set rank=3 where client_id=c1;
 update drop_test_board set rank=8 where client_id=c2;
 perform pg_temp.drop_test_emit();
 if (select count(*) from drop_test_notifications)<>3 then raise exception 'Subsequent top5 drop failed';end if;
end $test$;
