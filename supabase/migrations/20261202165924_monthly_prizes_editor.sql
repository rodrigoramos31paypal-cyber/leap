create table public.leap_monthly_prizes (
 month_start date primary key check(extract(day from month_start)=1),
 enabled boolean not null default true,
 title1 text not null check(length(title1) between 1 and 100),extra1 text not null default '' check(length(extra1)<=250),
 title2 text not null check(length(title2) between 1 and 100),extra2 text not null default '' check(length(extra2)<=250),
 title3 text not null check(length(title3) between 1 and 100),extra3 text not null default '' check(length(extra3)<=250),
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.leap_monthly_prizes enable row level security;
revoke all on public.leap_monthly_prizes from public,anon,authenticated;
grant select,insert,update on public.leap_monthly_prizes to service_role;
insert into public.leap_monthly_prizes(month_start,title1,extra1,title2,extra2,title3,extra3) values
('2026-12-01','2 sessões','+ 40 € em produtos Sport Zone à escolha','1 sessão','+ 25 € em produtos Sport Zone à escolha','1 sessão','+ Shaker Prozis');
create function public.save_monthly_prizes(p_actor uuid,p_month date,p_enabled boolean,p_expected timestamptz,p_title1 text,p_extra1 text,p_title2 text,p_extra2 text,p_title3 text,p_extra3 text)
returns text language plpgsql security invoker set search_path='' as $$
declare v_updated timestamptz;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='owner' and access_blocked is not true) then return 'denied'; end if;
 if p_month is null or extract(day from p_month)<>1 then return 'invalid'; end if;
 perform pg_advisory_xact_lock(hashtextextended('leap-prizes:'||p_month::text,0));
 select updated_at into v_updated from public.leap_monthly_prizes where month_start=p_month;
 if v_updated is distinct from p_expected then return 'stale'; end if;
 insert into public.leap_monthly_prizes(month_start,enabled,title1,extra1,title2,extra2,title3,extra3,updated_by,updated_at)
 values(p_month,p_enabled,p_title1,p_extra1,p_title2,p_extra2,p_title3,p_extra3,p_actor,clock_timestamp())
 on conflict(month_start) do update set enabled=excluded.enabled,title1=excluded.title1,extra1=excluded.extra1,title2=excluded.title2,extra2=excluded.extra2,title3=excluded.title3,extra3=excluded.extra3,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
 return 'ok';
end $$;
revoke all on function public.save_monthly_prizes(uuid,date,boolean,timestamptz,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.save_monthly_prizes(uuid,date,boolean,timestamptz,text,text,text,text,text,text) to service_role;
