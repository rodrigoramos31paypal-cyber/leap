-- Prepared locally for the next authorised batch. Never replay historical decisions.
-- Corrections still recalculate holders, but only a new approval is a competitive event.
create or replace function public.leap_record_holder_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform public.leap_refresh_record_holders(false); return null; end $$;

create function public.leap_record_decisions_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 previous_state jsonb; d record; lost record;
 scope_period date; scope_division text; previous_top integer; previous_best integer; current_best integer;
 holder_count integer; competitive_gain boolean; personal_best boolean; result_text text; label text;
begin
 -- The existing BEFORE-statement lock serializes records, categories and eligibility changes.
 select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) into previous_state
 from public.leap_record_holder_state s;
 perform public.leap_refresh_record_holders(false);

 for d in
  select n.*,c.title,c.unit,c.direction,c.monthly,c.division_mode
  from record_rows_after n join record_rows_before o on o.id=n.id
  join public.leap_record_categories c on c.id=n.category
  join public.profiles p on p.id=n.client_id
  where o.status='pending' and n.status in ('validated','rejected')
   and p.role='client' and p.approval_status='approved' and p.access_blocked is not true
 loop
  scope_period:=case when d.monthly then d.period else date '1970-01-01' end;
  scope_division:=case when d.division_mode='gendered' then d.division else 'general' end;
  label:=d.title || case scope_division when 'male' then ' · Masculino' when 'female' then ' · Feminino' else '' end;
  result_text:=case d.unit
   when 'seconds' then (d.value/60)::text || ' min ' || lpad((d.value%60)::text,2,'0') || ' s'
   when 'kilograms' then replace(trim(to_char(d.value/1000.0,'FM999999990.999')),'.',',') || ' kg'
   when 'activities' then d.value::text || ' atividades'
   when 'steps' then d.value::text || ' passos'
   when 'metres' then d.value::text || ' m'
   else d.value::text || ' repetições' end;

  if d.status='rejected' then
   insert into public.notifications(user_id,type,title,body,link)
   values(d.client_id,'record_rejected','Resultado não aprovado',
    label || ': ' || result_text || '. O resultado enviado não foi aprovado. Fala com o teu PT se precisares de esclarecer a decisão.',
    '/app/recordes');
   continue;
  end if;

  select min(s.value) into previous_top from jsonb_to_recordset(previous_state)
   as s(category text,period date,division text,client_id uuid,value integer)
   where s.category=d.category and s.period=scope_period and s.division=scope_division;
  select count(*) into holder_count from public.leap_record_holder_state s
   where s.category=d.category and s.period=scope_period and s.division=scope_division;
  competitive_gain:=exists(select 1 from public.leap_record_holder_state s
    where s.category=d.category and s.period=scope_period and s.division=scope_division
     and s.client_id=d.client_id and s.value=d.value)
   and not exists(select 1 from jsonb_to_recordset(previous_state)
    as s(category text,period date,division text,client_id uuid,value integer)
    where s.category=d.category and s.period=scope_period and s.division=scope_division and s.client_id=d.client_id)
   and (previous_top is null or case when d.direction='lower' then d.value<=previous_top else d.value>=previous_top end);
  if competitive_gain then
   insert into public.notifications(user_id,type,title,body,link)
   values(d.client_id,'record_gained',
    case when holder_count>1 then 'Igualaste um recorde LEAP!' else 'O recorde é teu!' end,
    label || ': ' || result_text || case when holder_count>1 then '. Partilhas agora o melhor resultado aprovado.' else '. Tens o melhor resultado aprovado.' end,
    '/app/recordes');
   continue;
  end if;

  -- Compare with the accepted marks before this statement, including private results.
  -- First submissions and equal marks receive ordinary approval, never an invented improvement.
  select case when d.direction='lower' then min(r.value) else max(r.value) end into previous_best from (
   select r.value from public.leap_records r
   where r.client_id=d.client_id and r.category=d.category and r.status='validated'
    and (not d.monthly or r.period=d.period)
    and (d.division_mode<>'gendered' or r.division=d.division)
    and not exists(select 1 from record_rows_after n where n.id=r.id)
   union all
   select o.value from record_rows_before o
   where o.client_id=d.client_id and o.category=d.category and o.status='validated'
    and (not d.monthly or o.period=d.period)
    and (d.division_mode<>'gendered' or o.division=d.division)
  ) r;
  select case when d.direction='lower' then min(r.value) else max(r.value) end into current_best
   from public.leap_records r where r.client_id=d.client_id and r.category=d.category and r.status='validated'
    and (not d.monthly or r.period=d.period)
    and (d.division_mode<>'gendered' or r.division=d.division);
  personal_best:=previous_best is not null and d.value=current_best
   and case when d.direction='lower' then d.value<previous_best else d.value>previous_best end;
  insert into public.notifications(user_id,type,title,body,link)
  values(d.client_id,case when personal_best then 'record_personal_best' else 'record_approved' end,
   case when personal_best then 'Novo melhor pessoal!' else 'Resultado aprovado' end,
   label || ': ' || result_text || case when personal_best then '. Melhoraste a tua marca aprovada.' else '. O teu resultado foi aprovado pelo PT.' end,
   '/app/recordes');
 end loop;

 -- Only a genuinely better new approval can tell a previous holder they were overtaken.
 -- Deletions, corrections, reclassification and privacy changes never produce this message.
 for lost in
  select prior_holder.*,c.title,c.unit,c.direction,top.value as top_value
  from jsonb_to_recordset(previous_state) as prior_holder(category text,period date,division text,client_id uuid,value integer)
  join public.leap_record_categories c on c.id=prior_holder.category
  join public.profiles p on p.id=prior_holder.client_id
  join lateral(select min(s.value) as value from public.leap_record_holder_state s
   where s.category=prior_holder.category and s.period=prior_holder.period and s.division=prior_holder.division) top on top.value is not null
  where p.role='client' and p.approval_status='approved' and p.access_blocked is not true and p.leaderboard_opt_out is not true
   and not exists(select 1 from public.leap_record_holder_state s
    where s.category=prior_holder.category and s.period=prior_holder.period and s.division=prior_holder.division and s.client_id=prior_holder.client_id)
   and case when c.direction='lower' then top.value<prior_holder.value else top.value>prior_holder.value end
   and exists(select 1 from record_rows_after n join record_rows_before o on o.id=n.id
    join public.leap_record_holder_state s on s.category=n.category and s.client_id=n.client_id and s.value=n.value
    where o.status='pending' and n.status='validated'
     and s.category=prior_holder.category and s.period=prior_holder.period and s.division=prior_holder.division
     and (not c.monthly or n.period=prior_holder.period)
     and (c.division_mode<>'gendered' or n.division=prior_holder.division))
 loop
  label:=lost.title || case lost.division when 'male' then ' · Masculino' when 'female' then ' · Feminino' else '' end;
  result_text:=case lost.unit
   when 'seconds' then (lost.top_value/60)::text || ' min ' || lpad((lost.top_value%60)::text,2,'0') || ' s'
   when 'kilograms' then replace(trim(to_char(lost.top_value/1000.0,'FM999999990.999')),'.',',') || ' kg'
   when 'activities' then lost.top_value::text || ' atividades'
   when 'steps' then lost.top_value::text || ' passos'
   when 'metres' then lost.top_value::text || ' m'
   else lost.top_value::text || ' repetições' end;
  insert into public.notifications(user_id,type,title,body,link)
  values(lost.client_id,'record_lost','O recorde mudou de mãos',
   label || ': o melhor resultado aprovado é agora ' || result_text || '. Vê os resultados na app.','/app/recordes');
 end loop;
 return null;
end $$;
revoke all on function public.leap_record_decisions_changed() from public,anon,authenticated,service_role;

drop trigger record_holders_changed on public.leap_records;
create trigger record_holders_changed after insert or delete on public.leap_records
 for each statement execute function public.leap_record_holder_changed();
create trigger record_decisions_changed after update on public.leap_records
 referencing old table as record_rows_before new table as record_rows_after
 for each statement execute function public.leap_record_decisions_changed();
