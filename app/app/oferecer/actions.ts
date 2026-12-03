"use server";
import {createAdminClient,getCurrentProfile} from "@/lib/supabase/server";
import {rateLimit} from "@/lib/rate-limit";
import {giftRecipientInput} from "@/lib/pack-gifts-input";
import {logAudit} from "@/lib/audit";
import {revalidatePath} from "next/cache";
export async function createPackGift(form:FormData){
 const profile=await getCurrentProfile();
 if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return {error:"Acesso restrito."};
 const recipient=giftRecipientInput(form);const method=String(form.get("method"));const pack=String(form.get("pack"));const request=String(form.get("request"));
 if(!recipient||!["manual_mbway","manual_revolut"].includes(method)||![pack,request].every(id=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)))return {error:"Confirma o pack e os dados de quem recebe a oferta."};
 if(!(await rateLimit("generic",`pack-gift:${profile.id}`)).success)return {error:"Aguarda um momento antes de tentar novamente."};
 const {data,error}=await (createAdminClient() as any).rpc("leap_create_pack_gift",{p_buyer:profile.id,p_pack:pack,p_method:method,p_name:recipient.name,p_email:recipient.email,p_phone:recipient.phone,p_message:recipient.message,p_request:request});
 if(error||!data)return {error:"Não foi possível preparar a oferta. Tenta novamente mais tarde."};
 await logAudit("pack_gift_created",{targetTable:"purchases",targetId:data});
 revalidatePath("/admin/pagamentos");revalidatePath("/admin/dashboard");revalidatePath("/app/oferecer");
 return {href:`/app/oferecer/${data}`};
}
