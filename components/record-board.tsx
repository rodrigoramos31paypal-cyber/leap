import Link from "next/link";
import {ChevronRight,Medal} from "lucide-react";
import {visibleRecords} from "@/lib/records";
import {recordDefinitions} from "@/lib/record-definitions";
import {recordBoardGroups} from "@/lib/record-board";
import {formatRecord} from "@/lib/record-categories";
import {displayName} from "@/lib/streak";
export async function RecordBoard({divisionFilter,base="/app/recordes"}:{divisionFilter?:string;base?:string}){
 let data;
 try{
  data=await Promise.all([visibleRecords(),recordDefinitions()]);
 }catch{
  return <p role="alert" className="card p-4 text-sm text-ink-500">Não foi possível carregar os recordes. Atualiza a página para tentar novamente.</p>;
 }
 const [rows,definitions]=data;
 const month=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date()).slice(0,7)+"-01";
 const groups=recordBoardGroups(rows,definitions,month,divisionFilter);
 return <div className="space-y-3">
  <nav aria-label="Categoria dos recordes" className="flex gap-1 rounded-xl border border-ink-900/10 p-1 dark:border-white/10">{[["all","Todos"],["male","Masculino"],["female","Feminino"]].map(([value,label])=><Link aria-current={(divisionFilter??"all")===value?"page":undefined} key={value} href={`${base}?division=${value}`} className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-2 text-center text-xs ${(divisionFilter??"all")===value?"bg-ink-900/5 font-semibold dark:bg-white/5":"text-ink-500"}`}>{label}</Link>)}</nav>
  <h2 className="flex items-center gap-2 pt-1 text-xs font-medium uppercase tracking-wide text-gold-700 dark:text-gold-300"><Medal size={14} aria-hidden="true"/>Recordistas LEAP</h2>
  {groups.map(({definition,leaders})=><Link key={definition.id} href={`${base}?prova=${encodeURIComponent(definition.id)}${divisionFilter?`&division=${encodeURIComponent(divisionFilter)}`:""}`} className="card block bg-gradient-to-r from-gold-400/[0.04] to-transparent p-4 hover:border-gold-400/40" aria-label={`Ver resultados de ${definition.title}`}>
   <div className="mb-1 flex items-center justify-between gap-3"><h3 className="text-base font-semibold leading-snug">{definition.title}</h3><ChevronRight size={17} className="shrink-0 text-ink-500" aria-hidden="true"/></div>
   <div className="divide-y divide-gold-500/10">{leaders.map(({row,division})=><div key={`${division}-${row.client_id}`} className="grid min-h-11 grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-2 py-2">
    <span aria-hidden="true" className="grid size-7 place-items-center rounded-lg border border-gold-500/25 bg-gold-400/10 text-gold-700 dark:text-gold-300"><Medal size={17}/></span>
    <span className="min-w-0 break-words text-sm font-medium">{displayName(row.name)}</span>
    <strong className="text-right text-sm font-semibold tabular-nums text-gold-700 dark:text-gold-300">{formatRecord(row.value,definition)}</strong>
   </div>)}</div>
  </Link>)}
  {!groups.length&&<p className="card p-4 text-sm text-ink-500">Ainda não há recordes aprovados nesta categoria.</p>}
 </div>;
}
