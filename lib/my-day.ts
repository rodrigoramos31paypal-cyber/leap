import "server-only";
import {requireOwner} from "@/lib/authz";
import {createClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds,getCurrentTrainer} from "@/lib/trainer";
import {lisbonInstant,shiftDay,weekDays,type DayEvent,type DayTask} from "./my-day-model";
// One adapter reads the existing calendar. No events, times or booking credits are copied into tasks.
export async function loadMyDay(day:string){
 const profile=await requireOwner();const db=await createClient();const week=weekDays(day);
 const [{data:taskData,error:taskError},ids,trainer]=await Promise.all([
  (db as any).rpc("my_day_read",{p_from:week[0],p_to:week[6]}),
  getAccessibleTrainerIds(),
  getCurrentTrainer(),
 ]);
 if(taskError)throw new Error("Não foi possível carregar as tarefas privadas.");
 const start=lisbonInstant(day),end=lisbonInstant(shiftDay(day,1));let events:DayEvent[]=[];
 if(ids.length){const [bookings,blocks,rules,skips]=await Promise.all([
  db.from("bookings").select("id,starts_at,ends_at,session_type,status,profiles:client_id(full_name),partner_profiles:partner_client_id(full_name),partner2_profiles:partner2_client_id(full_name)").in("trainer_id",ids).lt("starts_at",end).gt("ends_at",start).in("status",["booked","confirmed"]),
  db.from("trainer_blocked_times").select("id,trainer_id,starts_at,ends_at,reason").in("trainer_id",ids).lt("starts_at",end).gt("ends_at",start),
  (db as any).from("trainer_recurring_blocks").select("id,trainer_id,day_of_week,start_time,end_time,reason").in("trainer_id",ids).eq("active",true).eq("day_of_week",new Date(day+"T12:00:00Z").getUTCDay()),
  (db as any).from("trainer_recurring_block_skips").select("trainer_id").in("trainer_id",ids).eq("skip_date",day),
 ]);if([bookings,blocks,rules,skips].some(r=>r.error))throw new Error("Não foi possível consultar os compromissos da agenda.");
 const href=`/admin/agenda?view=day&d=${day}`;
 events=(bookings.data??[]).map((b:any)=>({id:b.id,title:[b.profiles?.full_name,b.partner_profiles?.full_name,b.partner2_profiles?.full_name].filter(Boolean).join(" + ")||"Sessão PT",starts_at:b.starts_at,ends_at:b.ends_at,kind:"session",href:href+`&booking=${b.id}`}));
 events.push(...(blocks.data??[]).map((b:any)=>({id:b.id,title:b.reason||"Ocupado",starts_at:b.starts_at,ends_at:b.ends_at,kind:"block" as const,href})));
 const skipIds=new Set((skips.data??[]).map((s:any)=>s.trainer_id));
 events.push(...(rules.data??[]).filter((r:any)=>!skipIds.has(r.trainer_id)).map((r:any)=>({id:`rb:${r.id}:${day}`,title:r.reason||"Ocupado",starts_at:lisbonInstant(day,r.start_time),ends_at:lisbonInstant(day,r.end_time),kind:"block" as const,href})));
 events.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
 }
 // Generic owner accounts (e.g. Admin) use the trainer already resolved by the existing agenda.
 // Task ownership remains the authenticated owner; never substitute trainer.profile_id.
 const accountName=profile.full_name?.trim();
 const name=!accountName||/^(admin|administrador|owner)$/i.test(accountName)?trainer?.full_name||accountName:accountName;
 return {name,day,tasks:(taskData?.tasks??[]) as DayTask[],pending:(taskData?.pending??[]) as DayTask[],pendingCount:Number(taskData?.pending_count??0),events};
}
