begin;
-- Additive migration. Existing intervals, legacy skips, bookings and notes stay unchanged.
create table leap_private.calendar_categories (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id),
 name text not null check(length(btrim(name)) between 1 and 80), color text not null check(color ~ '^#[0-9A-Fa-f]{6}$'),
 unique(owner_id,name), unique(id,owner_id)
);
create table leap_private.calendar_details (
 source_id uuid primary key, source_kind text not null check(source_kind in ('single','recurring')),
 owner_id uuid not null references public.profiles(id), group_id uuid not null,
 title text not null default '' check(length(title)<=160), notes text not null default '' check(length(notes)<=4000),
 category_id uuid, kind text not null default 'busy' check(kind in ('busy','personal')),
 updated_at timestamptz not null default clock_timestamp(),
 foreign key(category_id,owner_id) references leap_private.calendar_categories(id,owner_id)
);
create index calendar_details_owner on leap_private.calendar_details(owner_id);
alter table leap_private.calendar_categories enable row level security;
alter table leap_private.calendar_details enable row level security;
revoke all on leap_private.calendar_categories,leap_private.calendar_details from public,anon,authenticated;
create policy own_calendar_categories on leap_private.calendar_categories for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy own_calendar_details on leap_private.calendar_details for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
-- A null recurring_id keeps the exact historical trainer/day-wide skip semantics.
alter table public.trainer_recurring_block_skips add column recurring_id uuid references public.trainer_recurring_blocks(id) on delete cascade;
alter table public.trainer_recurring_block_skips drop constraint trainer_recurring_block_skips_trainer_id_skip_date_key;
create unique index legacy_block_skip_unique on public.trainer_recurring_block_skips(trainer_id,skip_date) where recurring_id is null;
create unique index occurrence_block_skip_unique on public.trainer_recurring_block_skips(recurring_id,skip_date) where recurring_id is not null;
create or replace view public.public_recurring_block_skips as select trainer_id,skip_date,recurring_id from public.trainer_recurring_block_skips;
-- These deliberately interval-only views must never permit writes that bypass base-table RLS.
revoke insert,update,delete,truncate,references,trigger on public.public_blocked_times,public.public_recurring_blocks,public.public_recurring_block_skips from public,anon,authenticated;

create function leap_private.read_calendar() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner();begin
 return jsonb_build_object('categories',coalesce((select jsonb_agg(c order by c.name) from leap_private.calendar_categories c where owner_id=uid),'[]'::jsonb),'details',coalesce((select jsonb_agg(d) from leap_private.calendar_details d where owner_id=uid),'[]'::jsonb));end $$;
