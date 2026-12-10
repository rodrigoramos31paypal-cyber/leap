-- Prepared locally only. No calendar/booking/notes tables are changed.
create schema if not exists leap_private;
revoke all on schema leap_private from public, anon;
grant usage on schema leap_private to authenticated;

create table leap_private.day_task_series (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check (length(btrim(title)) between 1 and 160),
 starts_on date not null,
 ends_on date,
 frequency text not null check (frequency in ('daily','weekly')),
 weekdays smallint[] not null default '{}',
 generated_through date,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (ends_on is null or ends_on>=starts_on-1),
 check (frequency <> 'weekly' or (cardinality(weekdays)>0 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[]))
);
create table leap_private.day_tasks (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check (length(btrim(title)) between 1 and 160),
 planned_on date not null,
 is_priority boolean not null default false,
 completed_at timestamptz,
 cancelled_at timestamptz,
 series_id uuid references leap_private.day_task_series(id) on delete restrict,
 occurrence_on date,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((series_id is null)=(occurrence_on is null)),
 unique(series_id,occurrence_on)
);
create index day_tasks_owner_date on leap_private.day_tasks(owner_id,planned_on) where cancelled_at is null;
create index day_tasks_pending on leap_private.day_tasks(owner_id,planned_on) where cancelled_at is null and completed_at is null;
alter table leap_private.day_tasks enable row level security;
alter table leap_private.day_task_series enable row level security;
-- Defense in depth: tables are not granted to API roles. All operations go through checked RPCs.
revoke all on leap_private.day_tasks,leap_private.day_task_series from public,anon,authenticated;
create policy own_tasks on leap_private.day_tasks for all to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy own_series on leap_private.day_task_series for all to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));

create function leap_private.my_day_owner() returns uuid language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and role='owner' and not coalesce(access_blocked,false)) then
  raise exception 'Acesso privado.' using errcode='42501';
 end if;
 return uid;
end $$;
revoke all on function leap_private.my_day_owner() from public,anon,authenticated;

create function leap_private.read_my_day(p_from date,p_to date) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner(); s record; result jsonb;
begin
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>30 or p_from<'2000-01-01'::date or p_to>((now() at time zone 'Europe/Lisbon')::date+366) then raise exception 'Intervalo inválido.'; end if;
 -- Serializes generation and mutations for this owner; duplicate reads cannot duplicate occurrences.
 perform pg_advisory_xact_lock(hashtextextended('my_day:'||uid::text,0));
 for s in select * from leap_private.day_task_series where owner_id=uid and starts_on<=p_to loop
  insert into leap_private.day_tasks(owner_id,title,planned_on,series_id,occurrence_on)
  select uid,s.title,d::date,s.id,d::date from generate_series(greatest(s.starts_on,coalesce(s.generated_through+1,s.starts_on))::timestamp,least(p_to,coalesce(s.ends_on,p_to))::timestamp,interval '1 day') d
  where s.frequency='daily' or extract(dow from d)::smallint=any(s.weekdays)
  on conflict (series_id,occurrence_on) do nothing;
  update leap_private.day_task_series set generated_through=greatest(coalesce(generated_through,starts_on-1),least(p_to,coalesce(ends_on,p_to))) where id=s.id;
 end loop;
 select jsonb_build_object(
 'tasks',coalesce((select jsonb_agg(t order by t.planned_on,t.created_at,t.id) from leap_private.day_tasks t where t.owner_id=uid and t.planned_on between p_from and p_to and t.cancelled_at is null),'[]'::jsonb),
 'pending',coalesce((select jsonb_agg(t order by t.planned_on,t.created_at) from (select * from leap_private.day_tasks where owner_id=uid and planned_on<p_from and completed_at is null and cancelled_at is null order by planned_on,created_at limit 200)t),'[]'::jsonb),
 'pending_count',(select count(*) from leap_private.day_tasks where owner_id=uid and planned_on<p_from and completed_at is null and cancelled_at is null)
 ) into result;
 return result;
end $$;

