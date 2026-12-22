begin;
create table public.leap_renewal_choices (
  order_id uuid primary key references public.nutrition_orders(id) on delete cascade,
  interested boolean not null,
  answered_at timestamptz not null default now()
);
alter table public.leap_renewal_choices enable row level security;
revoke all on public.leap_renewal_choices from public, anon, authenticated;
create function public.leap_renewal_choice(p_reference text default null,p_answer boolean default null)
returns text language plpgsql security definer set search_path='' as $$
declare sale public.nutrition_orders%rowtype;
begin
  select n.* into sale from public.nutrition_orders n
    where n.client_id=auth.uid() and n.status='confirmed' and n.amount_cents>0
    and n.stripe_mode is distinct from 'test' and n.expires_at>now()
    and ((n.confirmed_at at time zone 'Europe/Lisbon') + interval '6 months') <= (now() at time zone 'Europe/Lisbon')
    order by n.confirmed_at desc limit 1;
  if not found then return null; end if;
  if p_answer is not null then
    if p_reference is distinct from sale.reference then return null; end if;
    insert into public.leap_renewal_choices(order_id,interested) values(sale.id,p_answer)
      on conflict(order_id) do nothing;
    if not found then return null; end if;
    return 'saved';
  end if;
  if exists(select from public.leap_renewal_choices where order_id=sale.id) then return null; end if;
  return sale.reference;
end;
$$;
revoke all on function public.leap_renewal_choice(text,boolean) from public,anon;
grant execute on function public.leap_renewal_choice(text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
