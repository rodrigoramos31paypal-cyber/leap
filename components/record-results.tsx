import Link from "next/link";
import { Trophy, BadgeCheck } from "lucide-react";
import {recordLabels,recordValue,visibleRecords} from "@/lib/records";

const headings: Record<string, { title: string; caption: string }> = {
 plank: {title:"Prancha",caption:"Maior duração contínua"},
 run1: {title:"1 km",caption:"Passadeira · inclinação 1%"},
 run5: {title:"5 km",caption:"Corrida no exterior"},
 steps: {title:"Passos no mês",caption:"Maior total mensal aprovado"},
};
export async function RecordResults({clientId}:{clientId?:string}) {
 const all=await visibleRecords();
 const month=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date()).slice(0,7)+"-01";
 const results=Object.keys(recordLabels).flatMap(category=>{
  const sorted=all.filter((r:any)=>r.category===category&&(category!=="steps"||r.period===month)).sort((a:any,b:any)=>(category==="run1"||category==="run5"?a.value-b.value:b.value-a.value)||a.decided_at.localeCompare(b.decided_at)||a.id.localeCompare(b.id));
  const own=clientId?sorted.find((r:any)=>r.client_id===clientId):sorted[0];
  return own?[{category,own,best:sorted[0].value,shared:sorted.some((r:any)=>r.value===own.value&&r.client_id!==own.client_id)}]:[];
 });
 if(!results.length)return <p className="text-sm text-ink-500">{clientId?"Ainda sem resultados aprovados.":"Ainda não há recordes aprovados. Envia o teu primeiro resultado."}</p>;
 return <div className="space-y-3">
  {!clientId&&<div className="flex items-center justify-between gap-3 text-xs text-ink-500"><h2 className="font-medium uppercase tracking-wide">Recordes do estúdio</h2><span>{results.length} {results.length===1?"resultado aprovado":"resultados aprovados"}</span></div>}
  {results.map(({category,own,best,shared})=>{
   const name=own.name.trim().split(/\s+/);const label=name[0]+(name.length>1?` ${name.at(-1)?.[0]}.`:"");const record=own.value===best;
   return <section className="card p-4" key={category}>
    <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold leading-snug">{headings[category].title}</h3><p className="mt-0.5 text-xs text-ink-500">{headings[category].caption}</p></div><Trophy size={18} aria-hidden="true" className="mt-1 shrink-0 text-gold-600 dark:text-gold-400"/></div>
    <p className="my-3 text-xl font-semibold tracking-tight text-gold-700 dark:text-gold-300">{recordValue(category,own.value)}</p>
    <div className="flex items-center gap-2.5 border-t border-ink-900/5 pt-3 dark:border-white/5"><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-900/5 text-xs text-ink-500 dark:bg-white/10">{name[0]?.[0]}{name.length>1?name.at(-1)?.[0]:""}</span><div className="min-w-0"><Link className="text-sm font-medium underline decoration-gold-500/40 underline-offset-4" href={`/app/leaderboard/atleta/${own.client_id}`}>{label}</Link><p className="mt-0.5 text-xs text-ink-500">{category==="steps"?"Mês atual":new Date(own.period+"T12:00:00Z").toLocaleDateString("pt-PT")} · {record?"Recorde LEAP":"Melhor marca pessoal"}{shared?" · marca partilhada":""}</p></div><BadgeCheck size={17} aria-label="Aprovado pelo PT" className="ml-auto shrink-0 text-ink-500"/></div>
   </section>;
  })}
 </div>;
}
