import "server-only";
import {groupDb,groupViewer} from "./group-chat";
import {getAccessibleTrainerIds} from "./trainer";
import {sendEmail,emailEnabled} from "./email";
import {emailAllowed} from "./notifications-config";

export const when=(value:string)=>new Date(value).toLocaleString("pt-PT",{timeZone:"Europe/Lisbon",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
export async function outstanding(){
 const viewer=await groupViewer();
 if(!viewer)return [];
 const query=groupDb().from("booking_change_requests").select("*").in("state",["pending","counter"]).gt("expires_at",new Date().toISOString()).order("expires_at");
 const {data}=await (viewer.staff?query.in("trainer_id",await getAccessibleTrainerIds()):query.contains("members",[viewer.id]));
 return data??[];
}
export async function changeEmail(row:any,action:string){
 if(!emailEnabled())return;
 const db=groupDb();
 const {data}=await db.from("profiles").select("id,email").in("id",row.members);
 const title=action==="ask"?"Pedido de reagendamento":action==="accept"?"Reagendamento confirmado":action==="counter"?"Alternativa enviada":"Mantém-se o horário original";
 const url=(process.env.NEXT_PUBLIC_APP_URL||"https://leapfitnesstudio.com").replace(/\/$/,"")+"/app/mensagens?"+(row.group?"grupo="+row.group:"equipa="+row.staff);
 const text=action==="ask"||action==="counter"?("Atual · "+when(row.original)+" → Proposta · "+when(row.start)+". A sessão só muda após aceitação.") : when(action==="accept"?row.start:row.original);
 await Promise.allSettled((data??[]).map(async(u:any)=>{
 if(u.email&&await emailAllowed(db,u.id,"sessions")) await sendEmail({to:u.email,subject:title,html:'<p>'+text+'</p><a href="'+url+'">Abrir conversa na LEAP</a>',idempotencyKey:"change-"+row.request+"-"+action+"-"+u.id});
 }));
}
export async function remindChanges(){
 const db=groupDb(),now=new Date().toISOString();
 const {data}=await db.from("booking_change_requests").select("id,actor,created_at,expires_at").eq("state","pending").is("reminded_at",null).gt("expires_at",now);
 for(const r of data??[])if(Date.parse(now)>=(Date.parse(r.created_at)+Date.parse(r.expires_at))/2)
 await db.rpc("booking_change",{p_actor:r.actor,p_action:"remind",p_id:r.id});
}
