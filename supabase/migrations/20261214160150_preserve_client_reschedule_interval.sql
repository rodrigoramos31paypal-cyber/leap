-- Preserve the existing booking interval when a client changes its start time.
-- Current slot defaults do not invalidate historical bookings; admin RPCs are unchanged.
CREATE OR REPLACE FUNCTION public.reschedule_booking(p_old_booking_id uuid, p_starts_at timestamp with time zone, p_duration_min integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old bookings%rowtype;
  v_client uuid;
  v_trainer uuid;
  v_settings trainer_settings%rowtype;
  v_ends_at timestamptz;
  v_status booking_status;
  v_trainer_profile uuid;
  v_client_name text;
  v_chat_id uuid;
  v_chat_staff uuid;
  v_when text := to_char(p_starts_at at time zone 'Europe/Lisbon', 'DD/MM "às" HH24:MI');
begin
  select * into v_old from bookings where id = p_old_booking_id for update;
  if not found then raise exception 'Marcação não encontrada'; end if;

  -- Autorização: dono, admin com acesso ao trainer, ou service role.
  if auth.uid() is null then
    null;
  elsif v_old.client_id = auth.uid() then
    null;
  elsif is_admin() and _trainer_is_accessible(v_old.trainer_id) then
    null;
  else
    raise exception 'access denied' using errcode = '42501';
  end if;

  -- Duration is an internal property of the locked original booking. The legacy
  -- argument stays in the RPC signature for compatibility and is intentionally ignored.
  v_ends_at := p_starts_at + (v_old.ends_at - v_old.starts_at);

  if v_old.status not in ('booked', 'confirmed') then
    raise exception 'Só sessões ativas podem ser reagendadas.';
  end if;
  if v_old.starts_at <= now() then
    raise exception 'Não é possível reagendar uma sessão que já decorreu.';
  end if;

  v_client := v_old.client_id;
  v_trainer := v_old.trainer_id;

  -- Serializa marcações por trainer (igual a create_booking).
  perform pg_advisory_xact_lock(hashtextextended(v_trainer::text, 0));

  select * into v_settings from trainer_settings where trainer_id = v_trainer;
  if not found then raise exception 'Trainer não encontrado'; end if;

  -- 0148: janela de reagendamento do CLIENTE. Bloqueia se faltam menos de
  -- `reschedule_cutoff_hours` para a sessão ATUAL. 0 = sem restrição.
  -- Staff/admin não é afetado.
  if not is_admin()
     and coalesce(v_settings.reschedule_cutoff_hours, 0) > 0
     and v_old.starts_at < now() + (v_settings.reschedule_cutoff_hours || ' hours')::interval then
    raise exception 'Já não é possível reagendar esta sessão — faltam menos de % horas. Fala com o teu treinador.',
      v_settings.reschedule_cutoff_hours;
  end if;

  -- Validar o novo slot.
  if p_starts_at <= now() then
    raise exception 'A marcação tem de ser no futuro.';
  end if;
  if exists (
    select 1 from trainer_blocked_times
    where trainer_id = v_trainer
      and tstzrange(starts_at, ends_at, '[)') && tstzrange(p_starts_at, v_ends_at, '[)')
  ) then
    raise exception 'Horário não disponível (bloqueado).';
  end if;
  -- Sobreposição com OUTRAS marcações ativas (exclui a própria).
  if exists (
    select 1 from bookings
    where trainer_id = v_trainer
      and id <> p_old_booking_id
      and status in ('booked', 'confirmed')
      and tstzrange(starts_at, ends_at, '[)') && tstzrange(p_starts_at, v_ends_at, '[)')
  ) then
    raise exception 'Já existe uma marcação neste horário.';
  end if;
  if is_reserved_slot_blocked(v_trainer, v_client, p_starts_at, v_ends_at) then
    raise exception 'Horário reservado para outro cliente.';
  end if;

  v_status := case when v_settings.auto_confirm_bookings then 'confirmed'::booking_status
                   else 'booked'::booking_status end;

  update bookings
    set starts_at = p_starts_at,
        ends_at = v_ends_at,
        status = v_status,
        confirmed_at = case when v_status = 'confirmed' then now() else null end,
        confirmed_by = case when v_status = 'confirmed' then coalesce(auth.uid(), v_client) else null end
  where id = p_old_booking_id;

  -- Notifica o cliente.
  insert into notifications (user_id, type, title, body, link)
  values (v_client, 'booking_created', 'Sessão reagendada',
          case when v_status = 'confirmed'
               then 'A tua sessão foi reagendada para ' || v_when || '.'
               else 'A tua sessão foi reagendada para ' || v_when || ' (a aguardar aceitação).' end,
          '/app/sessao/' || p_old_booking_id);

  -- DUO: notifica também o parceiro ligado (a sessão é partilhada).
  if v_old.partner_client_id is not null then
    insert into notifications (user_id, type, title, body, link)
    values (v_old.partner_client_id, 'booking_created', 'Sessão duo reagendada',
            'A tua sessão duo foi reagendada para ' || v_when || '.',
            '/app/sessao/' || p_old_booking_id);
  end if;

  -- Notifica o trainer da sessão.
  select profile_id into v_trainer_profile from trainers where id = v_trainer;
  select full_name into v_client_name from profiles where id = v_client;
  if auth.uid() = v_client and v_trainer_profile is not null
    and (v_old.starts_at is distinct from p_starts_at or v_old.ends_at is distinct from v_ends_at) then
    v_chat_id := gen_random_uuid();
    perform public.leap_send_chat_message(
      v_chat_id, v_client, v_trainer_profile, v_client,
      'Sessão reagendada para ' || v_when || '.', p_old_booking_id, p_starts_at
    );
    update public.leap_chat_messages set rescheduled_from = v_old.starts_at
      where id = v_chat_id returning staff_id into v_chat_staff;
  elsif v_trainer_profile is not null then
    insert into notifications (user_id, type, title, body, link)
    values (v_trainer_profile, 'booking_created_admin', 'Sessão reagendada',
            split_part(coalesce(v_client_name, 'Cliente'), ' ', 1) || ' reagendou para ' || v_when || '.',
            '/admin/agenda?view=week&d=' || to_char(p_starts_at at time zone 'Europe/Lisbon', 'YYYY-MM-DD') || '&booking=' || p_old_booking_id);
  end if;

  -- Também notifica todos os OWNERS (exceto se o owner for o próprio trainer,
  -- que já recebe acima). O fanout de staff (0104) não espalha
  -- 'booking_created_admin', por isso fazemo-lo aqui na origem.
  insert into notifications (user_id, type, title, body, link)
  select p.id, 'booking_created_admin', 'Sessão reagendada',
         split_part(coalesce(v_client_name, 'Cliente'), ' ', 1) || ' reagendou para ' || v_when || '.',
         '/admin/agenda?view=week&d=' || to_char(p_starts_at at time zone 'Europe/Lisbon', 'YYYY-MM-DD') || '&booking=' || p_old_booking_id
  from profiles p
  where p.role = 'owner'
    and (v_trainer_profile is null or p.id <> v_trainer_profile)
    and p.id is distinct from v_chat_staff;

  return p_old_booking_id;
end;
$function$;
