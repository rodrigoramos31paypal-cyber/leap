create table public.leap_records (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.profiles(id) on delete cascade,
 category text not null check(category in ('plank','run1','run5','steps')),
 value integer not null check(value>0),
 period date not null,
 submission_id uuid not null unique,
 status text not null default 'pending' check(status in ('pending','validated','rejected')),
 created_at timestamptz not null default now(),
 decided_by uuid references public.profiles(id) on delete set null,
 decided_at timestamptz,
 check((category='steps' and value<=3000000 and extract(day from period)=1) or (category<>'steps' and value<=86400))
);
create table public.leap_record_proofs (
 record_id uuid primary key references public.leap_records(id) on delete cascade,
 jpeg text not null check(length(jpeg)<=700000)
);
alter table public.leap_records enable row level security;
alter table public.leap_record_proofs enable row level security;
revoke all on public.leap_records,public.leap_record_proofs from public,anon,authenticated;
grant select,insert,update on public.leap_records to service_role;
grant select,insert,delete on public.leap_record_proofs to service_role;
create index leap_records_results on public.leap_records(category,status,period,client_id);
create function public.leap_record_submit(p_client uuid,p_category text,p_value integer,p_period date,p_submission uuid,p_jpeg text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_today date:=(now() at time zone 'Europe/Lisbon')::date;
begin
 if not exists(select 1 from public.profiles where id=p_client and role='client' and approval_status='approved' and access_blocked is not true) then raise exception 'Acesso restrito.'; end if;
 if p_period<>(case when p_category='steps' then date_trunc('month',v_today)::date else v_today end) then raise exception 'Período inválido.'; end if;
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
create function public.leap_record_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status<>'pending' then delete from public.leap_record_proofs where record_id=new.id; end if;
 return new;
end $$;
create trigger leap_record_cleanup after update of status on public.leap_records for each row execute function public.leap_record_cleanup();
