-- Independent privacy patch. A booking is readable by each participant under
-- RLS, but only the authorised coach's server projection needs the reason.
-- Do not apply to a different grant model. Do not copy/modify any bookings.
do $privacy$
declare
  allowed_columns text;
  app_role text;
begin
  if not (select relrowsecurity from pg_class where oid='public.bookings'::regclass)
     or exists (select from pg_attribute where attrelid='public.bookings'::regclass
                and attnum>0 and not attisdropped and attacl is not null)
     or not has_column_privilege('service_role','public.bookings','cancellation_reason','SELECT') then
    raise exception 'Unexpected booking access model. Review grants first.';
  end if;
  select string_agg(quote_ident(attname),',' order by attnum) into allowed_columns
  from pg_attribute where attrelid='public.bookings'::regclass and attnum>0
    and not attisdropped and attname<>'cancellation_reason';
  foreach app_role in array array['anon','authenticated'] loop
    if not exists (
      select from pg_class c cross join lateral aclexplode(c.relacl) a
      where c.oid='public.bookings'::regclass and a.grantee=app_role::regrole
        and a.privilege_type='SELECT' and not a.is_grantable
    ) then
      raise exception 'Unexpected booking grants for %', app_role;
    end if;
    execute format('revoke select on public.bookings from %I',app_role);
    execute format('grant select (%s) on public.bookings to %I',allowed_columns,app_role);
    if has_column_privilege(app_role,'public.bookings','cancellation_reason','SELECT') then
      raise exception 'Unexpected inherited access to cancellation reason for %', app_role;
    end if;
  end loop;
end;
$privacy$;
