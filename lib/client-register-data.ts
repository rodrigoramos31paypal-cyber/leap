import {divisionLabels} from "./record-divisions";
import "server-only";
import {createAdminClient,createClient,getCurrentProfile} from "@/lib/supabase/server";
import {recordDefinitions} from "./record-definitions";
import {formatRecord} from "./record-categories";
import {lisbonMonth,type RegisterItem} from "./client-register";
export async function loadClientRegister(month:string):Promise<{items:RegisterItem[];unavailable:boolean}>{
 const profile=await getCurrentProfile();if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return {items:[],unavailable:true};
 const db=createAdminClient() as any;const own=await createClient();const start=month+"-01";const nextDate=new Date(start+"T12:00:00Z");nextDate.setUTCMonth(nextDate.getUTCMonth()+1);const end=nextDate.toISOString().slice(0,10);
 const lower=new Date(start+"T00:00:00Z");lower.setUTCDate(lower.getUTCDate()-1);const upper=new Date(end+"T00:00:00Z");upper.setUTCDate(upper.getUTCDate()+1);
 const [activities,bookings,records,adjustments,definitions]=await Promise.all([
 db.from("activities").select("id,type,activity_date,status,duration_minutes,distance_km").eq("client_id",profile.id).gte("activity_date",start).lt("activity_date",end).order("activity_date",{ascending:false}).limit(250),
 db.from("bookings").select("id,starts_at,status,session_type").or(`client_id.eq.${profile.id},partner_client_id.eq.${profile.id},partner2_client_id.eq.${profile.id}`).gte("starts_at",lower.toISOString()).lt("starts_at",upper.toISOString()).order("starts_at",{ascending:false}).limit(250),
 db.from("leap_records").select("id,category,value,period,status,created_at,division").eq("client_id",profile.id).gte("created_at",lower.toISOString()).lt("created_at",upper.toISOString()).order("created_at",{ascending:false}).limit(250),
 (own as any).rpc("get_my_activity_adjustments",{p_month:start}),recordDefinitions()]);
 const items:RegisterItem[]=[];
 for(const a of activities.data??[])items.push({id:a.id,kind:a.type==="cardio"?"cardio":"treino",title:a.type==="cardio"?"Cardio":"Treino autónomo",detail:[a.duration_minutes?`${a.duration_minutes} min`:"",a.distance_km?`${a.distance_km} km`:""].filter(Boolean).join(" · "),date:a.activity_date+"T12:00:00Z",status:a.status,origin:"Registado por ti",points:a.status==="validated"?1:undefined});
 for(const b of bookings.data??[]){if(lisbonMonth(b.starts_at)!==month)continue;const done=["booked","confirmed"].includes(b.status)&&new Date(b.starts_at).getTime()<Date.now();items.push({id:b.id,kind:"pt",title:"Treino com PT",detail:b.session_type==="duo"||b.session_type==="dupla"?"Em dupla":b.session_type==="trio"?"Em trio":"Individual",date:b.starts_at,status:done?"completed":b.status==="cancelled"?"cancelled":b.status==="no_show"?"no_show":"scheduled",origin:"Sessão da tua agenda",points:done?(month>="2026-12"?2:1):undefined});}
 for(const r of records.data??[]){if(lisbonMonth(r.created_at)!==month)continue;const definition=definitions.find(d=>d.id===r.category);items.push({id:r.id,kind:"recorde",title:definition?.title??"Recorde",detail:[definition?formatRecord(r.value,definition):String(r.value),r.division?divisionLabels[r.division as keyof typeof divisionLabels]:""].filter(Boolean).join(" · "),date:r.created_at,status:r.status,origin:"Resultado enviado por ti"});}
 for(const a of adjustments.data??[])if(a.delta)items.push({id:`adjustment-${start}`,kind:"ajuste",title:"Ajuste do PT",detail:"Saldo de ajustes deste mês",date:a.updated_at,status:"assigned",origin:"Atribuído pelo PT",points:a.delta});
 return {items,unavailable:!!(activities.error||bookings.error||records.error||adjustments.error)};
}
