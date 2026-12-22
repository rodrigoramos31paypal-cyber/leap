-- Use after reverting the nutrition UI. Block new orders and decisions first.
-- Leave order history and dependent plan policies intact, denying client access.
-- No refunds, record deletion or edits to training sessions or packs.
begin;
revoke execute on function public.start_nutrition_order(uuid,public.payment_method) from service_role;
revoke execute on function public.decide_nutrition_order(uuid,uuid,text) from service_role;
create or replace function public.has_nutrition_access() returns boolean
language sql stable security invoker set search_path='' as $$select false$$;
revoke execute on function public.current_nutrition_order() from authenticated;
revoke select (id,client_id,reference,payment_method,amount_cents,status,created_at,confirmed_at,expires_at)
  on public.nutrition_orders from authenticated;
commit;
