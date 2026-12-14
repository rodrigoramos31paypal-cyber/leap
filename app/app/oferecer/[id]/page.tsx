import Link from "next/link";
import {notFound} from "next/navigation";
import {ownPackGift} from "@/lib/pack-gifts";
import {eur} from "@/lib/utils";
import {PaymentSteps} from "@/app/app/compras/[id]/manual/payment-steps";
import {GiftShare} from "@/components/pack-gift-share";
export const dynamic="force-dynamic";
export default async function GiftDetail({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))notFound();const gift=await ownPackGift(id);if(!gift)notFound();
 const purchase=gift.purchase;const pending=["pending_payment","awaiting_confirmation"].includes(purchase.status);const paid=purchase.status==="confirmed";const manual=gift.manual_delivery===true;
 const status=paid?(manual?(gift.delivered_at?(gift.claimed_at?"Oferta entregue · sessões na conta do destinatário":"Oferta entregue · aguarda a conta aprovada e os contactos do destinatário"):"Pagamento confirmado · pronta para oferecer"):(gift.claimed_at?"Sessões entregues na conta do destinatário":"Pagamento confirmado · oferta reservada para o destinatário")):pending?"A aguardar confirmação do pagamento":purchase.status==="cancelled"?"Oferta cancelada":"Oferta não confirmada";
 return <div className="mx-auto max-w-xl space-y-5">
  <Link href="/app/oferecer" className="text-sm text-gold-700 dark:text-gold-300">← As tuas ofertas</Link><h1 className="font-display text-2xl font-bold">Uma oferta para {gift.recipient_name}</h1>
  <section className="card space-y-3 p-5"><h2 className="font-semibold">{purchase.pack_snapshot?.name}</h2><p className="text-xl font-bold text-gold-700 dark:text-gold-300">{purchase.sessions_total} sessões · {eur(purchase.amount_cents)}</p><p className="break-words text-sm">{gift.recipient_email} · {gift.recipient_phone}</p>{gift.message&&<p className="text-sm italic">“{gift.message}”</p>}<p role="status" className="text-sm font-semibold">{status}</p></section>
  {pending&&<PaymentSteps amountCents={purchase.amount_cents} reference={`LEAP-${id.slice(0,6).toUpperCase()}`} ptPhone={process.env.NEXT_PUBLIC_PT_MBWAY_PHONE??"912 478 768"} trainerName="estúdio" method={purchase.payment_method==="manual_revolut"?"revolut":"mbway"}/>}
  <p className="text-sm text-ink-500">{manual?"Depois do pagamento confirmado, recebes o vale por e-mail e podes descarregá-lo aqui. As sessões só são libertadas quando confirmares que já entregaste a oferta.":"Depois do pagamento confirmado, a pessoa entra ou cria conta com o e-mail e telefone indicados e confirma o e-mail. As sessões são associadas automaticamente quando a conta estiver aprovada."} A conta do destinatário tem de estar aprovada e usar os contactos indicados. Se estiverem errados, fala com o estúdio.</p>
  {paid&&<GiftShare key={`${id}-${gift.delivered_at??"pending"}`} id={id} name={gift.recipient_name} email={gift.recipient_email} phone={gift.recipient_phone} sessions={purchase.sessions_total} manualDelivery={manual} delivered={!!gift.delivered_at}/>}
 </div>;
}
