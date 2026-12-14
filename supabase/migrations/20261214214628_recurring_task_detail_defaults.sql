begin;
-- Additive, nullable template for NEW recurring private tasks only.
-- No UPDATE/backfill: existing task IDs, metadata, priorities, completion, rules and bookings stay unchanged.
-- The table remains private with its existing RLS/ACL; no new API or grant is introduced.
alter table leap_private.day_task_series add column details_defaults jsonb
 check(details_defaults is null or (jsonb_typeof(details_defaults)='object' and octet_length(details_defaults::text)<=65536));

create or replace function leap_private.read_my_day(p_from date,p_to date) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner(); s record; result jsonb;
begin
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>30 or p_from<'2000-01-01'::date or p_to>((now() at time zone 'Europe/Lisbon')::date+366) then raise exception 'Intervalo inválido.'; end if;
 -- Serializes generation and mutations for this owner; duplicate reads cannot duplicate occurrences.
 perform pg_advisory_xact_lock(hashtextextended('my_day:'||uid::text,0));
 for s in select * from leap_private.day_task_series where owner_id=uid and starts_on<=p_to loop
  insert into leap_private.day_tasks(owner_id,title,planned_on,series_id,occurrence_on,details)
  select uid,s.title,d::date,s.id,d::date,coalesce(s.details_defaults,'{}'::jsonb) from generate_series(greatest(s.starts_on,coalesce(s.generated_through+1,s.starts_on))::timestamp,least(p_to,coalesce(s.ends_on,p_to))::timestamp,interval '1 day') d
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

create or replace function leap_private.mutate_my_day(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner(); t leap_private.day_tasks; task_id uuid; series uuid; v_title text; day date; priority boolean; freq text; days smallint[]; last_day date; v_details jsonb; v_defaults jsonb;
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
  if p_payload ? 'details' and p_payload ? 'details_patch' then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
  if p_payload ? 'details' then v_details:=leap_private.validate_task_details(p_payload->'details',uid);end if;
  if p_payload ? 'details_patch' then
   if jsonb_typeof(p_payload->'details_patch') is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_payload->'details_patch') key where key not in ('planned_start','planned_end','duration_min','execution_mode','scheduled_times','deadline_time')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
   v_details:=(case when p_action='create' then '{}'::jsonb else t.details end)||(p_payload->'details_patch');
   -- Derived end never survives a changed start/length as stale metadata.
   if not (p_payload->'details_patch') ? 'planned_end' and exists(select 1 from jsonb_object_keys(p_payload->'details_patch') key where key in ('planned_start','duration_min','execution_mode','scheduled_times')) then v_details:=v_details-'planned_end';end if;
   if not (p_payload->'details_patch') ? 'planned_start' and jsonb_typeof(p_payload->'details_patch'->'scheduled_times')='array' and jsonb_array_length(p_payload->'details_patch'->'scheduled_times')>0 then v_details:=v_details-'planned_start';end if;
   -- Validate the complete merged state; content and checklist are retained.
   v_details:=leap_private.validate_task_details(v_details,uid);
  end if;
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
    -- Only a new series receives a template. Existing series/occurrences are never backfilled.
    -- Checklist state is occurrence-local; predecessor IDs cannot map safely to another day.
    v_defaults:=coalesce(v_details,'{}'::jsonb)||jsonb_build_object(
      'checklist',coalesce((select jsonb_agg(item||jsonb_build_object('checked',false) order by ordinal)
        from jsonb_array_elements(coalesce(v_details->'checklist','[]'::jsonb)) with ordinality as entries(item,ordinal)),'[]'::jsonb),
      'depends_on','[]'::jsonb);
    v_defaults:=leap_private.validate_task_details(v_defaults,uid);
    insert into leap_private.day_task_series(owner_id,title,starts_on,ends_on,frequency,weekdays,details_defaults)
    values(uid,v_title,day,last_day,freq,days,v_defaults) returning id into series;
   end if;
   insert into leap_private.day_tasks(owner_id,title,planned_on,is_priority,series_id,occurrence_on,details) values(uid,v_title,day,priority,series,case when series is not null then day end,coalesce(v_details,'{}'::jsonb)) returning id into task_id;
  else
   update leap_private.day_tasks set title=v_title,planned_on=day,is_priority=priority,details=coalesce(v_details,details),updated_at=clock_timestamp() where id=task_id;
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
-- CREATE OR REPLACE retains the exact function identities, owners and ACLs.
-- Existing owner validation, owner advisory lock, version checks and public invoker wrappers are retained.
commit;
