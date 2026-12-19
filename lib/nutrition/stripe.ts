import "server-only";
import Stripe from "stripe";
import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { stripeSettings, nutritionCheckoutMode } from "./stripe-config";
import { NUTRITION_PRICE_CENTS as price } from "./price";

const product = "leap_nutrition_12m";
const checkout = "/app/o-meu-dia/compra";
const orderSchema = z.object({ id: z.string().uuid(), session: z.string().nullable() });
const uuid = z.string().uuid();

function client(key: string) {
  return new Stripe(key, { apiVersion: "2026-12-16.endive", timeout: 10000, maxNetworkRetries: 1 });
}

// One stable eight-letter suffix per random order. All parameters must be
// identical if Stripe retries after a timeout, including on a second device.
function identifier(id: string) {
  const bytes = createHash("sha256").update(id).digest().subarray(0, 8);
  return "leap_nutrition_" + Array.from(bytes, b => String.fromCharCode(97 + b % 26)).join("");
}

function validateSession(s: Stripe.Checkout.Session, id: string, mode: string) {
  if (s.mode !== "payment" || s.livemode !== (mode === "live") || s.currency !== "eur" ||
    s.amount_total !== price || s.client_reference_id !== id || s.metadata?.product !== product ||
    s.metadata?.order !== id || !s.id.startsWith("cs_" + mode + "_")) throw Error("Unexpected Checkout session");
}

export async function beginStripeOrder(buyer: string) {
  const config = stripeSettings();
  if (!config || nutritionCheckoutMode() !== "stripe") throw Error("Checkout disabled");
  const db = createAdminClient() as any;
  const { data, error } = await db.rpc("start_nutrition_stripe", { p_client: buyer, p_mode: config.mode });
  if (error) throw Error("Order unavailable");
  if (data === null) return { url: checkout }; // Already active, or pending manual payment.
  const { id, session } = orderSchema.parse(data);
  const api = client(config.key);
  const metadata = { product, order: id };
  const s = session ? await api.checkout.sessions.retrieve(session) : await api.checkout.sessions.create({
    mode: "payment",
    client_reference_id: id,
    metadata,
    payment_intent_data: { metadata },
    payment_method_configuration: config.configuration,
    // A configuração própria do LEAP+ exige Checkout direto apenas nesta sessão.
    managed_payments: { enabled: false },
    integration_identifier: identifier(id),
    adaptive_pricing: { enabled: false },
    line_items: [{ quantity: 1, price_data: {
      currency: "eur", unit_amount: price, product_data: { name: "LEAP+ · 12 meses", description: "LEAP Fitness Studio · Pagamento único, sem renovação automática." },
    } }],
    success_url: config.origin + checkout + "?retorno=aguardar",
    cancel_url: config.origin + checkout + "?retorno=voltar",
  }, { idempotencyKey: "leap-nutrition-" + id });
  validateSession(s, id, config.mode);
  if (session && session !== s.id) throw Error("Session mismatch");
  if (s.status === "open" && (!s.url || new URL(s.url).origin !== "https://checkout.stripe.com")) {
    throw Error("Invalid redirect");
  }
  if (!session) {
    const bound = await db.rpc("bind_nutrition_stripe", { p_order: id, p_client: buyer, p_mode: config.mode, p_session: s.id });
    if (bound.error || bound.data !== true) throw Error("Session unavailable");
  }
  if (s.status === "complete") return { url: checkout + "?retorno=aguardar" };
  if (s.status === "expired") {
    // Stripe confirmed expiry. Recover even if its expiry webhook was delayed.
    await applyEvent("recovery_" + id.replaceAll("-", ""), "expired", config.mode, id, s.id, null);
    return { url: checkout + "?retorno=expirado" };
  }
  if (s.status !== "open" || !s.url) throw Error("Checkout not open");
  return { url: s.url };
}

type Payment = { intent: string; fee: number | null; method: string | null; refunded: number };
async function payment(api: Stripe, intent: string, order: string, mode: string): Promise<Payment> {
  const pi = await api.paymentIntents.retrieve(intent, { expand: ["latest_charge.balance_transaction"] });
  const charge = pi.latest_charge;
  if (pi.id !== intent || pi.status !== "succeeded" || pi.currency !== "eur" || pi.amount_received !== price ||
    pi.livemode !== (mode === "live") || pi.metadata?.product !== product || pi.metadata?.order !== order ||
    !charge || typeof charge === "string" || !charge.paid || !charge.captured || charge.amount_captured !== price ||
    charge.currency !== "eur" || charge.payment_intent !== intent) throw Error("Payment not verified");
  const tx = charge.balance_transaction;
  const fee = tx && typeof tx !== "string" && tx.currency === "eur" ? tx.fee : null;
  const details = charge.payment_method_details;
  return { intent, fee, method: details?.card?.wallet?.type ?? details?.type ?? null, refunded: charge.amount_refunded };
}

async function applyEvent(event: string, action: "paid" | "failed" | "expired" | "refund" | "fees", mode: string,
  order: string, session: string | null, paid: Payment | null) {
  const { error } = await (createAdminClient() as any).rpc("apply_nutrition_stripe", {
    p_event: event, p_action: action, p_order: order, p_mode: mode, p_session: session,
    p_amount: price, p_currency: "eur", p_intent: paid?.intent ?? null,
    p_fee: paid?.fee ?? null, p_method: paid?.method ?? null, p_refunded: paid?.refunded ?? 0,
  });
  if (error) throw Error("Reconciliation required");
}

export async function handleNutritionEvent(body: string, signature: string) {
  const config = stripeSettings();
  if (!config) return 503;
  const api = client(config.key);
  let event: Stripe.Event;
  try {
    event = api.webhooks.constructEvent(body, signature, config.secret, 300);
  } catch {
    return 400;
  }
  const { mode } = config;
  if (event.livemode !== (mode === "live") || event.account || event.context) return 400;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object;
      if (session.metadata?.product !== product) return 200;
      const order = uuid.parse(session.metadata.order);
      validateSession(session, order, mode);
      if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
        const expired = event.type === "checkout.session.expired";
        if (session.payment_status !== "unpaid" || session.status !== (expired ? "expired" : "complete")) return 400;
        await applyEvent(event.id, expired ? "expired" : "failed", mode, order, session.id, null);
      } else {
        if (session.payment_status === "unpaid" && event.type === "checkout.session.completed") return 200;
        if (session.status !== "complete" || session.payment_status !== "paid" || typeof session.payment_intent !== "string") return 400;
        await applyEvent(event.id, "paid", mode, order, session.id, await payment(api, session.payment_intent, order, mode));
      }
      break;
    }
    case "charge.updated":
    case "charge.refunded": {
      const charge = event.data.object;
      if (charge.metadata?.product !== product || !charge.paid || typeof charge.payment_intent !== "string") return 200;
      const order = uuid.parse(charge.metadata.order);
      const verified = await payment(api, charge.payment_intent, order, mode);
      await applyEvent(event.id, event.type === "charge.refunded" ? "refund" : "fees", mode, order, null, verified);
      break;
    }
    default: return 200;
  }
  return 200;
}
