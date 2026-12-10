begin;
create table leap_private.workspace_items (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id),
 kind text not null check(kind in ('area','project','goal','milestone','habit')),
 title text not null check(length(btrim(title)) between 1 and 160), parent_id uuid, area_id uuid,
 data jsonb not null default '{}', archived_at timestamptz, created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(),
 unique(id,owner_id), foreign key(parent_id,owner_id) references leap_private.workspace_items(id,owner_id), foreign key(area_id,owner_id) references leap_private.workspace_items(id,owner_id)
);
create index workspace_owner_kind on leap_private.workspace_items(owner_id,kind) where archived_at is null;
create table leap_private.workspace_logs (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id), item_id uuid not null,
 on_date date not null,value numeric not null check(value>=0 and value<=1000000000), updated_at timestamptz not null default clock_timestamp(),
 unique(item_id,on_date), foreign key(item_id,owner_id) references leap_private.workspace_items(id,owner_id)
);
create table leap_private.habit_schedules (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id),habit_id uuid not null,effective_on date not null,
 frequency text not null check(frequency in ('daily','weekly','specific')),weekdays int[] not null default '{}',target numeric not null check(target>0 and target<=1000000000),unit text not null check(length(unit)<=40),
 unique(habit_id,effective_on),foreign key(habit_id,owner_id) references leap_private.workspace_items(id,owner_id),check(weekdays <@ array[0,1,2,3,4,5,6]::int[]),check(frequency<>'specific' or cardinality(weekdays)>0)
);
-- Link existing tasks, never a second task system. Existing IDs and recurrence stay untouched.
alter table leap_private.day_tasks add constraint day_tasks_id_owner_unique unique(id,owner_id);
create table leap_private.task_projects (
 task_id uuid primary key,owner_id uuid not null,project_id uuid not null,
 foreign key(task_id,owner_id) references leap_private.day_tasks(id,owner_id),foreign key(project_id,owner_id) references leap_private.workspace_items(id,owner_id)
);
create table leap_private.task_goals(task_id uuid primary key,owner_id uuid not null,goal_id uuid not null,foreign key(task_id,owner_id) references leap_private.day_tasks(id,owner_id),foreign key(goal_id,owner_id)references leap_private.workspace_items(id,owner_id));
alter table leap_private.day_task_series add constraint day_task_series_id_owner_unique unique(id,owner_id);
create table leap_private.series_goals(series_id uuid primary key,owner_id uuid not null,goal_id uuid not null,foreign key(series_id,owner_id)references leap_private.day_task_series(id,owner_id),foreign key(goal_id,owner_id)references leap_private.workspace_items(id,owner_id));
create table leap_private.series_projects (
 series_id uuid primary key,owner_id uuid not null,project_id uuid not null,
 foreign key(series_id,owner_id) references leap_private.day_task_series(id,owner_id),foreign key(project_id,owner_id)references leap_private.workspace_items(id,owner_id)
);
create table leap_private.task_plan_events (
 id bigint generated always as identity primary key,owner_id uuid not null,task_id uuid not null,recorded_at timestamptz not null default clock_timestamp(),before_state jsonb,after_state jsonb
);
revoke all on sequence leap_private.task_plan_events_id_seq from public,anon,authenticated;
create index task_events_owner_time on leap_private.task_plan_events(owner_id,recorded_at);
create table leap_private.weekly_reviews (
 owner_id uuid not null references public.profiles(id),week_on date not null,positives text not null default '',improvements text not null default '',next_steps text not null default '',snapshot jsonb not null default '{}',updated_at timestamptz not null default clock_timestamp(),primary key(owner_id,week_on),check(length(positives)<=4000 and length(improvements)<=4000 and length(next_steps)<=4000)
);
create function leap_private.task_plan_history() returns trigger language plpgsql security definer set search_path='' as $$begin
 insert into leap_private.task_plan_events(owner_id,task_id,before_state,after_state)values(new.owner_id,new.id,case when tg_op='UPDATE' then to_jsonb(old) end,to_jsonb(new));
 if tg_op='INSERT' and new.series_id is not null then
 insert into leap_private.task_projects(task_id,owner_id,project_id)select new.id,new.owner_id,project_id from leap_private.series_projects where series_id=new.series_id and owner_id=new.owner_id on conflict do nothing;
 insert into leap_private.task_goals(task_id,owner_id,goal_id)select new.id,new.owner_id,goal_id from leap_private.series_goals where series_id=new.series_id and owner_id=new.owner_id on conflict do nothing;
 end if;return new;end $$;
