create table public.leap_announcement_drafts (
 id uuid primary key,
 title text not null default '' check (length(title)<=100),
 body text not null default '' check (length(body)<=3000),
 days integer not null default 7 check (days in (1,7,30)),
 jpeg text check (length(jpeg)<=700000),
 created_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now()
);
alter table public.leap_announcement_drafts enable row level security;
revoke all on public.leap_announcement_drafts from public,anon,authenticated;
grant all on public.leap_announcement_drafts to service_role;
create function public.leap_save_announcement_draft(p_id uuid,p_actor uuid,p_title text,p_body text,p_days integer,p_jpeg text default null)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='owner' and coalesce(access_blocked,false)=false) then raise exception 'Owner only'; end if;
 perform pg_advisory_xact_lock(hashtextextended('announcement:'||p_id::text,0));
 if exists(select 1 from public.leap_announcements where id=p_id) then raise exception 'Already published'; end if;
 insert into public.leap_announcement_drafts(id,title,body,days,jpeg,created_by) values(p_id,p_title,p_body,p_days,p_jpeg,p_actor)
 on conflict(id) do update set title=excluded.title,body=excluded.body,days=excluded.days,jpeg=coalesce(excluded.jpeg,public.leap_announcement_drafts.jpeg),updated_at=now();
 return p_id;
end;$$;
revoke all on function public.leap_save_announcement_draft(uuid,uuid,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.leap_save_announcement_draft(uuid,uuid,text,text,integer,text) to service_role;
create function public.leap_remove_published_draft() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('announcement:'||new.id::text,0));
 delete from public.leap_announcement_drafts where id=new.id;
 return new;
end;$$;
revoke all on function public.leap_remove_published_draft() from public,anon,authenticated;
create trigger leap_remove_published_draft before insert on public.leap_announcements for each row execute function public.leap_remove_published_draft();
