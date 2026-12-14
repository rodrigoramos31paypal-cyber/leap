-- Local candidate only. No backfill, task movement, completion or calendar writes.
-- Reuses details JSON, existing task IDs, owner identity and task-version checks.
begin;
create or replace function leap_private.validate_task_details(p_details jsonb,p_owner uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare k text; item jsonb; ids text[]; max_length integer; v_mode text; v_times jsonb; v_start text; v_end text; v_duration integer;
begin
 if p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>65536 then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
 if exists(select 1 from jsonb_object_keys(p_details) key where key not in ('planned_start','planned_end','duration_min','execution_mode','scheduled_times','deadline_time','emoji','category','category_id','objective','instructions','location','assistant_notes','checklist','resources','depends_on','provenance')) then raise exception 'Confirma os detalhes da tarefa.' using errcode='23514';end if;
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
 if p_details ? 'depends_on' then
  if jsonb_typeof(p_details->'depends_on') is distinct from 'array' then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
  if jsonb_array_length(p_details->'depends_on')>20 then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
  ids:=array[]::text[];
  for item in select value from jsonb_array_elements(p_details->'depends_on') loop
   if jsonb_typeof(item) is distinct from 'string' or (item#>>'{}')!~*'^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
   if lower(item#>>'{}')=any(ids) then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
   ids:=array_append(ids,lower(item#>>'{}'));
   if not exists(select 1 from leap_private.day_tasks t where t.id=(item#>>'{}')::uuid and t.owner_id=p_owner) then raise exception 'Tarefa relacionada indisponível.' using errcode='23514';end if;
  end loop;
 end if;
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


-- The existing task mutation already acquires this owner lock. Repeat it here so
-- internal writes cannot introduce a race between two opposite links.
create function leap_private.check_task_dependency_links() returns trigger
language plpgsql security invoker set search_path='' as $$
declare item jsonb;ref uuid;previous jsonb:=case when tg_op='UPDATE' then coalesce(old.details->'depends_on','[]'::jsonb) else '[]'::jsonb end;
begin
 perform pg_advisory_xact_lock(hashtextextended('my_day:'||new.owner_id::text,0));
 if not new.details ? 'depends_on' then return new;end if;
 if jsonb_typeof(new.details->'depends_on') is distinct from 'array' then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
 if jsonb_array_length(new.details->'depends_on')>20 then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
 for item in select value from jsonb_array_elements(new.details->'depends_on') loop
  if jsonb_typeof(item) is distinct from 'string' or (item#>>'{}')!~*'^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then raise exception 'Confirma as tarefas relacionadas.' using errcode='23514';end if;
  ref:=(item#>>'{}')::uuid;
  if ref=new.id then raise exception 'Uma tarefa não pode depender de si própria.' using errcode='23514';end if;
  if not exists(select 1 from leap_private.day_tasks t where t.id=ref and t.owner_id=new.owner_id
   and (t.cancelled_at is null or previous @> jsonb_build_array(ref::text))) then raise exception 'Tarefa relacionada indisponível.' using errcode='23514';end if;
 end loop;
 if exists(
  with recursive linked(id) as (
   select (value#>>'{}')::uuid from jsonb_array_elements(new.details->'depends_on')
   union
   select (edge.value#>>'{}')::uuid from linked l join leap_private.day_tasks t on t.id=l.id and t.owner_id=new.owner_id
    cross join lateral jsonb_array_elements(coalesce(t.details->'depends_on','[]'::jsonb)) edge
  ) select 1 from linked where id=new.id
 ) then raise exception 'Esta relação criaria um ciclo.' using errcode='23514';end if;
 return new;
end $$;
revoke all on function leap_private.check_task_dependency_links() from public,anon,authenticated;
create trigger private_task_dependency_links before insert or update of details,owner_id on leap_private.day_tasks
 for each row execute function leap_private.check_task_dependency_links();

-- Keep the same checked owner RPC and grants. Only bounded private task summaries
-- are returned as editing/suggestion context; no bookings, profile or client data.
create or replace function leap_private.read_task_details(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner();task leap_private.day_tasks;
begin
 select * into task from leap_private.day_tasks t where t.id=p_id and t.owner_id=uid and t.cancelled_at is null;
 if not found then return null;end if;
 return jsonb_build_object('task',to_jsonb(task),
  'categories',coalesce((select jsonb_agg(c order by c.name) from leap_private.calendar_categories c where c.owner_id=uid),'[]'::jsonb),
  'areas',coalesce((select jsonb_agg(i order by i.title) from leap_private.workspace_items i where i.owner_id=uid and i.kind='area' and i.archived_at is null),'[]'::jsonb),
  'projects',coalesce((select jsonb_agg(i order by i.title) from leap_private.workspace_items i where i.owner_id=uid and i.kind='project' and i.archived_at is null),'[]'::jsonb),
  'goals',coalesce((select jsonb_agg(i order by i.title) from leap_private.workspace_items i where i.owner_id=uid and i.kind='goal' and i.archived_at is null),'[]'::jsonb),
  'project_id',(select l.project_id from leap_private.task_projects l where l.task_id=task.id and l.owner_id=uid),
  'goal_id',(select l.goal_id from leap_private.task_goals l where l.task_id=task.id and l.owner_id=uid),
  'related_tasks',coalesce((select jsonb_agg(x.item order by x.rank,x.distance,x.title) from (
   select jsonb_build_object('id',t.id,'title',t.title,'planned_on',t.planned_on,'completed_at',t.completed_at,'cancelled_at',t.cancelled_at,
    'details',jsonb_build_object('planned_start',t.details->'planned_start','duration_min',t.details->'duration_min','depends_on',coalesce(t.details->'depends_on','[]'::jsonb))) item,
    case when coalesce(task.details->'depends_on','[]'::jsonb) @> jsonb_build_array(t.id::text) or coalesce(t.details->'depends_on','[]'::jsonb) @> jsonb_build_array(task.id::text) then 0 when t.completed_at is null then 1 else 2 end rank,
    abs(t.planned_on-task.planned_on) distance,t.title
   from leap_private.day_tasks t where t.owner_id=uid and t.id<>task.id and
    (t.cancelled_at is null or coalesce(task.details->'depends_on','[]'::jsonb) @> jsonb_build_array(t.id::text))
   order by rank,distance,t.title limit 1000
  )x),'[]'::jsonb));
end $$;
commit;
