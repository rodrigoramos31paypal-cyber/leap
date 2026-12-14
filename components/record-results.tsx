import {recordDateLabel} from "@/lib/record-date";
import {RecordEdit} from "@/components/record-edit";
import {RecordParticipants} from "@/components/record-participants";
import {recordParticipants} from "@/lib/record-participants";
import {divisionLabels} from "@/lib/record-divisions";
import Link from "next/link";
import { BadgeCheck, Medal } from "lucide-react";
import {visibleRecords,ownApprovedRecords} from "@/lib/records";
import {recordDefinitions} from "@/lib/record-definitions";
import {formatRecord,bestRecordRows} from "@/lib/record-categories";
import {profileRecordResults,type ProfileRecord} from "@/lib/record-profile";
import {periodLabel} from "@/lib/ranking-periods";

export async function RecordResults({clientId,compact=false,divisionFilter,filterBase="/app/recordes",categoryId,includeOwn=false,profileSection="current"}:{clientId?:string;compact?:boolean;divisionFilter?:string;filterBase?:string;categoryId?:string;includeOwn?:boolean;profileSection?:"current"|"personal"}) {
 let data;
 try{
  data=await Promise.all([visibleRecords(),recordDefinitions(),includeOwn&&clientId&&(!compact||profileSection==="personal")?ownApprovedRecords(clientId):Promise.resolve([])]);
 }catch{
  return <p role="alert" className="text-sm text-ink-500">Não foi possível carregar os resultados. Atualiza a página para tentar novamente.</p>;
 }
 const [visible,definitions,personal]=data;
 const month=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date()).slice(0,7)+"-01";
 if(compact&&clientId){
  const profile=profileRecordResults(visible,personal,definitions,month,clientId);
  if(profileSection==="current")return profile.current.length?<div className="space-y-3">{profile.current.map(result=><CurrentProfileRecord key={`${result.definition.id}-${result.division}`} result={result}/>)}</div>:null;
  if(!profile.personal.length)return null;
  const proofCount=new Set(profile.personal.map(result=>result.definition.id)).size;
  return <details className="card p-4"><summary className="min-h-8 cursor-pointer text-sm font-semibold">Melhores resultados pessoais<span className="float-right ml-2 text-xs font-normal text-ink-500">{proofCount} {proofCount===1?"prova":"provas"}</span></summary>
   <ul className="mt-2 divide-y divide-ink-900/10 dark:divide-white/10">{profile.personal.map(result=><PersonalProfileRecord key={`${result.definition.id}-${result.division}-${result.period??"all"}`} result={result}/>)}</ul>
  </details>;
 }
 const eligible=new Set(visible.map((row:any)=>row.id));
 const all=[...visible,...personal.filter((row:any)=>!eligible.has(row.id))];
 const results=definitions.filter(d=>d.active&&(!categoryId||d.id===categoryId)).flatMap(definition=>{
  return (definition.division_mode==="gendered"?["male","female"]:["general"]).flatMap(division=>{
  if(!clientId&&["male","female"].includes(divisionFilter??"")&&division!==divisionFilter)return [];
  const category=definition.id;const sorted=bestRecordRows<any>(all,definition,month,division);
  const own=clientId?sorted.find((r:any)=>r.client_id===clientId):sorted[0];
  return own?[{category,definition,division,own,best:sorted[0].value,shared:sorted.some((r:any)=>r.value===own.value&&r.client_id!==own.client_id),participants:!clientId?recordParticipants<any>(all,definition,month,division).filter(r=>r.client_id!==own.client_id):[]}]:[];
 });});
 if(!results.length&&clientId)return <p className="text-sm text-ink-500">{clientId?"Ainda sem resultados classificados.":"Ainda não há recordes aprovados. Envia o teu primeiro resultado."}</p>;
 return <div className="space-y-3">
  {categoryId&&definitions.filter(d=>d.id===categoryId).map(d=><div key={d.id} className="space-y-1"><p className="text-sm leading-relaxed text-ink-500">{d.description}</p><p className="text-xs text-ink-500">{d.monthly?"Mês atual":"Recorde de sempre"} · {d.direction==="lower"?"Vence o menor resultado":"Vence o maior resultado"}</p></div>)}
  {!clientId&&!categoryId&&<nav aria-label="Categoria dos recordes" className="flex gap-1 rounded-xl border border-ink-900/10 p-1 dark:border-white/10">{[["all","Todos"],["male","Masculino"],["female","Feminino"]].map(([value,label])=><Link aria-current={(divisionFilter??"all")===value?"page":undefined} key={value} href={`${filterBase}?division=${value}`} className={`min-w-0 flex-1 rounded-lg px-2 py-2 text-center text-xs ${(divisionFilter??"all")===value?"bg-ink-900/5 font-semibold dark:bg-white/5":"text-ink-500"}`}>{label}</Link>)}</nav>}
  {!results.length&&!clientId&&<p className="text-sm text-ink-500">Ainda não há recordes aprovados nesta categoria.</p>}
  {!clientId&&!categoryId&&<div className="flex items-center justify-between gap-3 text-xs text-ink-500"><h2 className="font-medium uppercase tracking-wide">Recordes do estúdio</h2><span>{results.length} {results.length===1?"recorde atual":"recordes atuais"}</span></div>}
  {results.map(({category,definition,division,own,best,shared,participants})=>{
   const name=own.name.trim().split(/\s+/);const label=name[0]+(name.length>1?` ${name.at(-1)?.[0]}.`:"");const record=own.value===best&&eligible.has(own.id);
   return <section className="card p-4" key={`${category}-${division}`}>
    <div className="flex items-start justify-between gap-3">{categoryId?<h3 className="text-xs font-semibold text-ink-500">Recorde atual</h3>:<div className="min-w-0"><h3 className="text-lg font-semibold leading-snug">{definition.title}</h3>{definition.description.length<=180?<p className="mt-1 text-xs leading-relaxed text-ink-500">{definition.description}</p>:<details className="mt-1"><summary className="min-h-8 cursor-pointer text-xs text-gold-700 dark:text-gold-300">Como funciona esta prova?</summary><p className="mt-1 text-xs leading-relaxed text-ink-500">{definition.description}</p></details>}<p className="mt-1 text-xs text-ink-500">{definition.monthly?"Mês atual":"Recorde de sempre"} · {definition.direction==="lower"?"Vence o menor resultado":"Vence o maior resultado"}</p></div>}<span className="shrink-0 rounded-full bg-gold-400/10 px-2 py-1 text-[10px] text-gold-700 dark:text-gold-300">{divisionLabels[division as keyof typeof divisionLabels]??"Geral"}</span></div>
    <p className="my-3 text-xl font-semibold tracking-tight text-gold-700 dark:text-gold-300">{formatRecord(own.value,definition)}</p>
    <div className="flex items-center gap-2.5 border-t border-ink-900/5 pt-3 dark:border-white/5"><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-900/5 text-xs text-ink-500 dark:bg-white/10">{name[0]?.[0]}{name.length>1?name.at(-1)?.[0]:""}</span><div className="min-w-0"><Link className="text-sm font-medium underline decoration-gold-500/40 underline-offset-4" href={`${(own as any).admin?"/admin/clientes":"/app/leaderboard/atleta"}/${own.client_id}`}>{label}</Link><p className="mt-0.5 text-xs text-ink-500">{recordDateLabel(own.performed_on)} · {record?"Recorde LEAP":"Melhor marca pessoal"}{shared?" · marca partilhada":""}</p></div><BadgeCheck size={17} aria-label="Aprovado pelo PT" className="ml-auto shrink-0 text-ink-500"/></div>
    {filterBase==="/admin/recordes"&&own.admin&&<RecordEdit key={`${own.id}-${own.value}-${own.performed_on}`} id={own.id} value={own.value} performedOn={own.performed_on??null} definition={definition}/>}
    <RecordParticipants rows={participants} definition={definition} editable={filterBase==="/admin/recordes"}/>
   </section>;
  })}
 </div>;
}

