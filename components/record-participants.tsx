import Link from "next/link";
import {BadgeCheck} from "lucide-react";
import {displayName} from "@/lib/streak";
import {formatRecord,type RecordDefinition} from "@/lib/record-categories";
import {recordDateLabel} from "@/lib/record-date";
import {RecordEdit} from "./record-edit";

type Participant={id:string;client_id:string;name:string;value:number;performed_on?:string|null;position:number;holdsRecord:boolean;admin?:boolean};
export function RecordParticipants({rows,definition,editable=false}:{rows:Participant[];definition:RecordDefinition;editable?:boolean}){
 if(!rows.length)return null;
 return <section className="mt-4 border-t border-ink-900/10 pt-3 dark:border-white/10" aria-label={`Outros resultados de ${definition.title}`}>
  <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Outros resultados aprovados</h4>
  <ol className="mt-2 divide-y divide-ink-900/5 dark:divide-white/5">{rows.map(row=><li key={row.id} className="py-3">
   <div className="flex items-start gap-2"><span className="mt-0.5 w-5 shrink-0 text-xs tabular-nums text-ink-500">{row.position}.</span><div className="min-w-0 flex-1"><Link href={`${row.admin?"/admin/clientes":"/app/leaderboard/atleta"}/${row.client_id}`} className="inline-flex min-h-8 max-w-full items-center text-sm font-medium underline decoration-gold-500/30 underline-offset-4">{displayName(row.name)}</Link><p className="text-xs text-ink-500">{recordDateLabel(row.performed_on)}</p>{row.holdsRecord&&<p className="mt-1 inline-flex items-center gap-1 text-xs text-gold-700 dark:text-gold-300"><BadgeCheck size={12} aria-hidden="true"/>Recorde partilhado</p>}</div><span className="mt-1 shrink-0 text-right text-sm font-semibold tabular-nums">{formatRecord(row.value,definition)}</span></div>
   {editable&&row.admin&&<RecordEdit key={`${row.id}-${row.value}-${row.performed_on}`} id={row.id} value={row.value} performedOn={row.performed_on??null} definition={definition}/>}
  </li>)}</ol>
 </section>;
}
