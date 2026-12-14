-- Prepared locally for the next authorised publication. No existing results are rewritten.
-- Keep an immutable fingerprint: evidence is deleted after a decision and staff may correct values.
alter table public.leap_records add column submission_payload_hash text;

create or replace function public.leap_record_submit(p_client uuid,p_category text,p_value integer,p_period date,p_submission uuid,p_jpeg text,p_performed_on date)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 v_id uuid;
 v_today date:=(now() at time zone 'Europe/Lisbon')::date;
 v_category public.leap_record_categories%rowtype;
 v_existing public.leap_records%rowtype;
 v_hash text:=encode(sha256(convert_to(jsonb_build_array(p_category,p_value,p_period,p_performed_on,p_jpeg)::text,'UTF8')),'hex');
 v_proof text;
begin
 if not exists(select 1 from public.profiles where id=p_client and role='client' and approval_status='approved' and access_blocked is not true) then raise exception 'Acesso restrito.'; end if;
 if p_submission is null then raise exception 'Identificador de envio inválido.'; end if;
 -- Category/profile writes take this global holder lock before touching rows. Use the same order.
 perform pg_advisory_xact_lock(19461204,1);
 perform pg_advisory_xact_lock(hashtextextended(p_client::text,0));
 select * into v_existing from public.leap_records where submission_id=p_submission and client_id=p_client;
 if found then
  if v_existing.submission_payload_hash=v_hash then return v_existing.id; end if;
  -- Pending submissions created before this migration can still be checked against their evidence.
  if v_existing.submission_payload_hash is null then
   select jpeg into v_proof from public.leap_record_proofs where record_id=v_existing.id;
   if v_proof is not null and v_existing.category is not distinct from p_category
    and v_existing.value is not distinct from p_value and v_existing.period is not distinct from p_period
    and v_existing.performed_on is not distinct from p_performed_on and v_proof=p_jpeg then
    return v_existing.id;
   end if;
  end if;
  raise exception using errcode='23505',message='Este identificador de envio já foi usado com outros dados. Confere o resultado e cria um novo envio.';
 end if;
 select * into v_category from public.leap_record_categories where id=p_category and active for share;
 if not found or p_value is null or p_value<1 or p_value>v_category.max_value then raise exception 'Prova ou resultado inválido.'; end if;
 if p_performed_on is null or p_performed_on>v_today then raise exception 'Indica a data em que realizaste a prova, até hoje.'; end if;
 if v_category.monthly and date_trunc('month',p_performed_on)<>date_trunc('month',v_today) then raise exception 'Nas provas mensais, seleciona uma data do mês atual.'; end if;
 if p_period is null or p_period<>(case when v_category.monthly then date_trunc('month',p_performed_on)::date else p_performed_on end) then raise exception 'Período inválido.'; end if;
 if (select count(*) from public.leap_records where client_id=p_client and created_at >= v_today::timestamp at time zone 'Europe/Lisbon')>=10 then raise exception 'Limite diário de envios atingido.'; end if;
 insert into public.leap_records(client_id,category,value,period,submission_id,performed_on,submission_payload_hash)
 values(p_client,p_category,p_value,p_period,p_submission,p_performed_on,v_hash) returning id into v_id;
 insert into public.leap_record_proofs(record_id,jpeg) values(v_id,p_jpeg);
 return v_id;
end $$;
revoke all on function public.leap_record_submit(uuid,text,integer,date,uuid,text,date) from public,anon,authenticated;
grant execute on function public.leap_record_submit(uuid,text,integer,date,uuid,text,date) to service_role;

-- Older application versions must use the same duplicate-content checks.
create or replace function public.leap_record_submit(p_client uuid,p_category text,p_value integer,p_period date,p_submission uuid,p_jpeg text)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 return public.leap_record_submit(p_client,p_category,p_value,p_period,p_submission,p_jpeg,(now() at time zone 'Europe/Lisbon')::date);
end $$;
revoke all on function public.leap_record_submit(uuid,text,integer,date,uuid,text) from public,anon,authenticated;
grant execute on function public.leap_record_submit(uuid,text,integer,date,uuid,text) to service_role;