create function leap_private.mutate_my_day(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner(); t leap_private.day_tasks; task_id uuid; series uuid; v_title text; day date; priority boolean; freq text; days smallint[]; last_day date;
begin
 perform pg_advisory_xact_lock(hashtextextended('my_day:'||uid::text,0));
 if p_action is null or p_action not in ('create','update','toggle','delete','stop_series') then raise exception 'Ação inválida.'; end if;
 if p_action <> 'create' then
  select * into t from leap_private.day_tasks where id=(p_payload->>'id')::uuid and owner_id=uid and cancelled_at is null for update;
  if not found then raise exception 'Tarefa não encontrada.' using errcode='42501'; end if;
  if p_payload->>'version' is distinct from t.updated_at::text and (p_payload->>'version')::timestamptz is distinct from t.updated_at then raise exception 'A tarefa foi alterada. Atualiza a página e tenta novamente.' using errcode='40001'; end if;
  task_id:=t.id;
 end if;
 if p_action in ('create','update') then
  v_title:=btrim(p_payload->>'title');day:=(p_payload->>'planned_on')::date;priority:=coalesce((p_payload->>'is_priority')::boolean,false);
  if v_title is null or length(v_title) not between 1 and 160 or day is null or day<'2000-01-01'::date or day>((now() at time zone 'Europe/Lisbon')::date+366) then raise exception 'Título ou data inválidos.'; end if;
  if priority and (select count(*) from leap_private.day_tasks where owner_id=uid and planned_on=day and is_priority and cancelled_at is null and id is distinct from task_id)>=3 then raise exception 'Podes destacar até três prioridades por dia.' using errcode='23514'; end if;
  if p_action='create' then
   freq:=coalesce(p_payload->>'frequency','once');
   if freq not in ('once','daily','weekly') then raise exception 'Recorrência inválida.'; end if;
   if freq <> 'once' then
    select coalesce(array_agg(distinct value::smallint),'{}'::smallint[]) into days from jsonb_array_elements_text(coalesce(p_payload->'weekdays','[]'::jsonb));
    if freq='weekly' and (not (extract(dow from day)::smallint=any(days)) or not days <@ array[0,1,2,3,4,5,6]::smallint[]) then raise exception 'Seleciona os dias da semana, incluindo o dia inicial.'; end if;
    last_day:=nullif(p_payload->>'ends_on','')::date;
    if last_day is not null and (last_day<day or last_day>'2100-12-31'::date) then raise exception 'Fim de recorrência inválido.'; end if;
    insert into leap_private.day_task_series(owner_id,title,starts_on,ends_on,frequency,weekdays) values(uid,v_title,day,last_day,freq,days) returning id into series;
   end if;
   insert into leap_private.day_tasks(owner_id,title,planned_on,is_priority,series_id,occurrence_on) values(uid,v_title,day,priority,series,case when series is not null then day end) returning id into task_id;
  else
   update leap_private.day_tasks set title=v_title,planned_on=day,is_priority=priority,updated_at=clock_timestamp() where id=task_id;
  end if;
 elsif p_action='toggle' then
  if p_payload->>'done' not in ('true','false') or p_payload->>'done' is null then raise exception 'Estado inválido.'; end if;
  update leap_private.day_tasks set completed_at=case when (p_payload->>'done')::boolean then coalesce(completed_at,clock_timestamp()) end,updated_at=clock_timestamp() where id=task_id;
 elsif p_action='delete' then
  -- Tombstone prevents a deleted recurring occurrence from being generated again.
  update leap_private.day_tasks set cancelled_at=clock_timestamp(),updated_at=clock_timestamp() where id=task_id;
 elsif p_action='stop_series' then
  if t.series_id is null then raise exception 'Esta tarefa não é recorrente.'; end if;
  -- Stop from the original occurrence date; completed history stays intact.
  update leap_private.day_task_series set ends_on=least(coalesce(ends_on,t.occurrence_on-1),t.occurrence_on-1),updated_at=clock_timestamp() where id=t.series_id and owner_id=uid;
  update leap_private.day_tasks set cancelled_at=clock_timestamp(),updated_at=clock_timestamp() where series_id=t.series_id and owner_id=uid and occurrence_on>=t.occurrence_on and completed_at is null and cancelled_at is null;
 end if;
 return task_id;
end $$;
revoke all on function leap_private.read_my_day(date,date),leap_private.mutate_my_day(text,jsonb) from public,anon;
grant execute on function leap_private.read_my_day(date,date),leap_private.mutate_my_day(text,jsonb) to authenticated;
-- Public wrappers are invoker-only. Sensitive implementation remains in an unexposed schema.
create function public.my_day_read(p_from date,p_to date) returns jsonb language sql security invoker set search_path='' as $$ select leap_private.read_my_day(p_from,p_to) $$;
create function public.my_day_mutate(p_action text,p_payload jsonb) returns uuid language sql security invoker set search_path='' as $$ select leap_private.mutate_my_day(p_action,p_payload) $$;
revoke all on function public.my_day_read(date,date),public.my_day_mutate(text,jsonb) from public,anon;
grant execute on function public.my_day_read(date,date),public.my_day_mutate(text,jsonb) to authenticated;
