-- Prepared locally only. Definitions only: no task backfill or production writes.
-- Keep identity, owner checks, row versions, recurrence and the three-priority cap.
begin;
create or replace function leap_private.validate_task_details(p_details jsonb,p_owner uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare k text; item jsonb; ids text[]; max_length integer; v_mode text; v_times jsonb; v_start text; v_end text; v_duration integer;
begin
 if p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>65536 then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 if exists(select 1 from jsonb_object_keys(p_details) key where key not in ('planned_start','planned_end','duration_min','execution_mode','scheduled_times','deadline_time','emoji','category','category_id','objective','instructions','location','assistant_notes','checklist','resources','provenance')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 foreach k in array array['emoji','category','objective','instructions','location','assistant_notes'] loop
  max_length:=case k when 'emoji' then 16 when 'category' then 80 when 'objective' then 2000 when 'location' then 240 else 12000 end;
  if p_details ? k and (jsonb_typeof(p_details->k) is distinct from 'string' or length(p_details->>k)>max_length) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 end loop;
 if p_details->'planned_start' is not null and p_details->'planned_start'<>'null'::jsonb then
  if jsonb_typeof(p_details->'planned_start')<>'string' or (p_details->>'planned_start')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 end if;
 if p_details->'duration_min' is not null and p_details->'duration_min'<>'null'::jsonb then
  if jsonb_typeof(p_details->'duration_min')<>'number' then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
  if (p_details->>'duration_min')::numeric not between 1 and 1440 or (p_details->>'duration_min')::numeric<>trunc((p_details->>'duration_min')::numeric) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 end if;
 if p_details->'category_id' is not null and p_details->'category_id'<>'null'::jsonb then
  if jsonb_typeof(p_details->'category_id')<>'string' or not exists(select 1 from leap_private.calendar_categories c where c.id=(p_details->>'category_id')::uuid and c.owner_id=p_owner) then raise exception 'Categoria inválida.' using errcode='23514';end if;
 end if;
 foreach k in array array['checklist','resources'] loop
  if not p_details ? k then continue;end if;
  if jsonb_typeof(p_details->k)<>'array' then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
  if jsonb_array_length(p_details->k)>(case when k='checklist' then 50 else 30 end) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
  ids:=array[]::text[];
  for item in select value from jsonb_array_elements(p_details->k) loop
   if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'id') is distinct from 'string' or coalesce(item->>'id','')!~'^[A-Za-z0-9_-]{1,80}$' or item->>'id'=any(ids) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
   ids:=array_append(ids,item->>'id');
   if k='checklist' then
    if jsonb_typeof(item->'text') is distinct from 'string' or length(btrim(item->>'text')) not between 1 and 500 or jsonb_typeof(item->'checked') is distinct from 'boolean' or exists(select 1 from jsonb_object_keys(item) key where key not in ('id','text','checked')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
   else
    if jsonb_typeof(item->'label') is distinct from 'string' or length(btrim(item->>'label')) not between 1 and 160 or jsonb_typeof(item->'kind') is distinct from 'string' or item->>'kind' not in ('link','material','reference') or exists(select 1 from jsonb_object_keys(item) key where key not in ('id','label','url','kind','description')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
    if item ? 'url' and (jsonb_typeof(item->'url') is distinct from 'string' or length(item->>'url')>2048 or (item->>'url')!~*'^https?://[^[:space:][:cntrl:]]+$') then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
    if item ? 'description' and (jsonb_typeof(item->'description') is distinct from 'string' or length(item->>'description')>2000) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
   end if;
  end loop;
 end loop;
 item:=p_details->'provenance';
 if item is not null and item<>'null'::jsonb then
  if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'kind') is distinct from 'string' or item->>'kind' not in ('manual','assistant','import') or exists(select 1 from jsonb_object_keys(item) key where key not in ('kind','source','reference')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
  if item ? 'source' and (jsonb_typeof(item->'source') is distinct from 'string' or length(item->>'source')>160) or item ? 'reference' and (jsonb_typeof(item->'reference') is distinct from 'string' or length(item->>'reference')>2000) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 end if;

 if p_details ? 'execution_mode' and (jsonb_typeof(p_details->'execution_mode') is distinct from 'string' or p_details->>'execution_mode' not in ('manual','scheduled')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 v_mode:=coalesce(p_details->>'execution_mode','manual');
 foreach k in array array['planned_end','deadline_time'] loop
  if p_details->k is not null and p_details->k<>'null'::jsonb and (jsonb_typeof(p_details->k) is distinct from 'string' or (p_details->>k)!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 end loop;
 if p_details ? 'scheduled_times' then
  if jsonb_typeof(p_details->'scheduled_times') is distinct from 'array' then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
  if jsonb_array_length(p_details->'scheduled_times')>12 or exists(select 1 from jsonb_array_elements(p_details->'scheduled_times') value where jsonb_typeof(value) is distinct from 'string' or (value#>>'{}')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 end if;
 select coalesce(jsonb_agg(times.clock_time order by times.clock_time),'[]'::jsonb) into v_times from(select distinct value#>>'{}' clock_time from jsonb_array_elements(coalesce(p_details->'scheduled_times','[]'::jsonb)))times;
 v_start:=coalesce(v_times->>0,p_details->>'planned_start');v_duration:=(p_details->>'duration_min')::numeric::integer;
 if jsonb_array_length(v_times)>0 and p_details->>'planned_start' is not null and p_details->>'planned_start' is distinct from v_times->>0 then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 if (v_mode='scheduled' or jsonb_array_length(v_times)>1) and (v_duration is not null or p_details->>'planned_end' is not null) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 v_end:=case when v_start is not null and v_duration is not null then to_char((v_start::time+make_interval(mins=>v_duration))::time,'HH24:MI') end;
 if p_details->>'planned_end' is not null and p_details->>'planned_end' is distinct from v_end then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 p_details:=p_details||jsonb_build_object('execution_mode',v_mode,'planned_start',v_start,'planned_end',v_end,'duration_min',v_duration,'scheduled_times',v_times,'deadline_time',p_details->>'deadline_time');
 return p_details;
end $$;
revoke all on function leap_private.validate_task_details(jsonb,uuid) from public,anon,authenticated;

create or replace function leap_private.mutate_my_day(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner(); t leap_private.day_tasks; task_id uuid; series uuid; v_title text; day date; priority boolean; freq text; days smallint[]; last_day date; v_details jsonb;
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
    insert into leap_private.day_task_series(owner_id,title,starts_on,ends_on,frequency,weekdays) values(uid,v_title,day,last_day,freq,days) returning id into series;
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
commit;
