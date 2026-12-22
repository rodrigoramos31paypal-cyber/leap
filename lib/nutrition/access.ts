import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { NUTRITION_PRICE_CENTS } from "./price";

const order = z.object({
  status: z.enum(["active", "pending"]),
  reference: z.string().regex(/^NL-[A-F0-9]{12}$/),
  // The shared enum only represents manual transfers. The database enforces
  // that a null method on a nutrition order belongs to Stripe.
  payment_method: z.enum(["manual_mbway", "manual_revolut", "manual_cash", "complimentary"]).nullable().transform(value => value ?? "stripe"),
  amount_cents: z.union([z.literal(NUTRITION_PRICE_CENTS), z.literal(0)]),
  expires_at: z.string().datetime({ offset: true }).nullable(),
}).refine(row => row.payment_method === "complimentary"
  ? row.status === "active" && row.amount_cents === 0
  : row.amount_cents === NUTRITION_PRICE_CENTS
).refine(row => (row.status === "active") === Boolean(row.expires_at));

export type NutritionAccess = {
  status: "active" | "pending" | "none" | "unavailable";
  expiresAt: string | null;
};

// React.cache only deduplicates reads within this server request. Every new
// request rechecks identity, ownership and expiration at the database.
export const getCurrentNutritionOrder = cache(async () => {
  try {
    const profile = await getCurrentProfile();
    if (!profile || profile.role !== "client" || profile.approval_status !== "approved" || profile.access_blocked) {
      return { status: "unavailable", order: null } as const;
    }
    const db = await createClient();
    const { data, error } = await (db as any).rpc("current_nutrition_order").maybeSingle();
    if (error) return { status: "unavailable", order: null } as const;
    if (data === null) return { status: "none", order: null } as const;
    const row = order.parse(data);
    return { status: row.status, order: row };
  } catch {
    // A missing migration, closed session or malformed response must never
    // grant content or prompt an existing customer to pay a second time.
    return { status: "unavailable", order: null } as const;
  }
});

export async function getNutritionAccess(): Promise<NutritionAccess> {
  const { status, order } = await getCurrentNutritionOrder();
  return { status, expiresAt: order?.expires_at ?? null };
}
