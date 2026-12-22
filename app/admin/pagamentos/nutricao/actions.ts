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
  revalidatePath("/admin/pagamentos");
  revalidatePath("/admin/dashboard");
  revalidatePath("/app/o-meu-dia");
  revalidatePath("/app/o-meu-dia/compra");
}

export async function manageLeapSale(form: FormData) {
  const owner = await requireOwner();
  const parsed = z.object({target:z.string().uuid(),action:z.enum(["cash","archive","restore","gift_pending","gift_client"])}).safeParse({
    target:form.get("target"),action:form.get("action")
  });
  if (!parsed.success) return;
  const {target,action}=parsed.data;
  if (action==="cash" && form.get("received")!=="yes") return;
  const gift=action==="gift_pending" || action==="gift_client";
  if(gift && form.get("free")!=="yes") return;
  const {data,error}=await (createAdminClient() as any).rpc("leap_owner_action",{
    p_actor:owner.id,p_target:target,p_action:action
  });
  if(error || !data) {
    await setFlash(error?"Verifica o estado da venda antes de repetir.":gift?"Oferta indisponível. Confirma o acesso e os pedidos pendentes em Pagamentos.":action==="cash"?"Já existe um pedido pendente ou acesso ativo. Consulta Pagamentos.":"Verifica o estado da venda.","error");
    return;
  }
  await logAudit("leap_sale_"+action,{targetTable:"nutrition_orders",targetId:data});
  await setFlash(gift ? "LEAP+ oferecido por 12 meses · 0 €" : {cash:"Pagamento em dinheiro registado. LEAP+ ativo por 12 meses.",archive:"Venda arquivada.",restore:"Venda restaurada."}[action]);
  if(action==="cash" || action==="gift_client") revalidatePath("/admin/clientes/"+target);
  for(const path of ["/admin/pagamentos","/admin/pagamentos/nutricao","/admin/dashboard","/app/o-meu-dia","/app/o-meu-dia/compra"]) revalidatePath(path);
}
