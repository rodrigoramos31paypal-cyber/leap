import Link from "next/link";
import { RankingRecordsNav } from "@/components/ranking-records-nav";
import {RecordSubmit} from "@/components/record-submit";
import {RecordResults} from "@/components/record-results";
import {createAdminClient,getCurrentProfile} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import {recordDefinitions} from "@/lib/record-definitions";
import {formatRecord} from "@/lib/record-categories";
export const dynamic="force-dynamic";
export const metadata={title:"Recordes LEAP",robots:{index:false,follow:false}};
export default async function RecordsPage(){const p=await getCurrentProfile();if(!p||p.role!=="client"||p.access_blocked||p.approval_status!=="approved")redirect("/login");const definitions=await recordDefinitions();const db=createAdminClient() as any;const {data:own}=await db.from("leap_records").select("id,category,value,status,period").eq("client_id",p.id).order("created_at",{ascending:false}).limit(15);return <div className="mx-auto max-w-xl space-y-5"><RankingRecordsNav active="records" /><h1 className="sr-only">Recordes LEAP</h1><p className="text-sm text-ink-500">Os recordes do estúdio, aprovados pelo PT.</p><RecordSubmit definitions={definitions.filter(d=>d.active)}/><RecordResults/><details className="card p-4"><summary className="cursor-pointer font-semibold">Os meus envios</summary><ul className="mt-3 space-y-3 text-sm">{(own??[]).map((r:any)=><li key={r.id}>{definitions.find(d=>d.id===r.category)?.title??"Prova"} · {definitions.find(d=>d.id===r.category)?formatRecord(r.value,definitions.find(d=>d.id===r.category)!):r.value}<span className="block text-xs text-ink-500">{r.period} · {r.status==="pending"?"Aguarda aprovação":r.status==="validated"?"Aprovado":"Rejeitado"}</span></li>)}{!own?.length&&<li>Ainda não enviaste nenhum resultado.</li>}</ul></details><Link href="/app/recordes/como-funciona" className="block pt-1 text-center text-xs font-medium text-gold-600 hover:text-gold-700 dark:text-gold-400">Regras e comprovativos</Link></div>}
