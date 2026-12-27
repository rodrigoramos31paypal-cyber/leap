import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient,getSessionUser} from "@/lib/supabase/server";
import {formatDateTime} from "@/lib/utils";
export default async function Requests(){
 const user=await getSessionUser();
 if(!user)redirect("/login");
 const db=await createClient();
 const {data,error}=await (db as any).from("store_product_interests").select("id,handled,created_at,product:store_products(name)").eq("client_id",user.id).order("handled").order("created_at",{ascending:false});
 const rows=data??[],open=rows.filter((r:any)=>!r.handled).length;
 return <div className="space-y-3"><Link href="/app/loja" className="text-sm">← Loja</Link><h1 className="text-2xl font-bold">Os meus pedidos</h1>
 {error?<p role="alert">Não foi possível consultar os pedidos.</p>:<>
 <div className="card p-4">{open} por responder · {rows.length-open} {rows.length-open===1?"tratado":"tratados"}
 <div className="mt-3 h-1 rounded bg-ink-500/20"><div className="h-full rounded bg-gold-400" style={{width:100*(rows.length-open)/(rows.length||1)+"%"}}/></div></div>
 {!rows.length&&<p>Ainda não pediste informações.</p>}
 {rows.map((r:any)=><div className="card p-4" key={r.id}><b>{r.product?.name??"Produto indisponível"}</b><p className="text-sm">{formatDateTime(r.created_at)} · {r.handled?"Tratado":"Por responder"}</p></div>)}</>}
 <Link href="/app/loja/suplementos" className="btn-outline">Ver produtos Prozis</Link></div>
}
