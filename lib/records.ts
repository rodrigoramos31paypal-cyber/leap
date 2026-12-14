import "server-only";
import {cache} from "react";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import { createAdminClient, getCurrentProfile } from "@/lib/supabase/server";
export const visibleRecords=cache(async function visibleRecords() {
 const viewer=await getCurrentProfile();
 if(!viewer || viewer.access_blocked || (viewer.role==="client"&&viewer.approval_status!=="approved") || !["client","owner","trainer"].includes(viewer.role)) return [];
 const db=createAdminClient() as any;
 let query=db.from("profiles").select("id,full_name").eq("role","client").eq("approval_status","approved").eq("access_blocked",false).eq("leaderboard_opt_out",false);
 if(viewer.role==="trainer")query=query.in("trainer_id",await getAccessibleTrainerIds());
 const {data:profiles,error}=await query;
 if(error)throw new Error("Não foi possível carregar os recordes.");
 if(!profiles?.length)return [];
 const names=new Map<string,string>(profiles.map((p:any)=>[p.id,p.full_name??"Atleta"]));
 const {data,error:recordsError}=await db.from("leap_records").select("id,client_id,category,value,period,performed_on,decided_at,division").eq("status","validated").in("client_id",profiles.map((p:any)=>p.id)).order("value",{ascending:false}).limit(10000);
 if(recordsError)throw new Error("Não foi possível carregar os recordes.");
 return (data??[]).map((r:any)=>({...r,name:names.get(r.client_id)??"Atleta",admin:viewer.role!=="client"}));
});

// Private results are only available to their authenticated owner; never widen the public board.
export const ownApprovedRecords=cache(async function ownApprovedRecords(clientId:string){
 const viewer=await getCurrentProfile();
 if(!viewer||viewer.id!==clientId||viewer.role!=="client"||viewer.approval_status!=="approved"||viewer.access_blocked)return [];
 const {data,error}=await (createAdminClient() as any).from("leap_records").select("id,client_id,category,value,period,performed_on,decided_at,division").eq("client_id",clientId).eq("status","validated").order("value",{ascending:false}).limit(10000);
 if(error)throw new Error("Não foi possível carregar os teus resultados.");
 return (data??[]).map((row:any)=>({...row,name:viewer.full_name??"Atleta",admin:false}));
});
