"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { requireOwner } from "@/lib/authz";
import { setFlash } from "@/lib/flash";
import { createAdminClient } from "@/lib/supabase/server";

const request = z.object({
  order: z.string().uuid(),
  decision: z.enum(["confirm", "reject", "cancel"]),
});

export async function decideNutritionOrder(form: FormData) {
  const owner = await requireOwner();
  const parsed = request.safeParse({ order: form.get("order"), decision: form.get("decision") });
  if (!parsed.success) return;
  const { order, decision } = parsed.data;
  try {
    const { data: changed, error } = await (createAdminClient() as any).rpc("decide_nutrition_order", {
      p_order: order, p_actor: owner.id, p_decision: decision,
    });
    if (error) throw error;
    if (changed) {
      await logAudit("nutrition_order_" + decision, { targetTable: "nutrition_orders", targetId: order });
      await setFlash({ confirm: "Pagamento confirmado e acesso ativo", reject: "Pedido rejeitado", cancel: "Acesso cancelado" }[decision]);
    } else {
      await setFlash("Este pedido já tinha sido tratado.", "info");
    }
  } catch {
    await setFlash("Não foi possível atualizar o pedido. Confirma o estado da conta e do pagamento.", "error");
  }
  revalidatePath("/admin/pagamentos/nutricao");
  revalidatePath("/app/o-meu-dia");
  revalidatePath("/app/o-meu-dia/compra");
}
