"use server";
import {recordDefinitions} from "@/lib/record-definitions";
import sharp from "sharp";
import {createAdminClient,getCurrentProfile} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
import {isChatId} from "@/lib/chat";
import {validRecordDate} from "@/lib/record-date";
export async function submitRecord(form:FormData) {
 const p=await getCurrentProfile();
 if(!p || p.role!=="client" || p.access_blocked || p.approval_status!=="approved")return {error:"Acesso restrito."};
 const category=String(form.get("category"));const value=Number(form.get("value"));const submission=form.get("submission");
 if(!Number.isInteger(value)||value<1||!isChatId(submission))return {error:"Indica um resultado válido."};
 const file=form.get("proof");if(!(file instanceof File)||!file.size||file.size>20000000)return {error:"Escolhe uma foto até 20 MB."};
 const definition=(await recordDefinitions()).find(d=>d.id===category&&d.active);
 if(!definition||value>definition.max_value)return {error:"Indica um resultado válido numa prova ativa."};
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date());
 const day=String(form.get("performed_on")??"");
 if(!validRecordDate(day,today,definition.monthly))return {error:definition.monthly?"Seleciona a data da prova no mês atual, até hoje.":"Seleciona uma data de realização válida, até hoje."};
 let jpeg:Buffer;
 try { const image=sharp(await file.arrayBuffer(),{limitInputPixels:40000000});if(!["jpeg","png","webp","heif"].includes((await image.metadata()).format??""))throw Error();jpeg=await image.rotate().resize(1400,1400,{fit:"inside",withoutEnlargement:true}).flatten({background:"white"}).jpeg({quality:72}).toBuffer();if(jpeg.length>500000)throw Error(); }catch{return {error:"Não foi possível abrir a foto. Usa JPEG, PNG ou WebP."};}
 const db=createAdminClient() as any;const {error}=await db.rpc("leap_record_submit",{p_client:p.id,p_category:category,p_value:value,p_period:definition.monthly?day.slice(0,7)+"-01":day,p_submission:submission,p_jpeg:jpeg.toString("base64"),p_performed_on:day});
 if(error?.code==="23505")return {error:"Este envio já foi recebido com outros dados. Confere o resultado e envia novamente para criar um novo envio.",code:"submission_conflict"};
 if(error)return {error:"Não foi possível enviar. Verifica o resultado ou tenta mais tarde (máximo 10 envios por dia)."};
 revalidatePath("/app/recordes");revalidatePath("/admin/dashboard");revalidatePath("/admin/recordes");revalidatePath("/admin/leaderboard");return {ok:true};
}
