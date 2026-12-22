import {groupDb} from "@/lib/group-chat";
import {outstanding,when} from "@/lib/change-requests";
import {Decision} from "./decision";
export async function BookingRequests({staff=false,group,client,coach,dashboard=false}:{staff?:boolean;group?:string;client?:string;coach?:string;dashboard?:boolean}){
 const rows=(await outstanding()).filter((r:any)=>dashboard||(group?r.group_id===group:!r.group_id&&r.members[0]===client&&r.staff_id===coach));
 if(!rows.length)return null;
 const names=new Map<string,string>();
 if(dashboard){
  const {data}=await groupDb().from("profiles").select("id,full_name").in("id",rows.flatMap((r:any)=>r.members));
  for(const person of data??[]) names.set(person.id,person.full_name);
 }
 return <section className="max-h-[36dvh] shrink-0 space-y-2 overflow-y-auto">
 {dashboard&&<h2 className="font-bold">Reagendamentos pendentes · {rows.length}</h2>}
 {rows.map((r:any)=><article key={r.id} className="card space-y-2 border-gold-500/50 p-3 text-sm">
 <strong>{r.state==="counter"?"Alternativa proposta":"Pedido de reagendamento"}</strong>
 {dashboard&&<p>{r.members.map((id:string)=>names.get(id)).join(" · ")}</p>}
 <p>Atual · {when(r.original)}<br/>Proposta · <b>{when(r.proposed)}</b></p>
 <p className="text-xs">Responder até {when(r.expires_at)}. {r.group_id&&"A primeira resposta vale para o grupo."}</p>
 {dashboard&&<a className="text-gold-600" href={"/admin/mensagens?"+(r.group_id?"grupo="+r.group_id:"cliente="+r.members[0])}>Abrir conversa →</a>}
 <Decision id={r.id} staff={staff} turn={staff===(r.state==="counter")}/>
 </article>)}</section>
}
