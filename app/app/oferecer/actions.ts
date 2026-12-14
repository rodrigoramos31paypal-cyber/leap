"use server";
import {createAdminClient,getAuthUser,getCurrentProfile} from "@/lib/supabase/server";
import {rateLimit} from "@/lib/rate-limit";
import {giftRecipientInput,giftRecipientIsBuyer,selfGiftMessage} from "@/lib/pack-gifts-input";
import {logAudit} from "@/lib/audit";
import {logError} from "@/lib/errors";
import {revalidatePath} from "next/cache";
export async function createPackGift(form:FormData){
 const profile=await getCurrentProfile();
 if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return {error:"Acesso restrito."};
 const recipient=giftRecipientInput(form);const method=String(form.get("method"));const pack=String(form.get("pack"));const request=String(form.get("request"));
 if(!recipient||!["manual_mbway","manual_revolut"].includes(method)||![pack,request].every(id=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)))return {error:"Confirma o pack e os dados de quem recebe a oferta."};
 const db=createAdminClient() as any;
 let buyer;let account;
 try{
  [buyer,account]=await Promise.all([getAuthUser(),db.from("profiles").select("banned").eq("id",profile.id).maybeSingle()]);
 }catch{
  logError("createPackGift",{stage:"buyer_lookup",code:"LOOKUP_FAILED"});
  return {error:"Não foi possível confirmar a tua conta. Tenta novamente."};
 }
 if(!buyer||buyer.id!==profile.id||!buyer.email)return {error:"A tua sessão terminou. Entra novamente para preparar a oferta."};
 if(account.error||!account.data){
  logError("createPackGift",{stage:"buyer_lookup",code:"PROFILE_UNAVAILABLE"});
  return {error:"Não foi possível confirmar a tua conta. Tenta novamente."};
 }
 if(account.data.banned)return {error:"As compras estão bloqueadas nesta conta. Contacta o estúdio."};
 if(giftRecipientIsBuyer(recipient.email,buyer.email))return {error:selfGiftMessage};
 if(!(await rateLimit("generic",`pack-gift:${profile.id}`)).success)return {error:"Aguarda um momento antes de tentar novamente."};
 let result;
 try{result=await db.rpc("leap_create_pack_gift",{p_buyer:profile.id,p_pack:pack,p_method:method,p_name:recipient.name,p_email:recipient.email,p_phone:recipient.phone,p_message:recipient.message,p_request:request});}
 catch{logError("createPackGift",{stage:"create",code:"REQUEST_FAILED"});return {error:"Não foi possível preparar a oferta. Tenta novamente mais tarde."};}
 const {data,error}=result;
 if(error||!data){
  const allowed:Record<string,{reason:string;message:string}>={
   "O desconto de oferta é para ofereceres a outra pessoa.":{reason:"self_gift",message:selfGiftMessage},
   "Pack indisponível.":{reason:"pack_unavailable",message:"Este pack já não está disponível. Atualiza a página e escolhe outro."},
   "Acesso restrito.":{reason:"access_denied",message:"Não podes preparar esta oferta com esta conta. Contacta o estúdio."},
   "Preenche os dados de quem recebe a oferta.":{reason:"recipient_invalid",message:"Confirma o pack e os dados de quem recebe a oferta."},
  };
  const business=error?.code==="P0001"?allowed[error.message]:undefined;
  // Never log recipient contacts, free text, raw database detail or request payload.
  const code=typeof error?.code==="string"&&/^[A-Z0-9_]{1,32}$/.test(error.code)?error.code:error?"UNKNOWN":"EMPTY_RESPONSE";
  logError("createPackGift",{stage:"create",code,reason:business?.reason??"unexpected"});
  return {error:business?.message??"Não foi possível preparar a oferta. Tenta novamente mais tarde."};
 }
 await logAudit("pack_gift_created",{targetTable:"purchases",targetId:data});
 revalidatePath("/admin/pagamentos");revalidatePath("/admin/dashboard");revalidatePath("/app/oferecer");
 return {href:`/app/oferecer/${data}`};
}

export type PackGiftDeliveryResult={ok:true}|{error:string};

export async function deliverPackGift(purchaseId:string):Promise<PackGiftDeliveryResult>{
 const profile=await getCurrentProfile();
 if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return {error:"Acesso restrito."};
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(purchaseId))return {error:"Oferta indisponível."};
 const db=createAdminClient() as any;
 let gift;let purchase;
 try{
  const [giftResult,purchaseResult]=await Promise.all([
   db.from("leap_pack_gifts").select("purchase_id,buyer_id,manual_delivery,delivered_at").eq("purchase_id",purchaseId).eq("buyer_id",profile.id).maybeSingle(),
   db.from("purchases").select("id,status,gift_buyer_id").eq("id",purchaseId).eq("gift_buyer_id",profile.id).maybeSingle(),
  ]);
  if(giftResult.error||purchaseResult.error){logError("deliverPackGift",{stage:"ownership_lookup",code:"LOOKUP_FAILED"});return {error:"Não foi possível consultar a oferta. Tenta novamente."};}
  gift=giftResult.data;purchase=purchaseResult.data;
 }catch{logError("deliverPackGift",{stage:"ownership_lookup",code:"REQUEST_FAILED"});return {error:"Não foi possível consultar a oferta. Tenta novamente."};}
 if(!gift||gift.buyer_id!==profile.id||!purchase||purchase.gift_buyer_id!==profile.id)return {error:"Oferta indisponível."};
 if(purchase.status!=="confirmed")return {error:"Só podes entregar uma oferta com pagamento confirmado."};
 if(gift.manual_delivery!==true)return {error:"Esta oferta já segue o modo de entrega automático."};
 if(!(await rateLimit("generic",`pack-gift-delivery:${profile.id}`)).success)return {error:"Aguarda um momento antes de tentar novamente."};
 let result;
 try{result=await db.rpc("leap_deliver_pack_gift",{p_purchase:purchaseId,p_buyer:profile.id});}
 catch{logError("deliverPackGift",{stage:"deliver",code:"REQUEST_FAILED"});return {error:"Não foi possível confirmar a entrega. Tenta novamente."};}
 if(result.error){
  const allowed:Record<string,string>={
   "Só podes entregar uma oferta com pagamento confirmado.":"Só podes entregar uma oferta com pagamento confirmado.",
   "Esta oferta já segue o modo de entrega automático.":"Esta oferta já segue o modo de entrega automático.",
   "Acesso restrito.":"Não podes entregar esta oferta com esta conta. Contacta o estúdio.",
   "Oferta indisponível.":"Oferta indisponível.",
  };
  const code=typeof result.error.code==="string"&&/^[A-Z0-9_]{1,32}$/.test(result.error.code)?result.error.code:"UNKNOWN";
  logError("deliverPackGift",{stage:"deliver",code});
  return {error:result.error.code==="P0001"?allowed[result.error.message]??"Não foi possível confirmar a entrega. Tenta novamente.":"Não foi possível confirmar a entrega. Tenta novamente."};
 }
 if(!gift.delivered_at)await logAudit("pack_gift_delivered",{targetTable:"purchases",targetId:purchaseId});
 revalidatePath(`/app/oferecer/${purchaseId}`);revalidatePath("/app/oferecer");revalidatePath(`/admin/ofertas/${purchaseId}`);revalidatePath("/app/dashboard");
 return {ok:true};
}
