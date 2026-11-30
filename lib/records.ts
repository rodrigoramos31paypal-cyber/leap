import "server-only";
import { createAdminClient, getCurrentProfile } from "@/lib/supabase/server";
export const recordLabels = { plank: "Prancha · maior duração", run1: "1 km · passadeira 1%", run5: "5 km · exterior", steps: "Passos no mês" };
export type RecordCategory = keyof typeof recordLabels;
export function recordValue(category: string,value: number) { return category === "steps" ? `${value.toLocaleString("pt-PT")} passos` : `${Math.floor(value/60)} min ${String(value%60).padStart(2,"0")} s`; }
export async function visibleRecords() {
 const viewer=await getCurrentProfile();
 if(!viewer || viewer.role!=="client" || viewer.access_blocked || viewer.approval_status!=="approved") return [];
 const db=createAdminClient() as any;
 const {data:profiles,error}=await db.from("profiles").select("id,full_name").eq("role","client").eq("approval_status","approved").eq("access_blocked",false).eq("leaderboard_opt_out",false);
 if(error || !profiles?.length)return [];
 const names=new Map<string,string>(profiles.map((p:any)=>[p.id,p.full_name??"Atleta"]));
 const {data,error:recordsError}=await db.from("leap_records").select("id,client_id,category,value,period,decided_at").eq("status","validated").in("client_id",profiles.map((p:any)=>p.id)).order("value",{ascending:false}).limit(10000);
 if(recordsError)throw new Error("Não foi possível carregar os recordes.");
 return (data??[]).map((r:any)=>({...r,name:names.get(r.client_id)??"Atleta"}));
}
