import {RecordDivisionQueue} from "@/components/record-division-queue";
import Link from "next/link";
import {Medal,Plus} from "lucide-react";
import {requireStaff} from "@/lib/authz";
import {RecordQueue} from "@/components/record-queue";
import {RecordResults} from "@/components/record-results";
import {RecordCategoryForm} from "@/components/record-category-form";
import {recordDefinitions} from "@/lib/record-definitions";
export const dynamic="force-dynamic";
export default async function AdminRecords({searchParams}:{searchParams:Promise<{tab?:string;division?:string}>}){
 const staff=await requireStaff();const {tab="recordes",division}=await searchParams;
 const definitions=await recordDefinitions();const manage=tab==="provas";
 return <div className="mx-auto max-w-xl space-y-5"><header className="flex flex-wrap items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-bold"><Medal className="text-gold-500"/>Recordes LEAP</h1>{staff.role==="owner"&&<Link href="/admin/recordes?tab=provas#nova" className="btn-primary inline-flex items-center gap-1 text-sm"><Plus size={16}/>Nova prova</Link>}</header>
 <nav className="flex gap-2" aria-label="Gestão de recordes">{[["recordes","Recordes"],["pendentes","Por validar"],["provas","Provas"]].map(([key,title])=><Link aria-current={tab===key?"page":undefined} key={key} href={`/admin/recordes?tab=${key}`} className={tab===key?"btn-primary text-sm":"btn-outline text-sm"}>{title}</Link>)}</nav>
 {tab==="pendentes"?<RecordQueue/>:manage?<><section id="nova" className="card scroll-mt-4 p-4"><h2 className="mb-4 text-lg font-semibold">Nova prova</h2>{staff.role==="owner"?<RecordCategoryForm/>:<p className="text-sm">A criação de provas é exclusiva da administração.</p>}</section>{definitions.map(d=><details className="card p-4" key={d.id}><summary className="cursor-pointer font-semibold">{d.title}<span className="ml-2 text-xs font-normal text-ink-500">{d.active?"Ativa":"Arquivada"}</span></summary><div className="mt-4">{staff.role==="owner"?<RecordCategoryForm definition={d}/>:<p className="text-sm">{d.description}</p>}</div></details>)}</>:<><RecordDivisionQueue/><RecordResults divisionFilter={division} filterBase="/admin/recordes"/></>}
 </div>;
}
