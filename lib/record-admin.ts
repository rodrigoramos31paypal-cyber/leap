import "server-only";
import {requireStaff} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
export async function pendingRecordCount(){const staff=await requireStaff();const db=createAdminClient() as any;let q=db.from("profiles").select("id").eq("role","client");if(staff.role!=="owner")q=q.in("trainer_id",await getAccessibleTrainerIds());const {data:profiles,error}=await q;if(error)return null;if(!profiles?.length)return 0;const r=await db.from("leap_records").select("id",{count:"exact",head:true}).eq("status","pending").in("client_id",profiles.map((p:any)=>p.id));return r.error?null:r.count??0;}
