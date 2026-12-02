import "server-only";
import {getCurrentProfile,createAdminClient} from "@/lib/supabase/server";
import {isRecordDivision} from "./record-divisions";
export async function ownRecordDivision(){const profile=await getCurrentProfile();if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return null;const {data}=await (createAdminClient() as any).from("profiles").select("record_division").eq("id",profile.id).maybeSingle();return isRecordDivision(data?.record_division)?data.record_division:null;}
