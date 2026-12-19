-- Disable new Stripe purchases only. First set NUTRITION_STRIPE_ENABLED=false.
-- Keep the new reader, bound sessions, signed webhook, financial history and
-- previously granted plans intact. No deletion, automatic refund or pack write.
revoke execute on function public.start_nutrition_stripe(uuid,text) from service_role;
