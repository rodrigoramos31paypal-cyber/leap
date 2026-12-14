"use server";
import {requireStaff} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import {giftRecipientInput} from "@/lib/pack-gifts-input";
import {logAudit} from "@/lib/audit";
import {setFlash} from "@/lib/flash";
import {revalidatePath} from "next/cache";
import {after} from "next/server";
import {dispatchGiftVoucherEmails} from "@/lib/pack-gift-voucher-email";
import {logError} from "@/lib/errors";
export async function updateGiftRecipient(form:FormData){
 const staff=await requireStaff();const input=giftRecipientInput(form);const id=String(form.get("purchase_id"));if(!input){await setFlash("Confirma os contactos.","error");return;}
 const db=createAdminClient() as any;const {data:purchase}=await db.from("purchases").select("trainer_id,gift_buyer_id").eq("id",id).maybeSingle();
 if(!purchase?.gift_buyer_id||staff.role!=="owner"&&!(await getAccessibleTrainerIds()).includes(purchase.trainer_id))throw Error("Acesso restrito.");
 const {error}=await db.rpc("leap_update_pack_gift_recipient",{p_purchase:id,p_actor:staff.id,p_name:input.name,p_email:input.email,p_phone:input.phone});
 if(error){await setFlash("Não foi possível corrigir. A oferta pode já ter sido entregue.","error");return;}
 await logAudit("pack_gift_recipient_corrected",{targetTable:"purchases",targetId:id});await setFlash("Contactos guardados.");
 revalidatePath(`/admin/ofertas/${id}`);revalidatePath("/admin/pagamentos");revalidatePath(`/app/oferecer/${id}`);revalidatePath("/app/dashboard");
}


export async function requestGiftVoucher(form:FormData){
 const staff=await requireStaff();const id=String(form.get("purchase_id")??"");
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)){await setFlash("Oferta indisponível.","error");return;}
 const db=createAdminClient() as any;
 const {data:purchase,error:readError}=await db.from("purchases").select("id,trainer_id,gift_buyer_id,status").eq("id",id).maybeSingle();
 if(readError){logError("requestGiftVoucher",{stage:"purchase_lookup",code:"LOOKUP_FAILED"});await setFlash("Não foi possível consultar a oferta. Tenta novamente.","error");return;}
 if(!purchase?.gift_buyer_id||staff.role!=="owner"&&!(await getAccessibleTrainerIds()).includes(purchase.trainer_id))throw Error("Acesso restrito.");
 if(purchase.status!=="confirmed"){await setFlash("Confirma o pagamento antes de preparar o vale.","error");return;}
 let result;
 try{result=await db.rpc("leap_request_pack_gift_voucher",{p_purchase:id,p_actor:staff.id});}
 catch{logError("requestGiftVoucher",{stage:"request",code:"REQUEST_FAILED"});await setFlash("Não foi possível preparar o envio do vale. Tenta novamente.","error");return;}
 if(result.error||!["sent","pending","sending"].includes(result.data)){
  const code=typeof result.error?.code==="string"&&/^[A-Z0-9_]{1,32}$/.test(result.error.code)?result.error.code:"QUEUE_UNAVAILABLE";
  logError("requestGiftVoucher",{stage:"request",code});await setFlash("Não foi possível preparar o envio do vale. Tenta novamente.","error");return;
 }
 if(result.data==="sent"){await setFlash("Vale já enviado à compradora.");return;}
 await logAudit("pack_gift_voucher_requested",{targetTable:"purchases",targetId:id});
 after(async()=>{try{await dispatchGiftVoucherEmails(id,1);}catch{logError("requestGiftVoucher",{stage:"dispatch",code:"DISPATCH_FAILED"});}});
 await setFlash("Envio do vale preparado para a compradora.");
 revalidatePath(`/admin/ofertas/${id}`);
}
