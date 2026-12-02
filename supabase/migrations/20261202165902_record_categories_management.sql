-- PREPARADO LOCALMENTE. Aplicar numa migração apenas com o próximo lote autorizado.
create table public.leap_record_categories (
 id text primary key check(id ~ '^[a-zA-Z0-9-]{1,60}$'),
 title text not null check(length(title) between 2 and 80),
 description text not null check(length(description) between 5 and 1500),
 unit text not null check(unit in ('seconds','repetitions','metres','steps')),
 direction text not null check(direction in ('higher','lower')),
 monthly boolean not null default false,
 max_value integer not null check(max_value between 1 and 3000000),
 active boolean not null default true,
 sort_order integer not null default 10,
 created_at timestamptz not null default now()
);
alter table public.leap_record_categories enable row level security;
revoke all on public.leap_record_categories from public,anon,authenticated;
grant select,insert,update on public.leap_record_categories to service_role;
insert into public.leap_record_categories(id,title,description,unit,direction,monthly,max_value,sort_order) values
('plank','Prancha','Duração contínua, com técnica e tempo confirmados pelo PT.','seconds','higher',false,86400,0),
('run1','1 km','Passadeira com inclinação de 1%. Conta o menor tempo.','seconds','lower',false,86400,1),
('run5','5 km','Corrida no exterior. Conta o menor tempo.','seconds','lower',false,86400,2),
('steps','Passos no mês','Envia o resumo do mês com o total de passos visível. Conta o maior total aprovado.','steps','higher',true,3000000,3);
alter table public.leap_records drop constraint leap_records_category_check;
alter table public.leap_records drop constraint leap_records_check;
alter table public.leap_records add constraint leap_records_category_fkey foreign key(category) references public.leap_record_categories(id);
alter table public.leap_records add constraint leap_records_value_limit check(value<=3000000);
create or replace function public.leap_record_submit(p_client uuid,p_category text,p_value integer,p_period date,p_submission uuid,p_jpeg text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_today date:=(now() at time zone 'Europe/Lisbon')::date; v_category public.leap_record_categories%rowtype;
begin
 if not exists(select 1 from public.profiles where id=p_client and role='client' and approval_status='approved' and access_blocked is not true) then raise exception 'Acesso restrito.'; end if;
 select * into v_category from public.leap_record_categories where id=p_category and active for share;
 if not found or p_value is null or p_value<1 or p_value>v_category.max_value then raise exception 'Prova ou resultado inválido.'; end if;
 if p_period is null or p_period<>(case when v_category.monthly then date_trunc('month',v_today)::date else v_today end) then raise exception 'Período inválido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_client::text,0));
 select id into v_id from public.leap_records where submission_id=p_submission and client_id=p_client;
 if found then return v_id; end if;
 if (select count(*) from public.leap_records where client_id=p_client and created_at >= v_today::timestamp at time zone 'Europe/Lisbon')>=10 then raise exception 'Limite diário de envios atingido.'; end if;
 insert into public.leap_records(client_id,category,value,period,submission_id) values(p_client,p_category,p_value,p_period,p_submission) returning id into v_id;
 insert into public.leap_record_proofs(record_id,jpeg) values(v_id,p_jpeg);
 return v_id;
end $$;
revoke all on function public.leap_record_submit(uuid,text,integer,date,uuid,text) from public,anon,authenticated;
grant execute on function public.leap_record_submit(uuid,text,integer,date,uuid,text) to service_role;
create or replace function public.leap_record_notify() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(user_id,type,title,body,link)
 select staff.id,'activity_pending_admin','Recorde por validar',
 coalesce(client.full_name,'Um cliente') || ' enviou um resultado de ' || coalesce((select title from public.leap_record_categories where id=new.category),'uma prova') || ' — a aguardar aprovação.',
 '/admin/leaderboard?tab=atividades&kind=recordes&record=' || new.id::text
 from public.profiles client join public.profiles staff
 on (staff.role='owner' or (staff.role='trainer' and exists(select 1 from public.trainers t where t.id=client.trainer_id and t.profile_id=staff.id)))
 where client.id=new.client_id and staff.access_blocked is not true;
 return new;
end $$;