revoke all on function leap_private.task_plan_history() from public,anon,authenticated;
create trigger private_task_plan_history after insert or update on leap_private.day_tasks for each row execute function leap_private.task_plan_history();
-- Baseline is current state, not a reconstruction of past plans.
insert into leap_private.task_plan_events(owner_id,task_id,after_state)select owner_id,id,to_jsonb(t) from leap_private.day_tasks t;

create function leap_private.read_workspace(p_from date,p_to date) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner();tasks jsonb;begin
 if p_to<p_from or p_to-p_from>30 then raise exception 'Intervalo inválido.';end if;
 tasks:=leap_private.read_my_day(p_from,p_to);
 return jsonb_build_object('items',coalesce((select jsonb_agg(i order by i.created_at) from leap_private.workspace_items i where owner_id=uid),'[]'::jsonb),
 'logs',coalesce((select jsonb_agg(l) from leap_private.workspace_logs l where owner_id=uid and (on_date between p_from-31 and p_to or exists(select 1 from leap_private.workspace_items i where i.id=l.item_id and i.kind='goal'))),'[]'::jsonb),
 'schedules',coalesce((select jsonb_agg(s order by s.effective_on) from leap_private.habit_schedules s where owner_id=uid),'[]'::jsonb),
 'links',coalesce((select jsonb_agg(l) from leap_private.task_projects l where owner_id=uid),'[]'::jsonb),
 'goalLinks',coalesce((select jsonb_agg(g) from leap_private.task_goals g where owner_id=uid),'[]'::jsonb),
 'reviews',coalesce((select jsonb_agg(r order by week_on desc) from leap_private.weekly_reviews r where owner_id=uid and week_on between p_from-31 and p_to),'[]'::jsonb),
 'history_since',(select min(recorded_at) from leap_private.task_plan_events where owner_id=uid),'tasks',tasks);
