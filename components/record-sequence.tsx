"use client";
import {recordDateLabel} from "@/lib/record-date";
import {RecordDivisionConfirm} from "./record-division-confirm";
import {divisionLabels} from "@/lib/record-divisions";
import Link from "next/link";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {RecordReview} from "./record-review";
export type RecordQueueItem={id:string;clientId:string;name:string;label:string;value:string;period:string;performedOn?:string|null;division?:"male"|"female"|null;needsDivision?:boolean;canCorrectDivision?:boolean};
export function RecordSequence({items}:{items:RecordQueueItem[]}){
 const router=useRouter();const [done,setDone]=useState(new Set<string>());const [selected,setSelected]=useState<string|null>(null);
 const remaining=items.filter(item=>!done.has(item.id));const index=Math.max(0,remaining.findIndex(item=>item.id===selected));const current=remaining[index];
 if(!current)return <p className="card p-4 text-sm">Não há recordes por validar.</p>;
 return <section className="card p-4"><div className="mb-3 flex items-center justify-between gap-2 text-xs"><span className="text-gold-600 dark:text-gold-300">{index+1} de {remaining.length} por validar</span><span className="text-ink-500">Recordes</span></div><Link href={`/admin/clientes/${current.clientId}`} className="font-semibold underline">{current.name}</Link><p className="mt-2 text-sm">{current.label} · {current.value}</p><p className="text-xs text-ink-500">{recordDateLabel(current.performedOn)}</p>
 {current.division&&<p className="mt-2 text-xs text-gold-600">{divisionLabels[current.division]}</p>}{current.canCorrectDivision&&current.division&&<details className="mt-3"><summary className="min-h-8 cursor-pointer text-xs">Corrigir categoria</summary><RecordDivisionConfirm key={`${current.id}-${current.division}`} id={current.id} correction division={current.division}/></details>}{current.needsDivision&&<div className="mt-3"><RecordDivisionConfirm id={current.id}/></div>}
 <RecordReview classificationRequired={current.needsDivision} key={current.id} id={current.id} onDecided={()=>{setDone(previous=>new Set([...previous,current.id]));setSelected(null);router.refresh();}}/>
 {remaining.length>1&&<div className="mt-3 flex justify-between border-t border-ink-900/10 pt-2 text-xs dark:border-white/10"><button className="min-h-11 disabled:opacity-30" disabled={index===0} onClick={()=>setSelected(remaining[index-1].id)}>← Anterior</button><button className="min-h-11 disabled:opacity-30" disabled={index===remaining.length-1} onClick={()=>setSelected(remaining[index+1].id)}>Seguinte →</button></div>}
 </section>;
}
