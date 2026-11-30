import Link from "next/link";
import {requireStaff} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
export async function AdminRecordLink(){const staff=await requireStaff();const db=createAdminClient() as any;let q=db.from("profiles").select("id").eq("role","client");if(staff.role!=="owner")q=q.in("trainer_id",await getAccessibleTrainerIds());const {data:p}=await q;const {count,error}=p?.length?await db.from("leap_records").select("id",{count:"exact",head:true}).eq("status","pending").in("client_id",p.map((r:any)=>r.id)):{count:0,error:null};return <Link href="/admin/recordes" className="card flex min-h-14 items-center justify-between gap-3 p-4"><span className="text-sm font-semibold">Recordes por validar</span><strong className="text-xl text-gold-700 dark:text-gold-300">{error?"—":count??0} →</strong></Link>}