create function leap_private.mutate_calendar(p_action text,p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=leap_private.my_day_owner(); cid uuid; sid uuid; tid uuid; grp uuid; cat uuid; typ text; k text; title text; notes text; f time; t time; ff time; ft time; day date; occday date; lastday date; d date; dow int; target record; src record; ids uuid[]; new_id uuid; scope text; cats record;
begin
 perform pg_advisory_xact_lock(hashtextextended('private_calendar:'||uid::text,0));
 if p_action='category' then
  cid:=nullif(p->>'id','')::uuid;
  if cid is null then insert into leap_private.calendar_categories(owner_id,name,color)values(uid,btrim(p->>'name'),p->>'color') returning id into cid;
  else update leap_private.calendar_categories set name=btrim(p->>'name'),color=p->>'color' where id=cid and owner_id=uid; if not found then raise exception 'Categoria não encontrada.';end if;end if;return cid;
 elsif p_action='archive_category' then
  cid:=(p->>'id')::uuid;update leap_private.calendar_details set category_id=null where category_id=cid and owner_id=uid;delete from leap_private.calendar_categories where id=cid and owner_id=uid;return cid;
 end if;
 if p_action not in ('save','delete') then raise exception 'Ação inválida.';end if;
 sid:=nullif(p->>'id','')::uuid;typ:=coalesce(p->>'source_kind','single');scope:=coalesce(p->>'scope','single');day:=(p->>'date')::date;occday:=coalesce(nullif(p->>'occurrence_date','')::date,day);
 if typ not in ('single','recurring') or scope not in ('single','series','weekdays') then raise exception 'Âmbito inválido.';end if;
 if sid is not null then
  if typ='single' then select trainer_id into tid from public.trainer_blocked_times where id=sid for update;
  else select trainer_id into tid from public.trainer_recurring_blocks where id=sid for update;end if;
  if tid is null then raise exception 'Bloqueio não encontrado.';end if;
  -- Owners can manage studio availability, but cannot read or overwrite another owner's private metadata.
  if exists(select 1 from leap_private.calendar_details where source_id=sid and owner_id<>uid) then raise exception 'Compromisso privado.' using errcode='42501';end if;
  select group_id into grp from leap_private.calendar_details where source_id=sid and owner_id=uid;
  if grp is not null and scope in ('series','weekdays') then select array_agg(source_id) into ids from leap_private.calendar_details where group_id=grp and owner_id=uid and source_kind=typ;else ids:=array[sid];end if;
  if scope='weekdays' and typ='recurring' then
   select array_agg(r.id)into ids from public.trainer_recurring_blocks r where r.id=any(ids) and r.day_of_week in(select value::int from jsonb_array_elements_text(coalesce(p->'weekdays','[]')));
   if coalesce(cardinality(ids),0)=0 then raise exception 'Seleciona pelo menos um dia desta série.';end if;
  end if;
 else tid:=(p->>'trainer_id')::uuid;end if;
 if not exists(select 1 from public.trainers where id=tid) then raise exception 'Trainer inválido.';end if;
 perform pg_advisory_xact_lock(hashtextextended(tid::text,0));
 if sid is not null and p ? 'version' and exists(select 1 from leap_private.calendar_details where source_id=sid and updated_at is distinct from (p->>'version')::timestamptz) then raise exception 'O compromisso foi alterado. Atualiza a página.' using errcode='40001';end if;
 if typ='recurring' and sid is not null and scope='single' then
  if occday is null or not exists(select 1 from public.trainer_recurring_blocks where id=sid and active and day_of_week=extract(dow from occday)::int) then raise exception 'Ocorrência inválida.';end if;
  insert into public.trainer_recurring_block_skips(trainer_id,skip_date,recurring_id)values(tid,occday,sid) on conflict(recurring_id,skip_date) where recurring_id is not null do nothing;
  if p_action='delete' then return sid;end if;
  sid:=null;ids:=null;typ:='single';grp:=gen_random_uuid();
 end if;
 if p_action='delete' then
  if typ='single' then delete from public.trainer_blocked_times where id=any(ids);else delete from public.trainer_recurring_blocks where id=any(ids);end if;
  delete from leap_private.calendar_details where source_id=any(ids) and owner_id=uid;return ids[1];
 end if;
 k:=coalesce(p->>'kind','busy');title:=coalesce(btrim(p->>'title'),'');notes:=coalesce(p->>'notes','');cat:=nullif(p->>'category_id','')::uuid;
 if k='personal' and title='' then raise exception 'Indica o título do compromisso.';end if;
 if cat is not null and not exists(select 1 from leap_private.calendar_categories where id=cat and owner_id=uid) then raise exception 'Categoria inválida.';end if;
 f:=(p->>'from')::time;t:=(p->>'to')::time;ff:=nullif(p->>'freeFrom','')::time;ft:=nullif(p->>'freeTo','')::time;
 if f is null or t is null or t<=f or (ff is null)<>(ft is null) or (ff is not null and (ff<f or ft>t or ft<=ff or (ff=f and ft=t))) then raise exception 'Horas inválidas.';end if;

 grp:=coalesce(grp,gen_random_uuid());
 if sid is not null then
  if typ='single' then update public.trainer_blocked_times set starts_at=(day+case when ff=f then ft else f end) at time zone 'Europe/Lisbon',ends_at=(day+case when ff=f then t else coalesce(ff,t) end) at time zone 'Europe/Lisbon' where id=any(ids);
  else update public.trainer_recurring_blocks set start_time=case when ff=f then ft else f end,end_time=case when ff=f then t else coalesce(ff,t) end where id=any(ids);end if;
  for new_id in select unnest(ids) loop
   insert into leap_private.calendar_details(source_id,source_kind,owner_id,group_id,title,notes,category_id,kind)values(new_id,typ,uid,grp,title,notes,cat,k)
   on conflict(source_id) do update set title=excluded.title,notes=excluded.notes,category_id=excluded.category_id,kind=excluded.kind,updated_at=clock_timestamp();
  end loop;
  if ff is not null and ff>f and ft<t then
   for target in select unnest(ids) id loop
    if typ='single' then insert into public.trainer_blocked_times(trainer_id,starts_at,ends_at)values(tid,(day+ft) at time zone 'Europe/Lisbon',(day+t) at time zone 'Europe/Lisbon')returning id into new_id;
    else insert into public.trainer_recurring_blocks(trainer_id,day_of_week,start_time,end_time,active)select trainer_id,day_of_week,ft,t,true from public.trainer_recurring_blocks where id=target.id returning id into new_id;end if;
    insert into leap_private.calendar_details(source_id,source_kind,owner_id,group_id,title,notes,category_id,kind)values(new_id,typ,uid,grp,title,notes,cat,k);
   end loop;
  end if;
  return sid;
 end if;
 if day is null or day<'2000-01-01' or day>'2100-12-31' then raise exception 'Data inválida.';end if;
 lastday:=coalesce(nullif(p->>'dateTo','')::date,day);if lastday<day or lastday-day>365 then raise exception 'Intervalo inválido.';end if;
 for src in select a,b from (values(f,coalesce(ff,t)),(ft,t)) s(a,b) where a is not null and b>a loop
  if typ='recurring' then
   if jsonb_array_length(coalesce(p->'weekdays','[]'))=0 then raise exception 'Escolhe os dias da semana.';end if;
   for dow in select distinct value::int from jsonb_array_elements_text(p->'weekdays') loop
    if dow not between 0 and 6 then raise exception 'Dia inválido.';end if;
    insert into public.trainer_recurring_blocks(trainer_id,day_of_week,start_time,end_time,active)values(tid,dow,src.a,src.b,true) returning id into new_id;
    insert into leap_private.calendar_details(source_id,source_kind,owner_id,group_id,title,notes,category_id,kind)values(new_id,typ,uid,grp,title,notes,cat,k);
   end loop;
  else
   for d in select generate_series(day,lastday,interval '1 day')::date loop
    insert into public.trainer_blocked_times(trainer_id,starts_at,ends_at)values(tid,(d+src.a) at time zone 'Europe/Lisbon',(d+src.b) at time zone 'Europe/Lisbon') returning id into new_id;
    insert into leap_private.calendar_details(source_id,source_kind,owner_id,group_id,title,notes,category_id,kind)values(new_id,typ,uid,grp,title,notes,cat,k);
   end loop;
  end if;
 end loop;
 if coalesce((p->>'replaceRecurring')::boolean,false) then insert into public.trainer_recurring_block_skips(trainer_id,skip_date)values(tid,day)on conflict(trainer_id,skip_date)where recurring_id is null do nothing;end if;
 return new_id;
end $$;
create function public.private_calendar_read() returns jsonb language sql security invoker set search_path='' as $$select leap_private.read_calendar()$$;
create function public.private_calendar_mutate(p_action text,p jsonb) returns uuid language sql security invoker set search_path='' as $$select leap_private.mutate_calendar(p_action,p)$$;
revoke all on function leap_private.read_calendar(),leap_private.mutate_calendar(text,jsonb),public.private_calendar_read(),public.private_calendar_mutate(text,jsonb) from public,anon;
grant execute on function leap_private.read_calendar(),leap_private.mutate_calendar(text,jsonb),public.private_calendar_read(),public.private_calendar_mutate(text,jsonb) to authenticated;
-- Keep the existing booking function byte-for-byte except the targeted skip predicate.
-- Fail closed if its expected structure changed; no silent replacement of an unknown function.
create table leap_private.calendar_function_backup(signature text primary key, definition text not null);
revoke all on leap_private.calendar_function_backup from public,anon,authenticated;
alter table leap_private.calendar_function_backup enable row level security;
do $$declare f record; patched text; matched int:=0;begin
 for f in select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) def from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='create_booking' and p.prosrc like '%trainer_recurring_block_skips%' loop
 matched:=matched+1;insert into leap_private.calendar_function_backup values(f.signature,f.def);
 patched:=replace(f.def,'s.skip_date = v_local_start::date','s.skip_date = v_local_start::date and (s.recurring_id is null or s.recurring_id = rb.id)');
 if patched=f.def then raise exception 'create_booking alterado: rever migração antes de publicar.';end if;execute patched;
 end loop;
 if matched<>1 then raise exception 'Rever a função de marcação antes de publicar.';end if;
end $$;
commit;
