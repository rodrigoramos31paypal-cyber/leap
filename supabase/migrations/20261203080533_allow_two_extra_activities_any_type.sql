-- Approved daily batch: any combination of two extras, in addition to PT.
-- Preserve same-day registration, rejected exclusions and concurrent insert lock.
create or replace function leap_ranking.enforce_daily_rules() returns trigger
language plpgsql set search_path='' as $$
declare v_day date := (now() at time zone 'Europe/Lisbon')::date; v_total int;
begin
 if v_day < date '2026-12-01' then return new; end if;
 if TG_OP='UPDATE' then
   if new.client_id is distinct from old.client_id or new.activity_date is distinct from old.activity_date or new.type is distinct from old.type then
     raise exception 'Não é permitido alterar o dia, cliente ou tipo de uma atividade.';
   end if;
   return new;
 end if;
 if new.activity_date <> v_day then raise exception 'Só podes registar atividades do próprio dia (hora de Portugal).'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.client_id::text || ':' || v_day::text, 0));
 select count(*) into v_total
 from public.activities where client_id=new.client_id and activity_date=v_day and status <> 'rejected';
 if v_total>=2 then raise exception 'Já atingiste o máximo de duas atividades extra por dia.'; end if;
 return new;
end; $$;
