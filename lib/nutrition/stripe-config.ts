import "server-only";

// All keys are server-only. Turning off sales must not strand in-flight webhooks.
export function stripeSettings() {
  const key = process.env.NUTRITION_STRIPE_KEY?.trim() ?? "";
  const secret = process.env.NUTRITION_STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const configuration = process.env.NUTRITION_STRIPE_PAYMENT_CONFIGURATION?.trim() ?? "";
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const mode = /^rk_(test|live)_[A-Za-z0-9]+$/.exec(key)?.[1];
  if (!mode || !/^whsec_[A-Za-z0-9]+$/.test(secret)) return null;
  if (mode === "live" && origin !== "https://leapfitnesstudio.com") return null;
  // A test checkout can never unlock a customer's production account.
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  if (mode === "test" && (!local.test(origin) || !local.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""))) return null;
  return { mode, key, secret, configuration, origin };
}

export function nutritionCheckoutMode() {
  if (process.env.NUTRITION_STRIPE_ENABLED !== "true") return "manual";
  const config = stripeSettings();
  return config && /^pmc_[A-Za-z0-9]+$/.test(config.configuration) ? "stripe" : "unavailable";
}
