import Link from "next/link";
import {redirect} from "next/navigation";
import {Gift} from "lucide-react";
import {createAdminClient,getAuthUser,getCurrentProfile} from "@/lib/supabase/server";
import {getActiveTrainersPublic,getTrainerForClient} from "@/lib/trainer";
import {PackGiftForm} from "@/components/pack-gift-form";
import {eur} from "@/lib/utils";
export const dynamic="force-dynamic";
export const metadata={title:"Oferece saúde · LEAP",robots:{index:false,follow:false}};
export default async function GiftPage(){
 const profile=await getCurrentProfile();if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)redirect("/login");
 const [active,ownTrainer,buyer]=await Promise.all([getActiveTrainersPublic(),getTrainerForClient(profile.id),getAuthUser()]);const trainerId=ownTrainer??active[0]?.id;
 if(!buyer||buyer.id!==profile.id||!buyer.email)redirect("/login");
 const db=createAdminClient() as any;
 const [{data:packs},{data:gifts}]=await Promise.all([
  trainerId?db.from("packs").select("id,name,sessions,price_cents,session_type,validity_days").eq("trainer_id",trainerId).eq("active",true).gt("price_cents",0).order("sort_order"):Promise.resolve({data:[]}),
  db.from("purchases").select("id,status,amount_cents,pack_snapshot").eq("gift_buyer_id",profile.id).order("created_at",{ascending:false}).limit(30),
 ]);
 return <div className="mx-auto max-w-xl space-y-5"><Link href="/app/loja" className="text-sm text-gold-700 dark:text-gold-300">← Loja</Link><header><Gift className="mb-2 text-gold-600" size={28}/><h1 className="font-display text-3xl font-bold">Oferece saúde</h1><p className="mt-2 text-sm text-ink-500">Um presente para ganhar força, energia e tempo para cuidar de si.</p></header><PackGiftForm packs={packs??[]} buyerEmail={buyer.email}/><section className="space-y-3"><h2 className="font-semibold">As tuas ofertas</h2>{(gifts??[]).map((g:any)=><Link key={g.id} href={`/app/oferecer/${g.id}`} className="card flex items-center justify-between gap-3 p-4"><div><p className="text-sm font-semibold">Para {g.pack_snapshot?.gift_recipient_name??"o destinatário"}</p><p className="mt-1 text-xs text-ink-500">{g.pack_snapshot?.name} · {g.status==="confirmed"?"Pagamento confirmado":g.status==="cancelled"?"Cancelada":g.status==="rejected"?"Não confirmada":"Aguarda pagamento"}</p></div><span className="shrink-0 text-sm font-semibold text-gold-700 dark:text-gold-300">{eur(g.amount_cents)} →</span></Link>)}{!gifts?.length&&<p className="text-sm text-ink-500">As ofertas que preparares ficam aqui.</p>}</section></div>;
}
