-- Server-only deletion: authenticated clients retain no direct table privileges.
-- The admin Server Action checks staff/MFA, trainer scope and current values.
grant delete on public.leap_records to service_role;
-- Existing proof FK uses ON DELETE CASCADE.
