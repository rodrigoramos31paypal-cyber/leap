-- Approved gift-only two-session Dupla option. No purchases or credits are created.
-- Reuse the studio and validity of its existing active four-session Dupla pack.
-- Fail closed if that reference is ambiguous; never select an arbitrary studio.
do $$
declare reference_pack public.packs%rowtype;
begin
 if (select count(*) from public.packs p join public.trainers t on t.id=p.trainer_id
     where p.active and t.active and p.session_type='dupla' and p.sessions=4
       and not p.gift_only and not p.is_single_session) <> 1 then
  raise exception 'É necessário um único pack Dupla de 4 sessões ativo como referência da oferta.';
 end if;
 select p.* into strict reference_pack from public.packs p
 join public.trainers t on t.id=p.trainer_id
 where p.active and t.active and p.session_type='dupla' and p.sessions=4
   and not p.gift_only and not p.is_single_session;
 if not exists(select 1 from public.packs p
               where p.trainer_id=reference_pack.trainer_id and p.gift_only
                 and p.session_type='dupla' and p.sessions=2) then
  insert into public.packs(trainer_id,name,description,session_type,sessions,
                          price_cents,validity_days,active,sort_order,is_single_session,gift_only)
  values(reference_pack.trainer_id,'PT Dupla · 2 Sessões para oferecer',
         'Duas sessões de treino em dupla para oferecer. Desconto de oferta aplicado no pedido.',
         'dupla',2,7250,reference_pack.validity_days,true,reference_pack.sort_order,false,true);
 end if;
end $$;
