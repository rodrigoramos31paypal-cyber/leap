-- Gift catalogue extensions do not change balances or existing pack prices.
alter table public.packs add column gift_only boolean not null default false;
alter table public.packs add constraint gift_pack_not_single_session check(not gift_only or is_single_session is not true);
comment on column public.packs.gift_only is 'Only purchasable through Oferece saúde; not a standard/direct pack.';

-- Defence in depth: hiding a gift-only option in the regular shop is not enough.
-- Existing gift creation supplies gift_buyer_id and its existing snapshot.
create function public.leap_require_gift_pack_flow() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.pack_id is not null and exists(select 1 from public.packs where id=new.pack_id and gift_only)
    and (new.gift_buyer_id is null or coalesce((new.pack_snapshot->>'gift')::boolean,false) is not true) then
  raise exception 'Este pack está disponível apenas em Oferece saúde.';
 end if;
 return new;
end $$;
revoke all on function public.leap_require_gift_pack_flow() from public,anon,authenticated;
create trigger leap_require_gift_pack_flow before insert or update of pack_id,gift_buyer_id,pack_snapshot on public.purchases
for each row execute function public.leap_require_gift_pack_flow();