function CurrentProfileRecord({result}:{result:ProfileRecord}){
 const {definition,division,row,shared}=result;
 return <section className="flex items-start gap-3 border-b border-ink-900/5 pb-4 last:border-0 last:pb-0 dark:border-white/5">
  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-gold-400/20 bg-gold-400/10 text-gold-600 dark:text-gold-300"><Medal size={22} aria-hidden="true"/></span>
  <div className="min-w-0 flex-1">
   <h4 className="text-sm font-semibold leading-snug">{definition.title}</h4>
   <p className="mt-1 text-xs text-ink-500">{divisionLabels[division as keyof typeof divisionLabels]??"Geral"}{definition.monthly?` · ${periodLabel(row.period.slice(0,7))}`:""}</p>
   <p className="mt-2 text-xl font-semibold text-gold-700 dark:text-gold-300">{formatRecord(row.value,definition)}</p>
   <p className="mt-1 text-xs text-ink-500">{recordDateLabel(row.performed_on)}</p>
   <p className="mt-2 flex items-center gap-1 text-[10px] text-gold-700 dark:text-gold-300"><BadgeCheck size={12} aria-hidden="true"/>{shared?"Recorde atual partilhado":"Recorde atual"}</p>
  </div>
 </section>;
}

function PersonalProfileRecord({result}:{result:ProfileRecord}){
 const {definition,row,period}=result;
 return <li className="py-3">
  <div className="flex items-start justify-between gap-3">
   <div className="min-w-0">
    <h3 className="text-sm font-medium leading-snug">{definition.title}</h3>
    {period?<p className="mt-1 text-xs text-ink-500">{periodLabel(period.slice(0,7))}</p>:null}
   </div>
   <div className="shrink-0 text-right">
    <p className="text-sm font-semibold tabular-nums text-ink-900 dark:text-bone-50">{formatRecord(row.value,definition)}</p>
    <p className="mt-1 text-xs text-ink-500">{recordDateLabel(row.performed_on)}</p>
   </div>
  </div>
 </li>;
}
