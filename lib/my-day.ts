import "server-only";
import {privateOrganizationEnabled} from "./private-organization";
import {habitStatus} from "./workspace-model";
import {loadPrivateCalendar,decorateCalendarBlocks} from "./private-calendar";
import {recurringSkipped} from "./calendar-model";
import {requireOwner} from "@/lib/authz";
import {createClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds,getCurrentTrainer} from "@/lib/trainer";
import {lisbonInstant,shiftDay,weekDays,type DayEvent,type DayTask} from "./my-day-model";
import {taskSummaryDetails} from "./task-details-model";
// One adapter reads the existing calendar. No events, times or booking credits are copied into tasks.
export async function loadMyDay(day:string){
 const organizationEnabled=privateOrganizationEnabled();
 const profile=await requireOwner();const db=await createClient();const week=weekDays(day);
 const [{data:taskData,error:taskError},ids,trainer]=await Promise.all([
  (db as any).rpc(organizationEnabled?"workspace_read":"my_day_read",{p_from:week[0],p_to:week[6]}),
  getAccessibleTrainerIds(),
  getCurrentTrainer(),
 ]);
 if(taskError)throw new Error("Não foi possível carregar as tarefas privadas.");
 const events=await loadCalendarEvents(day,shiftDay(day,1),ids);
 // Generic owner accounts (e.g. Admin) use the trainer already resolved by the existing agenda.
 // Task ownership remains the authenticated owner; never substitute trainer.profile_id.
 const accountName=profile.full_name?.trim();
 const name=!accountName||/^(admin|administrador|owner)$/i.test(accountName)?trainer?.full_name||accountName:accountName;
 const workspace=taskData;const taskRows=organizationEnabled?workspace?.tasks:taskData;const habits=(workspace?.items??[]).filter((i:any)=>i.kind==='habit').map((i:any)=>habitStatus(i,workspace.schedules??[],workspace.logs??[],day)).filter((h:any)=>h.scheduled);
 const compact=(task:DayTask)=>({...task,details:taskSummaryDetails(task.details)});
 return {organizationEnabled,name,day,tasks:(taskRows?.tasks??[]).map(compact) as DayTask[],pending:(taskRows?.pending??[]).map(compact) as DayTask[],pendingCount:Number(taskRows?.pending_count??0),events,projects:(workspace?.items??[]).filter((i:any)=>i.kind==='project'&&!i.archived_at).map((i:any)=>({id:i.id,title:i.title})),goals:(workspace?.items??[]).filter((i:any)=>i.kind==='goal'&&!i.archived_at).map((i:any)=>({id:i.id,title:i.title})),goalLinks:workspace?.goalLinks??[],links:workspace?.links??[],habitsSummary:{done:habits.filter((h:any)=>h.done).length,total:habits.length}};
}

export async function loadCalendarEvents(day:string,endDay:string,scope?:string[]){
 await requireOwner();const db=await createClient();const ids=scope??await getAccessibleTrainerIds();
 const start=lisbonInstant(day),end=lisbonInstant(endDay);let events:DayEvent[]=[];
 if(ids.length){const [bookings,blocks,rules,skips]=await Promise.all([
  db.from("bookings").select("id,starts_at,ends_at,session_type,status,profiles:client_id(full_name),partner_profiles:partner_client_id(full_name),partner2_profiles:partner2_client_id(full_name)").in("trainer_id",ids).lt("starts_at",end).gt("ends_at",start).in("status",["booked","confirmed"]),
  db.from("trainer_blocked_times").select("id,trainer_id,starts_at,ends_at,reason").in("trainer_id",ids).lt("starts_at",end).gt("ends_at",start),
  (db as any).from("trainer_recurring_blocks").select("id,trainer_id,day_of_week,start_time,end_time,reason").in("trainer_id",ids).eq("active",true),
  (db as any).from("trainer_recurring_block_skips").select("trainer_id,skip_date,recurring_id").in("trainer_id",ids).gte("skip_date",day).lt("skip_date",endDay),
 ]);if([bookings,blocks,rules,skips].some(r=>r.error))throw new Error("Não foi possível consultar os compromissos da agenda.");
 const href=`/admin/agenda?view=week&d=${day}`;
 events=(bookings.data??[]).map((b:any)=>({id:b.id,title:[b.profiles?.full_name,b.partner_profiles?.full_name,b.partner2_profiles?.full_name].filter(Boolean).join(" + ")||"Sessão PT",starts_at:b.starts_at,ends_at:b.ends_at,kind:"session",href:href+`&booking=${b.id}`}));
 events.push(...(blocks.data??[]).map((b:any)=>({id:b.id,title:b.reason||"Ocupado",starts_at:b.starts_at,ends_at:b.ends_at,kind:"block" as const,href})));
 const privateData=privateOrganizationEnabled()?await loadPrivateCalendar():{categories:[],details:[]};
 const decorated=decorateCalendarBlocks(blocks.data??[],privateData);
 events=events.filter(e=>e.kind==='session');
 events.push(...decorated.filter((b:any)=>b.private_detail?.kind==='personal').map((b:any)=>({id:b.id,title:b.private_detail?.title||b.reason||'Ocupado',starts_at:b.starts_at,ends_at:b.ends_at,kind:'block' as const,href})));
 for(let date=day;date<endDay;date=shiftDay(date,1))for(const r of rules.data??[]){
 if(Number(r.day_of_week)!==new Date(date+'T12:00Z').getUTCDay()||recurringSkipped(skips.data??[],r,date))continue;
 const b=decorateCalendarBlocks([{...r,recurring_id:r.id}],privateData)[0];
 if(b.private_detail?.kind!=='personal')continue;
 events.push({id:'rb:'+r.id+':'+date,title:b.private_detail?.title||r.reason||'Ocupado',starts_at:lisbonInstant(date,r.start_time),ends_at:lisbonInstant(date,r.end_time),kind:'block',href});
 }
 events.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));
 }
 return events;
}
