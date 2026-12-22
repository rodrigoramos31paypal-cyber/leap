import Link from "next/link";
import { requireOwner } from "@/lib/authz";
import { createAdminClient } from "@/lib/supabase/server";
import { Pagination } from "@/components/pagination";
import { OrderCard } from "./nutricao/order-card";

const base="/admin/pagamentos";
const kinds={todos:"Todos",packs:"Packs",ofertas:"Ofertas",leap:"LEAP+"};
const tabs={pendentes:"Pendentes",confirmados:"Confirmados",rejeitados:"Outros",arquivo:"Arquivo"};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type Search={tab?:string;tipo?:string;q?:string;client?:string;pedido?:string;page?:string};
export async function OwnerList({search,trainers,renderPurchase}:{search:Search;trainers:string[];renderPurchase:(p:any)=>React.ReactNode}){
  const actor=await requireOwner();
  const tab=Object.keys(tabs).find(x=>x===search.tab)??"pendentes";
  const tipo=Object.keys(kinds).find(x=>x===search.tipo)??"todos";
  const q=(search.q??"").trim().slice(0,120).replace(/^NL[–—]/i,"NL-");
  const page=Math.min(100000,Math.max(1,Math.floor(Number(search.page))||1));
  const {client,pedido}=search;
  if((client&&!uuid.test(client))||(pedido&&!uuid.test(pedido))) return <Link href={base}>Referência inválida · Voltar aos pagamentos</Link>;
  const {data,error}=await (createAdminClient() as any).rpc("owner_payment_list",{
    p_actor:actor.id,p_trainers:trainers,p_tab:client?"cliente":tab,p_kind:tab==="arquivo"?"leap":tipo,p_query:q,
    p_client:client||null,p_order:pedido||null,p_page:pedido?1:page
  });
  const params={tab,tipo,...(q?{q}:{}),...(client?{client}:{})};
  const href=(values:Record<string,string>)=>base+"?"+new URLSearchParams({...params,...values});
  const rows=data?.rows??[];
  const direct=!!(pedido||client);
  return <div className="mx-auto max-w-xl space-y-4 pb-4">
    {direct&&<Link href={base} className="inline-flex min-h-11 items-center text-sm">← Todos os pagamentos</Link>}
    <h1 className="font-display text-2xl font-bold tracking-tight">{pedido?"Pedido LEAP+":client?"Pagamentos do cliente":"Pagamentos"}</h1>
    {!direct&&<>
      <form action={base} className="flex items-center gap-2">
        <input type="hidden" name="tab" value={tab}/><input type="hidden" name="tipo" value={tipo}/>
        <input key={q} className="input min-h-11 min-w-0 flex-1" type="search" name="q" maxLength={120} defaultValue={q} placeholder="Procurar cliente ou referência" aria-label="Procurar cliente ou referência"/>
        <button className="btn-outline min-h-11 text-sm">Procurar</button>
      </form>
      {q&&<Link className="text-sm underline" href={href({q:""})}>Limpar pesquisa</Link>}
      <nav aria-label="Estado do pagamento" className="v2-segment flex text-xs sm:text-sm">
        {Object.entries(tabs).map(([id,label])=><Link key={id} href={href({tab:id})} data-active={id===tab} aria-current={id===tab?"page":undefined} className="v2-seg-item flex min-h-11 flex-1 items-center justify-center gap-1 font-semibold">{label}{id==="pendentes"&&data&&<span className="text-gold-700 dark:text-gold-300">{data.pending}</span>}</Link>)}
      </nav>
    </>}
    {!pedido&&tab!=="arquivo"&&<nav aria-label="Tipo de compra" className="flex flex-wrap gap-2">
      {Object.entries(kinds).map(([id,label])=><Link key={id} href={href({tipo:id})} aria-current={tipo===id?"page":undefined} className={"inline-flex min-h-10 items-center rounded-full border px-3 text-sm "+(tipo===id?"border-gold-500 bg-gold-500/10 text-gold-700 dark:text-gold-300":"border-ink-500/30")}>{label}</Link>)}
    </nav>}
    {error||!data?<p role="alert">Não foi possível consultar os pagamentos.</p>:rows.length===0?
      <p className="card p-4 text-sm">{pedido?"Pedido indisponível.":"Sem pagamentos para estes filtros."}</p>:
      <ul className="space-y-3">{rows.map((row:any)=>row.kind==="leap"?<li key={"leap-"+row.id}><OrderCard order={row}/></li>:renderPurchase(row))}</ul>}
    {!pedido&&data&&<Pagination page={page} pageSize={10} total={data.total} baseHref={base} extraParams={params}/>}
    <Link href={base+"/nutricao?report=stripe"} className="flex min-h-11 items-center justify-between border-t border-ink-500/20 text-sm">Relatório da Stripe <span>›</span></Link>
  </div>;
}
