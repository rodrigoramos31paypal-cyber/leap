-- Private snapshot: installation seeds silently; only future approved changes notify.
create table public.leap_record_holder_state (
 category text not null, period date not null, division text not null,
 client_id uuid not null, value integer not null,
 primary key(category,period,division,client_id)
);
alter table public.leap_record_holder_state enable row level security;
revoke all on public.leap_record_holder_state from public,anon,authenticated,service_role;

create function public.leap_refresh_record_holders(p_notify boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare d record; k text; month_start date := date_trunc('month',now() at time zone 'Europe/Lisbon')::date;
 winners uuid[]; previous uuid[]; top_value integer; person uuid; result_text text; label text; scope_period date;
begin
 perform pg_advisory_xact_lock(19461204,1);
 for d in select * from public.leap_record_categories where active loop
  scope_period := case when d.monthly then month_start else date '1970-01-01' end;
  foreach k in array (case when d.division_mode='gendered' then array['male','female'] else array['general'] end) loop
   select array_agg(s.client_id),min(s.value) into winners,top_value from (
    select distinct r.client_id,r.value from public.leap_records r
    join public.profiles p on p.id=r.client_id
    where r.category=d.id and r.status='validated'
     and p.role='client' and p.approval_status='approved' and p.access_blocked is not true and p.leaderboard_opt_out is not true
     and (not d.monthly or r.period=month_start)
     and (k='general' or r.division=k)
     and r.value=(select case when d.direction='lower' then min(q.value) else max(q.value) end
      from public.leap_records q join public.profiles qp on qp.id=q.client_id
      where q.category=d.id and q.status='validated'
       and qp.role='client' and qp.approval_status='approved' and qp.access_blocked is not true and qp.leaderboard_opt_out is not true
       and (not d.monthly or q.period=month_start) and (k='general' or q.division=k))
   ) s;
   winners := coalesce(winners,array[]::uuid[]);
   select coalesce(array_agg(client_id),array[]::uuid[]) into previous from public.leap_record_holder_state
    where category=d.id and period=scope_period and division=k;
   label := d.title || case k when 'male' then ' · Masculino' when 'female' then ' · Feminino' else '' end;
   result_text := case d.unit
    when 'seconds' then (top_value/60)::text || ' min ' || (top_value%60)::text || ' s'
    when 'kilograms' then replace(trim(to_char(top_value/1000.0,'FM999999990.999')),'.',',') || ' kg'
    when 'activities' then top_value::text || ' atividades'
    when 'steps' then top_value::text || ' passos'
    when 'metres' then top_value::text || ' m'
    else top_value::text || ' repetições' end;
   if p_notify then
    foreach person in array winners loop
     if not person=any(previous) then
      insert into public.notifications(user_id,type,title,body,link) values(person,'record_gained',
       case when cardinality(winners)>1 then 'Igualaste um recorde LEAP!' else 'O recorde é teu!' end,
       label || ': ' || result_text || case when cardinality(winners)>1 then '. Partilhas agora o melhor resultado aprovado.' else '. Tens o melhor resultado aprovado.' end,'/app/recordes');
     end if;
    end loop;
    -- Removing the last approved result is not a competitive defeat.
    if cardinality(winners)>0 then
     foreach person in array previous loop
      if not person=any(winners) then
       insert into public.notifications(user_id,type,title,body,link)
       select person,'record_lost','O recorde mudou de mãos',label || ': o melhor resultado aprovado é agora ' || result_text || '. Vê os resultados na app.','/app/recordes'
       where exists(select 1 from public.profiles p where p.id=person and p.approval_status='approved' and p.access_blocked is not true and p.leaderboard_opt_out is not true);
      end if;
     end loop;
    end if;
   end if;
   delete from public.leap_record_holder_state where category=d.id and period=scope_period and division=k;
   insert into public.leap_record_holder_state select d.id,scope_period,k,u,top_value from unnest(winners) u;
  end loop;
 end loop;
end $$;
revoke all on function public.leap_refresh_record_holders(boolean) from public,anon,authenticated,service_role;
select public.leap_refresh_record_holders(false);

-- Serialize competing writes before changes; refresh once per statement (bulk-safe).
create function public.leap_record_holder_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform pg_advisory_xact_lock(19461204,1); return null; end $$;
create function public.leap_record_holder_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform public.leap_refresh_record_holders(tg_table_name='leap_records'); return null; end $$;
revoke all on function public.leap_record_holder_lock() from public,anon,authenticated,service_role;
revoke all on function public.leap_record_holder_changed() from public,anon,authenticated,service_role;
create trigger record_holders_lock before insert or update or delete on public.leap_records for each statement execute function public.leap_record_holder_lock();
create trigger record_holders_changed after insert or update or delete on public.leap_records for each statement execute function public.leap_record_holder_changed();
-- Category configuration changes refresh silently, without fake competitive alerts.
create trigger record_categories_holders_lock before insert or update or delete on public.leap_record_categories for each statement execute function public.leap_record_holder_lock();
create trigger record_categories_holders_changed after insert or update or delete on public.leap_record_categories for each statement execute function public.leap_record_holder_changed();
-- Privacy/eligibility changes update the baseline silently: they are not defeats.
create trigger record_profiles_holders_lock before update of role,approval_status,access_blocked,leaderboard_opt_out on public.profiles for each statement execute function public.leap_record_holder_lock();
create trigger record_profiles_holders_changed after update of role,approval_status,access_blocked,leaderboard_opt_out on public.profiles for each statement execute function public.leap_record_holder_changed();