end $$;
create function leap_private.mutate_workspace(p_action text,p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare uid uuid:=leap_private.my_day_owner();i leap_private.workspace_items;id uuid;parent uuid;area uuid;k text;d jsonb;v numeric;day date;freq text;days int[];task leap_private.day_tasks;project uuid;
begin
 -- Always acquire task lock before workspace lock; reviews and task linking share this order.
 perform pg_advisory_xact_lock(hashtextextended('my_day:'||uid::text,0));
 perform pg_advisory_xact_lock(hashtextextended('workspace:'||uid::text,0));
 id:=nullif(p->>'id','')::uuid;
 if p_action='save' then
  k:=p->>'kind';d:=coalesce(p->'data','{}'::jsonb);parent:=nullif(p->>'parent_id','')::uuid;area:=nullif(p->>'area_id','')::uuid;
  if id is not null then select * into i from leap_private.workspace_items where workspace_items.id=id and owner_id=uid for update;if not found or i.kind<>k then raise exception 'Não encontrado.' using errcode='42501';end if;
   if (p->>'version')::timestamptz is distinct from i.updated_at then raise exception 'Este item foi alterado. Atualiza a página.' using errcode='40001';end if;
  end if;
  if area is not null and not exists(select 1 from leap_private.workspace_items where workspace_items.id=area and owner_id=uid and kind='area' and archived_at is null) then raise exception 'Área inválida.';end if;
  if parent is not null and not exists(select 1 from leap_private.workspace_items where workspace_items.id=parent and owner_id=uid and kind=case when k='milestone' then 'goal' else 'project' end and archived_at is null) then raise exception 'Projeto ou objetivo inválido.';end if;
  if jsonb_typeof(d)<>'object' or length(coalesce(d->>'description',''))>4000 then raise exception 'Dados inválidos.';end if;
  if k in ('project','milestone') then perform nullif(d->>'deadline','')::date;end if;
  if k='goal' then
   if (d->>'period' is null or d->>'period' not in ('year','quarter','month')) or coalesce((d->>'target')::numeric,0)<=0 or coalesce((d->>'current')::numeric,0)<0 or (d->>'target')::numeric>1000000000 or (d->>'deadline')::date is null or length(coalesce(d->>'unit',''))>40 then raise exception 'Meta, período ou prazo inválidos.';end if;
  end if;
  if k='habit' then
   freq:=d->>'frequency';select coalesce(array_agg(value::int),'{}'::int[])into days from jsonb_array_elements_text(coalesce(d->'weekdays','[]'));
   if freq is null or freq not in ('daily','weekly','specific') or coalesce((d->>'target')::numeric,0)<=0 or not days <@ array[0,1,2,3,4,5,6]::int[] or (freq='specific' and cardinality(days)=0) then raise exception 'Frequência ou meta inválida.';end if;
   day:=coalesce((d->>'effective_on')::date,(now() at time zone 'Europe/Lisbon')::date);
   if id is not null and day<(now() at time zone 'Europe/Lisbon')::date then raise exception 'A alteração do hábito aplica-se a partir de hoje.';end if;
  end if;
  if id is null then insert into leap_private.workspace_items(owner_id,kind,title,parent_id,area_id,data)values(uid,k,btrim(p->>'title'),parent,area,d)returning workspace_items.id into id;
  else update leap_private.workspace_items set title=btrim(p->>'title'),parent_id=parent,area_id=area,data=d,updated_at=clock_timestamp() where workspace_items.id=id and owner_id=uid;end if;
  if k='habit' then
   insert into leap_private.habit_schedules(owner_id,habit_id,effective_on,frequency,weekdays,target,unit)values(uid,id,day,freq,days,(d->>'target')::numeric,coalesce(d->>'unit','vezes'))
   on conflict(habit_id,effective_on) do update set frequency=excluded.frequency,weekdays=excluded.weekdays,target=excluded.target,unit=excluded.unit;
  end if;return id;
 elsif p_action in ('archive','restore','log') then
  select * into i from leap_private.workspace_items where workspace_items.id=id and owner_id=uid for update;if not found then raise exception 'Não encontrado.' using errcode='42501';end if;
  if p_action='log' then
   if i.kind not in ('goal','habit') then raise exception 'Registo inválido.';end if;
   day:=(p->>'on_date')::date;v:=(p->>'value')::numeric;
   if day is null or day<'2000-01-01' or day>(now() at time zone 'Europe/Lisbon')::date or v is null then raise exception 'Data ou valor inválidos.';end if;
   insert into leap_private.workspace_logs(owner_id,item_id,on_date,value)values(uid,id,day,v)on conflict(item_id,on_date)do update set value=excluded.value,updated_at=clock_timestamp();
  else update leap_private.workspace_items set archived_at=case when p_action='archive' then clock_timestamp() end,updated_at=clock_timestamp() where workspace_items.id=id and owner_id=uid;end if;return id;
 elsif p_action='link_task' then
  select * into task from leap_private.day_tasks where day_tasks.id=(p->>'task_id')::uuid and owner_id=uid;
  if not found then raise exception 'Tarefa não encontrada.' using errcode='42501';end if;
  project:=nullif(p->>'project_id','')::uuid;
  if project is not null and not exists(select 1 from leap_private.workspace_items where workspace_items.id=project and owner_id=uid and kind='project' and archived_at is null) then raise exception 'Projeto inválido.';end if;
  delete from leap_private.task_projects where task_id=task.id and owner_id=uid;
  if project is not null then insert into leap_private.task_projects values(task.id,uid,project);end if;
  if p ? 'goal_id' then
   if nullif(p->>'goal_id','') is not null and not exists(select 1 from leap_private.workspace_items where workspace_items.id=(p->>'goal_id')::uuid and owner_id=uid and kind='goal' and archived_at is null) then raise exception 'Objetivo inválido.';end if;
   delete from leap_private.task_goals where task_id=task.id and owner_id=uid;
   if nullif(p->>'goal_id','') is not null then insert into leap_private.task_goals values(task.id,uid,(p->>'goal_id')::uuid);end if;
  end if;
  if task.series_id is not null and coalesce((p->>'series')::boolean,false) then
   delete from leap_private.series_goals where series_id=task.series_id and owner_id=uid;
   if nullif(p->>'goal_id','') is not null then insert into leap_private.series_goals values(task.series_id,uid,(p->>'goal_id')::uuid);end if;
   delete from leap_private.task_goals where owner_id=uid and task_id in(select day_tasks.id from leap_private.day_tasks where series_id=task.series_id and owner_id=uid and occurrence_on>=task.occurrence_on and completed_at is null);
   if nullif(p->>'goal_id','') is not null then insert into leap_private.task_goals select day_tasks.id,uid,(p->>'goal_id')::uuid from leap_private.day_tasks where series_id=task.series_id and owner_id=uid and occurrence_on>=task.occurrence_on and completed_at is null;end if;
   delete from leap_private.series_projects where series_id=task.series_id and owner_id=uid;
   if project is not null then insert into leap_private.series_projects values(task.series_id,uid,project);end if;
   delete from leap_private.task_projects where owner_id=uid and task_id in(select day_tasks.id from leap_private.day_tasks where series_id=task.series_id and owner_id=uid and occurrence_on>=task.occurrence_on and completed_at is null);
   if project is not null then insert into leap_private.task_projects select day_tasks.id,uid,project from leap_private.day_tasks where series_id=task.series_id and owner_id=uid and occurrence_on>=task.occurrence_on and completed_at is null;end if;
  end if;return task.id;
 elsif p_action='review' then
  day:=(p->>'week_on')::date;if day is null or extract(isodow from day)<>1 then raise exception 'Semana inválida.';end if;
  insert into leap_private.weekly_reviews(owner_id,week_on,positives,improvements,next_steps,snapshot)values(uid,day,coalesce(p->>'positives',''),coalesce(p->>'improvements',''),coalesce(p->>'next_steps',''),leap_private.read_my_day(day,day+6))
  on conflict(owner_id,week_on)do update set positives=excluded.positives,improvements=excluded.improvements,next_steps=excluded.next_steps,snapshot=excluded.snapshot,updated_at=clock_timestamp();return null;
 else raise exception 'Ação inválida.';end if;
end $$;
create function public.workspace_read(p_from date,p_to date) returns jsonb language sql security invoker set search_path='' as $$ select leap_private.read_workspace(p_from,p_to) $$;
create function public.workspace_mutate(p_action text,p jsonb) returns uuid language sql security invoker set search_path='' as $$ select leap_private.mutate_workspace(p_action,p) $$;
revoke all on function leap_private.read_workspace(date,date),leap_private.mutate_workspace(text,jsonb),public.workspace_read(date,date),public.workspace_mutate(text,jsonb) from public,anon;
grant execute on function leap_private.read_workspace(date,date),leap_private.mutate_workspace(text,jsonb),public.workspace_read(date,date),public.workspace_mutate(text,jsonb) to authenticated;
-- Fixed initial vocabulary, no fake goals, activity or personal results.
insert into leap_private.workspace_items(owner_id,kind,title)
select p.id,'area',name from public.profiles p cross join unnest(array['LEAP Fitness Studio','Projeto 21 Dias','Instagram e YouTube','Parcerias comerciais','E-books','AtuaApp','Finanças','Saúde e fitness','Vida pessoal'])name where p.role='owner';
insert into leap_private.calendar_categories(owner_id,name,color)
select p.id,c.name,c.color from public.profiles p cross join (values('Criação de conteúdo','#c7aa45'),('Treino pessoal','#b393ce'),('Gestão LEAP','#c9a840'),('Projetos e negócios','#729dbe'),('Reuniões','#9b8cbf'),('Vida pessoal','#ba8f89'),('Descanso','#829a85'))c(name,color) where p.role='owner';
do $$declare t text;begin
 foreach t in array array['workspace_items','workspace_logs','habit_schedules','task_projects','task_goals','series_goals','series_projects','task_plan_events','weekly_reviews']loop
 execute format('alter table leap_private.%I enable row level security',t);
 execute format('revoke all on leap_private.%I from public,anon,authenticated',t);
 execute format('create policy own_private_data on leap_private.%I for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',t);
 end loop;
end $$;
-- Transactional composition: keep original task mutations and attach their existing IDs.
create function leap_private.mutate_project_task(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner();id uuid;begin
 id:=leap_private.mutate_my_day(p_action,p_payload);
 if p_action in ('create','update') and (p_payload ? 'project_id' or p_payload ? 'goal_id') then perform leap_private.mutate_workspace('link_task',jsonb_build_object('task_id',id,'project_id',p_payload->>'project_id','goal_id',p_payload->>'goal_id','series',p_action='create'));end if;return id;end $$;
create function public.my_day_project_mutate(p_action text,p_payload jsonb)returns uuid language sql security invoker set search_path='' as $$select leap_private.mutate_project_task(p_action,p_payload)$$;
revoke all on function leap_private.mutate_project_task(text,jsonb),public.my_day_project_mutate(text,jsonb) from public,anon;
grant execute on function leap_private.mutate_project_task(text,jsonb),public.my_day_project_mutate(text,jsonb) to authenticated;

commit;
