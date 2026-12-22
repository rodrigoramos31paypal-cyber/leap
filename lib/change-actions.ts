"use server";
import {getCurrentProfile} from "@/lib/supabase/server";
import {groupDb,groupViewer} from "./group-chat";
import {isChatId} from "./chat";
import {getAvailableSlots} from "./availability";
import {removeBookingFromCalendars,pushBookingToCalendars} from "./calendar-sync";
import {revalidateBookingViews,revalidateAvailabilityViews} from "./revalidate";
import {changeEmail} from "./change-requests";
import {validDay} from "./my-day-model";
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
 if(action==="counter"&&(!start||!(await alternatives(id,start.slice(0,10))).includes(start)))return "Escolhe outro horário disponível.";
 const {data,error}=await groupDb().rpc("booking_change",{p_id:id,p_action:action,p_actor:profile.id,p_staff:user.staff?user.id:null,p_start:start??null,p_note:note});
 if(error||!data)return error?.code==="23505"?"Já existe um pedido para esta sessão.":"Pedido indisponível. Confirma o horário e atualiza a página.";
 await Promise.allSettled([changeEmail(data,action),...(action==="accept"?[removeBookingFromCalendars(data.booking).then(()=>pushBookingToCalendars(data.booking))]:[])]);
 revalidateBookingViews();revalidateAvailabilityViews();
 for(const path of ["/admin/dashboard","/app/mensagens","/admin/mensagens"])revalidatePath(path);
 return "";
}
