alter table public.profiles add column record_division text check(record_division in ('male','female'));
alter table public.leap_record_categories add column division_mode text not null default 'general' check(division_mode in ('general','gendered'));
alter table public.leap_records add column division text check(division in ('male','female'));
-- Existing results are deliberately NOT classified automatically.
create function public.guard_profile_record_division() returns trigger language plpgsql set search_path='' as $$
begin
 if (TG_OP='INSERT' and new.record_division is not null) or (TG_OP='UPDATE' and new.record_division is distinct from old.record_division) then
  if current_user not in ('postgres','service_role','supabase_admin') then raise exception 'Usa a opção de categoria nos recordes.'; end if;
 end if;
 return new;
end $$;
create trigger guard_profile_record_division before insert or update on public.profiles for each row execute function public.guard_profile_record_division();
create function public.set_my_record_division(p_division text) returns text language plpgsql security definer set search_path='' as $$
begin
 if p_division is null or p_division not in ('male','female') then return 'invalid'; end if;
 if not exists(select 1 from public.profiles where id=auth.uid() and role='client' and approval_status='approved' and access_blocked is not true) then return 'denied'; end if;
 update public.profiles set record_division=p_division where id=auth.uid() and record_division is null;
 if not found then
  if exists(select 1 from public.profiles where id=auth.uid() and record_division=p_division) then return 'ok'; end if;
  return 'already_set';
 end if;
 return 'ok';
end $$;
revoke all on function public.set_my_record_division(text) from public,anon;
grant execute on function public.set_my_record_division(text) to authenticated;
create function public.snapshot_record_division() returns trigger language plpgsql set search_path='' as $$
declare mode text;
begin
 select division_mode into mode from public.leap_record_categories where id=new.category;
 if mode='gendered' then
  select record_division into new.division from public.profiles where id=new.client_id;
  if new.division is null then raise exception 'Escolhe a tua categoria nos recordes antes de enviar.'; end if;
 else new.division:=null;
 end if;
 return new;
end $$;
create trigger snapshot_record_division before insert on public.leap_records for each row execute function public.snapshot_record_division();
create function public.require_record_division() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='validated' and old.status='pending' and new.division is null and exists(select 1 from public.leap_record_categories where id=new.category and division_mode='gendered') then raise exception 'Confirma a categoria deste resultado antes de aprovar.'; end if;
 return new;
end $$;
create trigger require_record_division before update of status on public.leap_records for each row execute function public.require_record_division();
create index leap_records_division_results on public.leap_records(category,division,status,period);
