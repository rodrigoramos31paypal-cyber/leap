-- Historical records keep an unknown performance date; do not infer it from approval.
alter table public.leap_records add column performed_on date;
create function public.leap_record_submit(p_client uuid,p_category text,p_value integer,p_period date,p_submission uuid,p_jpeg text,p_performed_on date)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_today date:=(now() at time zone 'Europe/Lisbon')::date; v_category public.leap_record_categories%rowtype;
begin
 if not exists(select 1 from public.profiles where id=p_client and role='client' and approval_status='approved' and access_blocked is not true) then raise exception 'Acesso restrito.'; end if;
 select * into v_category from public.leap_record_categories where id=p_category and active for share;
 if not found or p_value is null or p_value<1 or p_value>v_category.max_value then raise exception 'Prova ou resultado inválido.'; end if;
 if p_performed_on is null or p_performed_on>v_today then raise exception 'Indica a data em que realizaste a prova, até hoje.'; end if;
 if v_category.monthly and date_trunc('month',p_performed_on)<>date_trunc('month',v_today) then raise exception 'Nas provas mensais, seleciona uma data do mês atual.'; end if;
 if p_period is null or p_period<>(case when v_category.monthly then date_trunc('month',p_performed_on)::date else p_performed_on end) then raise exception 'Período inválido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_client::text,0));
 select id into v_id from public.leap_records where submission_id=p_submission and client_id=p_client;
 if found then return v_id; end if;
 if (select count(*) from public.leap_records where client_id=p_client and created_at >= v_today::timestamp at time zone 'Europe/Lisbon')>=10 then raise exception 'Limite diário de envios atingido.'; end if;
 insert into public.leap_records(client_id,category,value,period,submission_id,performed_on) values(p_client,p_category,p_value,p_period,p_submission,p_performed_on) returning id into v_id;
 insert into public.leap_record_proofs(record_id,jpeg) values(v_id,p_jpeg);
 return v_id;
end $$;
revoke all on function public.leap_record_submit(uuid,text,integer,date,uuid,text,date) from public,anon,authenticated;
grant execute on function public.leap_record_submit(uuid,text,integer,date,uuid,text,date) to service_role;
-- Keep the existing six-argument RPC for older clients during deployment.

-- Regression checks use isolated temporary tables, never client records or photos.
create temporary table record_date_fixture(id uuid default gen_random_uuid(),client_id uuid,category text,value integer,period date,submission_id uuid,performed_on date,created_at timestamptz default now()) on commit drop;
create temporary table record_date_proofs(record_id uuid,jpeg text) on commit drop;
do $test$
declare d text; c uuid; v_id uuid; token uuid; today date:=(now() at time zone 'Europe/Lisbon')::date; blocked boolean;
begin
 select id into c from public.profiles where role='client' and approval_status='approved' and access_blocked is not true limit 1;
 if c is null then raise exception 'Missing approved client for isolated test'; end if;
 d:=pg_get_functiondef('public.leap_record_submit(uuid,text,integer,date,uuid,text,date)'::regprocedure);
 d:=replace(replace(replace(d,'public.leap_record_submit','pg_temp.record_date_submit'),'public.leap_records','pg_temp.record_date_fixture'),'public.leap_record_proofs','pg_temp.record_date_proofs');
 execute d;
 token:=gen_random_uuid();
 v_id:=pg_temp.record_date_submit(c,'plank',607,today-1,token,'fixture',today-1);
 if not exists(select 1 from record_date_fixture where id=v_id and performed_on=today-1 and period=today-1) then raise exception 'Performance date not saved'; end if;
 if pg_temp.record_date_submit(c,'plank',607,today-1,token,'fixture',today-1)<>v_id then raise exception 'Retry not idempotent'; end if;
 blocked:=false;begin perform pg_temp.record_date_submit(c,'plank',607,today+1,gen_random_uuid(),'fixture',today+1);exception when raise_exception then blocked:=true;end;
 if not blocked then raise exception 'Future date accepted';end if;
 blocked:=false;begin perform pg_temp.record_date_submit(c,'plank',607,today,gen_random_uuid(),'fixture',null);exception when raise_exception then blocked:=true;end;
 if not blocked then raise exception 'Missing date accepted';end if;
 perform pg_temp.record_date_submit(c,'steps',100,date_trunc('month',today)::date,gen_random_uuid(),'fixture',today);
 blocked:=false;begin perform pg_temp.record_date_submit(c,'steps',100,(date_trunc('month',today)-interval '1 month')::date,gen_random_uuid(),'fixture',(date_trunc('month',today)-interval '1 day')::date);exception when raise_exception then blocked:=true;end;
 if not blocked then raise exception 'Past month accepted';end if;
end $test$;
