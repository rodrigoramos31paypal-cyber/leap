import Link from "next/link";
import { Trophy, BadgeCheck } from "lucide-react";
import {visibleRecords} from "@/lib/records";
import {recordDefinitions} from "@/lib/record-definitions";
import {formatRecord,bestRecordRows} from "@/lib/record-categories";

export async function RecordResults({clientId}:{clientId?:string}) {
 const [all,definitions]=await Promise.all([visibleRecords(),recordDefinitions()]);
 const month=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date()).slice(0,7)+"-01";
 const results=definitions.filter(d=>d.active).flatMap(definition=>{
  const category=definition.id;const sorted=bestRecordRows<any>(all,definition,month);
  const own=clientId?sorted.find((r:any)=>r.client_id===clientId):sorted[0];
  return own?[{category,definition,own,best:sorted[0].value,shared:sorted.some((r:any)=>r.value===own.value&&r.client_id!==own.client_id)}]:[];
 });
 if(!results.length)return <p className="text-sm text-ink-500">{clientId?"Ainda sem resultados aprovados.":"Ainda não há recordes aprovados. Envia o teu primeiro resultado."}</p>;
 return <div className="space-y-3">
  {!clientId&&<div className="flex items-center justify-between gap-3 text-xs text-ink-500"><h2 className="font-medium uppercase tracking-wide">Recordes do estúdio</h2><span>{results.length} {results.length===1?"resultado aprovado":"resultados aprovados"}</span></div>}
  {results.map(({category,definition,own,best,shared})=>{
   const name=own.name.trim().split(/\s+/);const label=name[0]+(name.length>1?` ${name.at(-1)?.[0]}.`:"");const record=own.value===best;
   return <section className="card p-4" key={category}>
    <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold leading-snug">{definition.title}</h3><p className="mt-0.5 text-xs text-ink-500">{definition.direction==="lower"?"Menor resultado aprovado":"Maior resultado aprovado"}{definition.monthly?" · mês atual":""}</p></div><Trophy size={18} aria-hidden="true" className="mt-1 shrink-0 text-gold-600 dark:text-gold-400"/></div>
    <p className="my-3 text-xl font-semibold tracking-tight text-gold-700 dark:text-gold-300">{formatRecord(own.value,definition)}</p>
    <div className="flex items-center gap-2.5 border-t border-ink-900/5 pt-3 dark:border-white/5"><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-900/5 text-xs text-ink-500 dark:bg-white/10">{name[0]?.[0]}{name.length>1?name.at(-1)?.[0]:""}</span><div className="min-w-0"><Link className="text-sm font-medium underline decoration-gold-500/40 underline-offset-4" href={`${(own as any).admin?"/admin/clientes":"/app/leaderboard/atleta"}/${own.client_id}`}>{label}</Link><p className="mt-0.5 text-xs text-ink-500">{definition.monthly?"Mês atual":new Date(own.period+"T12:00:00Z").toLocaleDateString("pt-PT")} · {record?"Recorde LEAP":"Melhor marca pessoal"}{shared?" · marca partilhada":""}</p></div><BadgeCheck size={17} aria-label="Aprovado pelo PT" className="ml-auto shrink-0 text-ink-500"/></div>
   </section>;
  })}
 </div>;
}
