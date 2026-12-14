import Link from "next/link";
import {requireStaff} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import {recordDefinitions} from "@/lib/record-definitions";
import {formatRecord} from "@/lib/record-categories";
import {recordDateLabel} from "@/lib/record-date";
import {divisionLabels} from "@/lib/record-divisions";
import {RecordEdit} from "./record-edit";
import {RecordDivisionConfirm} from "./record-division-confirm";

const PAGE_SIZE=25;
type Filters={cliente?:string;prova?:string;mes?:string;page?:string};

// Staff management is intentionally independent of the public record board and its visibility filters.
export async function RecordAdminResults({filters}:{filters:Filters}){
 const staff=await requireStaff();const db=createAdminClient() as any;
 const trainerIds=staff.role==="owner"?null:await getAccessibleTrainerIds();
 const definitions=await recordDefinitions();const clients:any[]=[];
 for(let offset=0;;offset+=1000){
  let query=db.from("profiles").select("id,full_name,record_division,leaderboard_opt_out").eq("role","client");
  if(trainerIds)query=query.in("trainer_id",trainerIds);
  const {data,error}=await query.order("full_name").order("id").range(offset,offset+999);
  if(error)return <p role="alert" className="card p-4">Não foi possível carregar os clientes. Atualiza a página para tentar novamente.</p>;
  clients.push(...(data??[]));if(!data||data.length<1000)break;
 }
 const selectedClient=filters.cliente?clients.find(client=>client.id===filters.cliente):null;
 const selectedDefinition=filters.prova?definitions.find(definition=>definition.id===filters.prova):null;
 if(filters.cliente&&!selectedClient)return <p role="alert">Cliente indisponível neste acesso.</p>;
 if(filters.prova&&!selectedDefinition)return <p role="alert">Prova indisponível.</p>;
 const validMonth=!filters.mes||/^\d{4}-(0[1-9]|1[0-2])$/.test(filters.mes);
 if(!validMonth)return <p role="alert">Seleciona um mês válido.</p>;
 const monthStart=filters.mes?filters.mes+"-01":null;
 const nextMonth=monthStart?new Date(Date.UTC(Number(filters.mes!.slice(0,4)),Number(filters.mes!.slice(5,7)),1)).toISOString().slice(0,10):null;
 let page=Math.max(1,Math.floor(Number(filters.page))||1);
 function resultQuery(){
  let query=db.from("leap_records").select("id,client_id,category,value,performed_on,period,division,created_at",{count:"exact"}).eq("status","validated");
  query=query.in("client_id",selectedClient?[selectedClient.id]:clients.map(client=>client.id));
  if(selectedDefinition)query=query.eq("category",selectedDefinition.id);
  if(monthStart)query=query.gte("period",monthStart).lt("period",nextMonth);
  return query.order("created_at",{ascending:false}).order("id");
 }
 let result=clients.length?await resultQuery().range((page-1)*PAGE_SIZE,page*PAGE_SIZE-1):{data:[],count:0,error:null};
 if(result.error)return <p role="alert" className="card p-4">Não foi possível carregar os resultados. Atualiza a página para tentar novamente.</p>;
 const pages=Math.max(1,Math.ceil((result.count??0)/PAGE_SIZE));
 if(page>pages){page=pages;result=await resultQuery().range((page-1)*PAGE_SIZE,page*PAGE_SIZE-1);if(result.error)return <p role="alert">Não foi possível carregar os resultados. Atualiza a página.</p>;}
 const names=new Map(clients.map(client=>[client.id,client]));
 function href(target:number){const params=new URLSearchParams({tab:"gestao",page:String(target)});for(const field of ["cliente","prova","mes"] as const)if(filters[field])params.set(field,filters[field]!);return "/admin/recordes?"+params;}
 return <div className="space-y-4">
  <div><h2 className="text-lg font-semibold">Gerir resultados aprovados</h2><p className="mt-1 text-sm text-ink-500">Consulta e corrige resultados de qualquer mês, incluindo provas arquivadas e clientes com perfil oculto.</p></div>
  <form className="card space-y-3 p-4" method="get"><input type="hidden" name="tab" value="gestao"/>
   <label className="block text-sm">Cliente<select className="input mt-1 w-full" name="cliente" defaultValue={filters.cliente??""}><option value="">Todos os clientes</option>{clients.map(client=><option key={client.id} value={client.id}>{client.full_name??"Cliente"}</option>)}</select></label>
   <label className="block text-sm">Prova<select className="input mt-1 w-full" name="prova" defaultValue={filters.prova??""}><option value="">Todas as provas</option>{definitions.map(definition=><option key={definition.id} value={definition.id}>{definition.title}{definition.active?"":" · Arquivada"}</option>)}</select></label>
   <label className="block text-sm">Mês de realização<input className="input mt-1 w-full" type="month" name="mes" defaultValue={filters.mes??""}/></label>
   <button className="btn-primary text-sm">Aplicar filtros</button>
  </form>
  {selectedClient&&<details className="card p-4"><summary className="min-h-8 cursor-pointer text-sm font-semibold">Categoria nos próximos envios · {selectedClient.full_name??"Cliente"}</summary><div className="mt-3"><RecordDivisionConfirm key={`${selectedClient.id}-${selectedClient.record_division}`} id={selectedClient.id} client division={selectedClient.record_division??null}/></div></details>}
  <p className="text-xs text-ink-500">{result.count??0} {(result.count??0)===1?"resultado aprovado":"resultados aprovados"}</p>
  {(result.data??[]).map((record:any)=>{const definition=definitions.find(item=>item.id===record.category);const client=names.get(record.client_id);return <section className="card p-4" key={record.id}>
   <Link href={`/admin/clientes/${record.client_id}`} className="text-sm font-semibold underline">{client?.full_name??"Cliente"}</Link>
   {client?.leaderboard_opt_out&&<p className="mt-1 text-xs text-ink-500">Perfil oculto no ranking</p>}
   <p className="mt-2 text-sm">{definition?.title??"Prova"}{definition&&!definition.active?" · Arquivada":""}</p>
   <p className="mt-1 font-semibold">{definition?formatRecord(record.value,definition):String(record.value)}</p>
   <p className="mt-1 text-xs text-ink-500">{recordDateLabel(record.performed_on)}{record.division?` · ${divisionLabels[record.division as keyof typeof divisionLabels]}`:""}</p>
   {definition&&<RecordEdit key={`${record.id}-${record.value}-${record.performed_on}`} id={record.id} value={record.value} performedOn={record.performed_on??null} definition={definition}/>}
   {definition?.division_mode==="gendered"&&<details className="mt-3 border-t border-ink-900/10 pt-2 dark:border-white/10"><summary className="min-h-8 cursor-pointer text-xs font-medium">Corrigir categoria deste resultado</summary><div className="mt-2"><RecordDivisionConfirm key={`${record.id}-${record.division}`} id={record.id} correction division={record.division??null}/></div></details>}
  </section>})}
  {!result.data?.length&&<p className="card p-4 text-sm">Não há resultados aprovados com estes filtros.</p>}
  {pages>1&&<nav aria-label="Páginas dos resultados" className="flex items-center justify-between gap-3 text-sm">{page>1?<Link className="btn-outline text-xs" href={href(page-1)}>← Anterior</Link>:<span/>}<span>{page} de {pages}</span>{page<pages?<Link className="btn-outline text-xs" href={href(page+1)}>Seguinte →</Link>:<span/>}</nav>}
 </div>;
}
