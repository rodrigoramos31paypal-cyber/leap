create function public.leap_record_notify() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(user_id,type,title,body,link)
 select staff.id,'activity_pending_admin','Recorde por validar',
 coalesce(client.full_name,'Um cliente') || ' enviou uma marca de ' ||
 case new.category when 'plank' then 'prancha' when 'run1' then '1 km' when 'run5' then '5 km' else 'passos do mês' end || ' — a aguardar aprovação.',
 '/admin/leaderboard?tab=atividades&kind=recordes&record=' || new.id::text
 from public.profiles client join public.profiles staff
 on (staff.role='owner' or (staff.role='trainer' and exists(select 1 from public.trainers t where t.id=client.trainer_id and t.profile_id=staff.id)))
 where client.id=new.client_id and staff.access_blocked is not true;
 return new;
end $$;
create trigger leap_record_notify after insert on public.leap_records
 for each row execute function public.leap_record_notify();
-- Notify staff once for pending records already received before notifications existed.
insert into public.notifications(user_id,type,title,body,link)
select staff.id,'activity_pending_admin','Recorde por validar',
 coalesce(client.full_name,'Um cliente') || ' tem um recorde pendente de aprovação.',
 '/admin/leaderboard?tab=atividades&kind=recordes&record=' || r.id::text
from public.leap_records r join public.profiles client on client.id=r.client_id
join public.profiles staff on (staff.role='owner' or (staff.role='trainer' and exists(select 1 from public.trainers t where t.id=client.trainer_id and t.profile_id=staff.id)))
where r.status='pending' and staff.access_blocked is not true
and not exists(select 1 from public.notifications n where n.user_id=staff.id and n.link='/admin/leaderboard?tab=atividades&kind=recordes&record=' || r.id::text);
