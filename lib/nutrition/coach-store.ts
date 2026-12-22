import "server-only";
import {requireOwner} from "@/lib/authz";
export async function coachAccess(){
 const actor=await requireOwner();
 const {data,error}=await db().from("profiles").select("id,trainers!profile_id!inner(profile_id)").eq("role","owner").limit(2);
 return {actor,allowed:!error&&data?.length===1&&data[0].id===actor.id};
}
export async function requireCoach(){
 const {actor,allowed}=await coachAccess();
 if(!allowed)throw Error("Acesso reservado ao titular com perfil de PT.");
 return actor;
}
import {createAdminClient} from "@/lib/supabase/server";
import type {SupabaseClient} from "@supabase/supabase-js";
import {getNutritionCatalog} from "./catalog";
import {lisbonToday,weekDays,lisbonInstant,shiftDay} from "@/lib/my-day-model";
import workouts from "./leap-workouts.json";
import type {Coach,Row,Routine} from "./coaching";
import type {Recipe} from "./catalog-types";
export function db(){return createAdminClient() as unknown as SupabaseClient}
export async function collect<T>(query:(offset:number)=>PromiseLike<{data:unknown;error:unknown}>){
 const rows:T[]=[];
 for(let i=0;;i+=500){
 const {data,error}=await query(i);
 if(error||!Array.isArray(data))throw Error("Leitura indisponível");
 rows.push(...data);if(data.length<500)return rows;
 }
}
export async function catalog(){
 const rows=await collect<Row<Recipe|Routine>&{kind:string}>(i=>db().from("leap_coaching").select("kind,slot,payload,revision").is("client_id",null).order("id").range(i,i+499));
 const revisions:Record<string,string>={};
 function merge<T extends {id:string}>(kind:string,base:T[]){
 const map=new Map(base.map(v=>[v.id,v]));
 for(const r of rows)if(r.kind===kind){map.set(r.slot,{...r.payload,...(kind==="workout"?{custom:true}:{})} as unknown as T);revisions[kind+r.slot]=r.revision}
 return [...map.values()];
 }
 const monday=weekDays(lisbonToday())[0];
 const highlight=rows.find(r=>r.kind==="highlight"&&r.slot===monday);
 return {recipes:merge<Recipe>("recipe",getNutritionCatalog(true)),workouts:merge<Routine>("workout",workouts),revisions,highlight:highlight?.payload.id,highlightRev:highlight?.revision};
}
export async function coaching(client:string,history=false):Promise<Coach>{
 const days=weekDays(lisbonToday());
 const {data,error}=await db().from("leap_coaching").select("kind,slot,payload,revision").eq("client_id",client)
 .or("kind.eq.prefs,and(slot.gte."+(shiftDay(days[0],-84))+",slot.lte."+(history?shiftDay(days[6],90):days[6])+")").order("slot",{ascending:false});
 if(error)throw error;
 return {prefs:data.find(r=>r.kind==="prefs"),previous:history?[]:data.filter(r=>r.kind==="session"&&r.slot<days[0]),logs:data.filter(r=>r.kind==="session"&&(history||r.slot>=days[0])),assignments:data.filter(r=>r.kind==="assignment")};
}
export async function pt(client:string,start:string,end:string){
 const {data,error}=await db().from("bookings").select("starts_at").or("client_id.eq."+client+",partner_client_id.eq."+client+",partner2_client_id.eq."+client)
 .in("status",["booked","confirmed"]).gte("starts_at",lisbonInstant(start)).lt("starts_at",lisbonInstant(shiftDay(end,1)));
 if(error)throw error;
 return data.map(r=>lisbonToday(new Date(r.starts_at)));
}
export async function store(client:string|null,kind:string,slot:string,payload:object,revision?:string){
 const table=db().from("leap_coaching");
 const query=revision?table.update({payload,revision:crypto.randomUUID()}).eq("kind",kind).eq("slot",slot).eq("revision",revision):table.insert({client_id:client,kind,slot,payload});
 if(revision){if(client)query.eq("client_id",client);else query.is("client_id",null)}
 const {data,error}=await query.select("revision").single();
 if(error||!data)throw Error("Conflito de edição");
 return data.revision as string;
}
