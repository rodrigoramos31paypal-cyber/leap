"use server";
import {getCurrentProfile} from "@/lib/supabase/server";
import {groupDb,groupViewer} from "./group-chat";
import {isChatId} from "./chat";
import {getAvailableSlots} from "./availability";
import {removeBookingFromCalendars,pushBookingToCalendars} from "./calendar-sync";
import {revalidateBookingViews,revalidateAvailabilityViews} from "./revalidate";
import {changeEmail} from "./change-requests";
import {lisbonToday,validDay} from "./my-day-model";
import {revalidatePath} from "next/cache";

export async function alternatives(id:string,day:string):Promise<string[]>{
 const user=await groupViewer();
 if(!user||user.staff||!isChatId(id)||!validDay(day))return [];
 const {data:r}=await groupDb().from("booking_change_requests").select("*").eq("id",id).eq("state","pending").contains("members",[user.id]).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(!r)return [];
 const slots=await getAvailableSlots({trainerId:r.trainer_id,date:new Date(day),durationMin:(Date.parse(r.original_end)-Date.parse(r.original))/60000});
 return slots.filter(s=>+s.startsAt>Date.now()+300000).map(s=>s.startsAt.toISOString());
}
export async function respondChange(id:string,action:string,start?:string,note=""){
 const user=await groupViewer(),profile=await getCurrentProfile();
 if(!profile||!user||!isChatId(id)||!["ask","accept","decline","withdraw","counter"].includes(action))return "Pedido inválido.";
 if((action==="ask"&&!user.staff) || (action==="counter"&&user.staff))return "Ação não permitida.";
 if(typeof note!=="string"||note.length>700)return "A mensagem do pedido pode ter até 700 caracteres.";
 if(action==="ask"||action==="counter"){
   if(typeof start!=="string"||!Number.isFinite(Date.parse(start)))return "Escolhe uma data e hora válidas.";
   if(Date.parse(start)<=Date.now()+300000)return "O novo horário tem de começar daqui a mais de 5 minutos.";
   if(action==="counter"&&!(await alternatives(id,lisbonToday(new Date(start)))).includes(start))return "Escolhe outro horário disponível.";
 }
 const {data,error}=await groupDb().rpc("booking_change",{p_id:id,p_action:action,p_actor:profile.id,p_staff:user.staff?user.id:null,p_start:start??null,p_note:note});
 if(error?.code==="23505")return "Já existe um pedido para esta sessão. Podes retirá-lo na conversa.";
 if(error?.code==="P0002"||error?.message==="stale")return "O pedido expirou, já teve resposta ou a sessão mudou. Atualiza a agenda.";
 if(error?.message==="incomplete")return "Falta associar o grupo da sessão. Confirma os participantes antes de enviar.";
 if(error?.message==="invalid_time")return "Escolhe uma hora diferente, sem passar da meia-noite. O pedido exige mais de 5 minutos de antecedência nos dois horários.";
 if(error?.message==="session_conflict")return "Há outra sessão neste horário. Escolhe outra hora.";
 if(error?.message==="unavailable")return "O horário está bloqueado ou reservado. Escolhe outra hora.";
 if(error?.message==="denied")return "Não tens permissão para esta ação.";
 if(error||!data)return "Não foi possível confirmar a operação. Consulta a conversa antes de tentar novamente.";
 await Promise.allSettled([changeEmail(data,action),...(action==="accept"?[removeBookingFromCalendars(data.booking).then(()=>pushBookingToCalendars(data.booking))]:[])]);
 revalidateBookingViews();revalidateAvailabilityViews();
 for(const path of ["/admin/dashboard","/app/mensagens","/admin/mensagens"])revalidatePath(path);
 return "";
}
