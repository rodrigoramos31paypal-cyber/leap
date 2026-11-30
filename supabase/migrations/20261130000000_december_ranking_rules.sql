-- Rules effective in mainland Portugal from December 2026; historical scoring unchanged.
create function leap_ranking.enforce_daily_rules() returns trigger
language plpgsql set search_path='' as $$
declare v_day date := (now() at time zone 'Europe/Lisbon')::date; v_total int; v_auto int;
begin
 if v_day < date '2026-12-01' then return new; end if;
 if TG_OP='UPDATE' then
   if new.client_id is distinct from old.client_id or new.activity_date is distinct from old.activity_date or new.type is distinct from old.type then
     raise exception 'Não é permitido alterar o dia, cliente ou tipo de uma atividade.';
   end if;
   return new;
 end if;
 if new.activity_date <> v_day then raise exception 'Só podes registar atividades do próprio dia (hora de Portugal).'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.client_id::text || ':' || v_day::text, 0));
 select count(*), count(*) filter(where type='autonomous') into v_total,v_auto
 from public.activities where client_id=new.client_id and activity_date=v_day and status <> 'rejected';
 if v_total>=2 then raise exception 'Já atingiste o máximo de duas atividades extra por dia.'; end if;
 if new.type='autonomous' and v_auto>=1 then raise exception 'Só podes registar um treino autónomo por dia; a outra atividade pode ser cardio.'; end if;
 return new;
end; $$;
create trigger enforce_daily_activity_rules before insert or update on public.activities
for each row execute function leap_ranking.enforce_daily_rules();
-- Deferred because the existing cardio RPC inserts the proof before updating its duration.
create function leap_ranking.require_cardio_minutes() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.activity_date >= date '2026-12-01' and exists (
 select 1 from public.activities where id=new.id and type='cardio' and (duration_minutes is null or duration_minutes<1)) then
 raise exception 'É obrigatório indicar os minutos de cardio.';
 end if;
 return null;
end; $$;
create constraint trigger require_cardio_minutes after insert or update on public.activities
 deferrable initially deferred for each row execute function leap_ranking.require_cardio_minutes();
-- Retain session counts, weight only the ranking score.
do $$ declare d text; begin
 d:=pg_get_functiondef('leap_ranking.month_totals(uuid,date,timestamptz)'::regprocedure);
 d:=replace(d,'counts.pt + counts.extra + coalesce(adj.delta, 0)', '(case when p_start >= date ''2026-12-01'' then 2 else 1 end) * counts.pt + counts.extra + coalesce(adj.delta, 0)');
 execute d;
 d:=pg_get_functiondef('public.get_leaderboard_month(uuid,text)'::regprocedure);
 d:=replace(d,'sc.current_streak desc,', 'sc.current_streak desc,
         (case when v_m_start >= date ''2026-12-01'' then (select coalesce(sum(a.duration_minutes),0) from public.activities a where a.client_id=sc.client_id and a.type=''cardio'' and a.status=''validated'' and a.activity_date >= v_m_start and a.activity_date < v_m_end) else 0 end) desc,');
 execute d;
end $$;
-- Legacy callers use exactly the same monthly score and tie-break order.
create or replace function public.get_leaderboard(p_trainer uuid)
returns table(client_id uuid,full_name text,pack_pct integer,pt_done_month integer,extra_month integer,activities_total integer,current_streak integer,rank integer)
language sql security definer set search_path='' as $$
 select * from public.get_leaderboard_month(p_trainer,to_char(now() at time zone 'Europe/Lisbon','YYYY-MM'));
$$;
-- Transactional regression checks on isolated fixtures, never on client data.
create temporary table december_rule_test (id uuid default gen_random_uuid(),client_id uuid,type text,activity_date date,status text default 'pending',duration_minutes integer);
do $test$
declare d text; c uuid:=gen_random_uuid(); caught boolean;
begin
 d:=pg_get_functiondef('leap_ranking.enforce_daily_rules()'::regprocedure);
 d:=replace(replace(replace(d,'leap_ranking.enforce_daily_rules','pg_temp.test_daily_rules'),'public.activities','pg_temp.december_rule_test'), '(now() at time zone ''Europe/Lisbon'')::date', 'date ''2026-12-01'''); execute d;
 d:=pg_get_functiondef('leap_ranking.require_cardio_minutes()'::regprocedure);
 d:=replace(replace(d,'leap_ranking.require_cardio_minutes','pg_temp.test_cardio_minutes'),'public.activities','pg_temp.december_rule_test'); execute d;
 execute 'create trigger test_daily before insert or update on december_rule_test for each row execute function pg_temp.test_daily_rules()';
 execute 'create trigger test_minutes after insert or update on december_rule_test for each row execute function pg_temp.test_cardio_minutes()';
 insert into december_rule_test(client_id,type,activity_date,duration_minutes) values(c,'cardio','2026-12-01',20),(c,'cardio','2026-12-01',45);
 caught:=false; begin insert into december_rule_test(client_id,type,activity_date,duration_minutes) values(c,'cardio','2026-12-01',30); exception when raise_exception then caught:=true; end; if not caught then raise exception 'Third activity accepted'; end if;
 c:=gen_random_uuid();
 insert into december_rule_test(client_id,type,activity_date) values(c,'autonomous','2026-12-01');
 caught:=false; begin insert into december_rule_test(client_id,type,activity_date) values(c,'autonomous','2026-12-01'); exception when raise_exception then caught:=true; end; if not caught then raise exception 'Second autonomous accepted'; end if;
 insert into december_rule_test(client_id,type,activity_date,duration_minutes) values(c,'cardio','2026-12-01',60);
 caught:=false; begin insert into december_rule_test(client_id,type,activity_date,duration_minutes) values(gen_random_uuid(),'cardio','2026-11-30',30); exception when raise_exception then caught:=true; end; if not caught then raise exception 'Past day accepted'; end if;
 caught:=false; begin insert into december_rule_test(client_id,type,activity_date) values(gen_random_uuid(),'cardio','2026-12-01'); exception when raise_exception then caught:=true; end; if not caught then raise exception 'Missing minutes accepted'; end if;
 -- Decisions may arrive later without changing the original activity date.
 update december_rule_test set status='validated';
end $test$;
drop table december_rule_test;
