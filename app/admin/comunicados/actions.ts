"use server";
import sharp from "sharp";
import {isChatId} from "@/lib/chat";
import {requireOwner} from "@/lib/authz";
import {createAdminClient,getCurrentProfile} from "@/lib/supabase/server";
import {nextAnnouncement,publishedAnnouncement,acknowledgeClientAnnouncement} from "@/lib/announcements";
import {revalidatePath} from "next/cache";
export async function loadPublishedAnnouncement(id:string){return publishedAnnouncement(id);}
export async function loadAnnouncement(){return nextAnnouncement();}
export async function acknowledgeAnnouncement(id:string){return acknowledgeClientAnnouncement(id);}

export async function publishAnnouncement(form:FormData){const owner=await requireOwner();const title=String(form.get("title")??"").trim();const body=String(form.get("body")??"").trim();const days=Number(form.get("days"));const id=form.get("submission");if(!isChatId(id))return {error:"Pedido inválido."};if(!title||title.length>100||!body||body.length>3000||![1,7,30].includes(days))return {error:"Preenche título, mensagem e validade."};let jpeg:string|null=null;const file=form.get("photo");if(file instanceof File&&file.size){if(file.size>700000)return {error:"A foto é demasiado grande."};try{const image=sharp(await file.arrayBuffer(),{limitInputPixels:4000000});if(!["jpeg","png","webp"].includes((await image.metadata()).format??""))throw Error();const b=await image.rotate().resize(1400,1400,{fit:"inside",withoutEnlargement:true}).flatten({background:"white"}).jpeg({quality:75}).toBuffer();if(b.length>500000)throw Error();jpeg=b.toString("base64");}catch{return {error:"Não foi possível abrir a foto."};}}
 const db=createAdminClient() as any;if(!jpeg){const {data:saved}=await db.from("leap_announcement_drafts").select("jpeg").eq("id",id).maybeSingle();jpeg=saved?.jpeg??null;}const {error}=await db.from("leap_announcements").upsert({id,title,body,jpeg,created_by:owner.id,expires_at:new Date(Date.now()+days*86400000).toISOString()},{onConflict:"id",ignoreDuplicates:true});if(error)return {error:"Não foi possível publicar."};revalidatePath("/admin/comunicados");revalidatePath("/app","layout");return {ok:true};}
export async function retireAnnouncement(id:string){await requireOwner();const {error}=await (createAdminClient() as any).from("leap_announcements").update({active:false}).eq("id",id);revalidatePath("/admin/comunicados");return error?{error:"Não foi possível retirar."}:{ok:true};}

export async function saveAnnouncementDraft(form:FormData){
 const owner=await requireOwner();const id=form.get("submission");const title=String(form.get("title")??"").trim(),body=String(form.get("body")??"").trim(),days=Number(form.get("days"));
 if(!isChatId(id)||title.length>100||body.length>3000||![1,7,30].includes(days))return {error:"Confirma o título, a mensagem e a validade."};
 let jpeg:string|null=null;const file=form.get("photo");if(file instanceof File&&file.size){if(file.size>700000)return {error:"A foto é demasiado grande."};try{const image=sharp(await file.arrayBuffer(),{limitInputPixels:4000000});if(!["jpeg","png","webp"].includes((await image.metadata()).format??""))throw Error();const b=await image.rotate().resize(1400,1400,{fit:"inside",withoutEnlargement:true}).flatten({background:"white"}).jpeg({quality:75}).toBuffer();if(b.length>500000)throw Error();jpeg=b.toString("base64");}catch{return {error:"Não foi possível abrir a foto."};}}
 if(!title&&!body&&!jpeg)return {error:"Escreve um título ou uma mensagem para guardar."};
 const {error}=await (createAdminClient() as any).rpc("leap_save_announcement_draft",{p_id:id,p_actor:owner.id,p_title:title,p_body:body,p_days:days,p_jpeg:jpeg});if(error)return {error:"Não foi possível guardar. Confirma se este comunicado já foi publicado."};revalidatePath("/admin/comunicados");return {ok:true,id};
}
