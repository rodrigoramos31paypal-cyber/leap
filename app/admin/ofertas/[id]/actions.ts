"use server";
import {requireStaff} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import {giftRecipientInput} from "@/lib/pack-gifts-input";
import {logAudit} from "@/lib/audit";
import {setFlash} from "@/lib/flash";
import {revalidatePath} from "next/cache";
export async function updateGiftRecipient(form:FormData){
 const staff=await requireStaff();const input=giftRecipientInput(form);const id=String(form.get("purchase_id"));if(!input){await setFlash("Confirma os contactos.","error");return;}
 const db=createAdminClient() as any;const {data:purchase}=await db.from("purchases").select("trainer_id,gift_buyer_id").eq("id",id).maybeSingle();
 if(!purchase?.gift_buyer_id||staff.role!=="owner"&&!(await getAccessibleTrainerIds()).includes(purchase.trainer_id))throw Error("Acesso restrito.");
 const {error}=await db.rpc("leap_update_pack_gift_recipient",{p_purchase:id,p_actor:staff.id,p_name:input.name,p_email:input.email,p_phone:input.phone});
 if(error){await setFlash("Não foi possível corrigir. A oferta pode já ter sido entregue.","error");return;}
 await logAudit("pack_gift_recipient_corrected",{targetTable:"purchases",targetId:id});await setFlash("Contactos guardados.");
 revalidatePath(`/admin/ofertas/${id}`);revalidatePath("/admin/pagamentos");revalidatePath(`/app/oferecer/${id}`);revalidatePath("/app/dashboard");
}
