"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAudit } from "@/lib/audit";
import { createAdminClient, getAuthUser, getCurrentProfile } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { nutritionCheckoutMode } from "@/lib/nutrition/stripe-config";
import { beginStripeOrder } from "@/lib/nutrition/stripe";

const checkout = "/app/o-meu-dia/compra";

export async function startNutritionPurchase(form: FormData) {
  if (nutritionCheckoutMode() !== "manual") redirect(checkout);
  const method = form.get("method");
  if (method !== "manual_mbway" && method !== "manual_revolut") redirect(checkout + "?erro=metodo");
  const [user, profile] = await Promise.all([getAuthUser(), getCurrentProfile()]);
  if (!user || !profile || user.id !== profile.id) redirect("/login");
  if (profile.role !== "client" || profile.approval_status !== "approved" || profile.access_blocked) {
    redirect(checkout + "?erro=conta");
  }
  const limit = await rateLimit("generic", "nutrition-purchase:" + user.id);
  if (!limit.success) redirect(checkout + "?erro=limite");

  // Neither the identity nor the price, validity or status comes from the form.
  let success = false;
  try {
    const { data: id, error } = await (createAdminClient() as any).rpc("start_nutrition_order", {
      p_client: user.id,
      p_method: method,
    });
    if (!error && id) {
      await logAudit("nutrition_checkout", { targetTable: "nutrition_orders", targetId: id });
      success = true;
    }
  } catch {
    // A retry retrieves the same pending order even after a lost response.
  }
  revalidatePath("/app/o-meu-dia");
  revalidatePath(checkout);
  revalidatePath("/admin/pagamentos/nutricao");
  revalidatePath("/admin/pagamentos");
  revalidatePath("/admin/dashboard");
  redirect(success ? checkout : checkout + "?erro=pedido");
}

export async function startNutritionStripe(): Promise<{ url: string } | { error: string }> {
  if (nutritionCheckoutMode() !== "stripe") return { error: "Pagamento indisponível. Volta a abrir a página." };
  const [user, profile] = await Promise.all([getAuthUser(), getCurrentProfile()]);
  if (!user || !profile || user.id !== profile.id) redirect("/login");
  if (profile.role !== "client" || profile.approval_status !== "approved" || profile.access_blocked) {
    return { error: "A tua conta ainda não pode fazer compras." };
  }
  const limit = await rateLimit("generic", "nutrition-purchase:" + user.id);
  if (!limit.success) return { error: "Espera um momento antes de voltares a tentar." };
  try {
    return await beginStripeOrder(user.id);
  } catch {
    return { error: "Não foi possível abrir o pagamento. Se já pagaste, consulta o estado antes de tentar novamente." };
  }
}
