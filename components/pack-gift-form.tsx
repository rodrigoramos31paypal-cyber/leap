"use client";
import {useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {Gift} from "lucide-react";
import {createPackGift} from "@/app/app/oferecer/actions";
import {eur} from "@/lib/utils";
import {giftPriceCents,giftRecipientIsBuyer,selfGiftMessage} from "@/lib/pack-gifts-input";
export type GiftPack={id:string;name:string;sessions:number;price_cents:number;session_type:string;validity_days:number|null};
export function PackGiftForm({packs,buyerEmail}:{packs:GiftPack[];buyerEmail:string}){
 const router=useRouter();const request=useRef<string|null>(null);const [packId,setPackId]=useState(packs[0]?.id??"");const [review,setReview]=useState<FormData|null>(null);const [draft,setDraft]=useState<FormData|null>(null);const [feedback,setFeedback]=useState("");const [pending,start]=useTransition();const pack=packs.find(p=>p.id===packId);
 if(!pack)return <p className="card p-5 text-sm">Não há packs disponíveis para oferecer neste momento.</p>;
 return <section className="card space-y-4 p-4">
  <div className="flex items-center gap-2 text-gold-700 dark:text-gold-300"><Gift size={20}/><h2 className="font-semibold">{review?"Confirma a tua oferta":"Prepara a tua oferta"}</h2></div>
  <p className="rounded-xl bg-gold-400/10 px-3 py-2 text-sm text-gold-700 dark:text-gold-300">Vantagem cliente LEAP: <strong>10% de desconto</strong> para ofereceres a outra pessoa.</p>
  {!review?<form className="space-y-4" onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);if(giftRecipientIsBuyer(String(data.get("recipient_email")??""),buyerEmail)){setFeedback(selfGiftMessage);event.currentTarget.querySelector<HTMLInputElement>('[name="recipient_email"]')?.focus();return;}request.current??=crypto.randomUUID();data.set("pack",packId);data.set("request",request.current);setDraft(data);setReview(data);setFeedback("");}}>
   <label className="block text-sm">Pack de treino<select className="input mt-1 w-full" style={{fontSize:16}} required value={packId} onChange={event=>{request.current=null;setPackId(event.target.value);}}>{packs.map(p=><option key={p.id} value={p.id}>{p.name} · {eur(giftPriceCents(p.price_cents))} (−10%)</option>)}</select></label>
   <p className="text-sm"><del className="mr-2 text-ink-500">{eur(pack.price_cents)}</del><strong>{eur(giftPriceCents(pack.price_cents))}</strong></p>
   <p className="text-sm text-ink-500">{pack.sessions} sessões · {pack.session_type==="individual"?"Individual":pack.session_type==="tripla"?"Em trio":"Em dupla"}</p>
   <fieldset className="space-y-3"><legend className="mb-2 text-sm font-semibold">Quem vai receber?</legend>
    <label className="block text-sm">Nome<input name="recipient_name" className="input mt-1 w-full" style={{fontSize:16}} required minLength={2} maxLength={100} autoComplete="off" defaultValue={String(draft?.get("recipient_name")??"")}/></label>
    <label className="block text-sm">E-mail de quem recebe<input name="recipient_email" type="email" className="input mt-1 w-full" style={{fontSize:16}} required maxLength={254} autoComplete="off" defaultValue={String(draft?.get("recipient_email")??"")} onChange={()=>setFeedback("")}/><span className="mt-1 block text-xs text-ink-500">Usa o e-mail do destinatário, diferente do teu.</span></label>
    <label className="block text-sm">Telefone<input name="recipient_phone" type="tel" className="input mt-1 w-full" style={{fontSize:16}} required minLength={9} maxLength={20} autoComplete="off" defaultValue={String(draft?.get("recipient_phone")??"")}/></label>
    <p className="text-xs text-ink-500">A pessoa deve entrar ou criar conta com este e-mail e telefone. As sessões ficam na conta dela após a confirmação do pagamento e dos dados. Novas contas mantêm a aprovação pelo estúdio.</p>
   </fieldset>
   <label className="block text-sm">Mensagem para acompanhar a oferta<textarea name="message" className="input mt-1 w-full" maxLength={500} placeholder="Uma surpresa para cuidares de ti!" defaultValue={String(draft?.get("message")??"")}/></label>
   <label className="block text-sm">Pagamento<select name="method" className="input mt-1 w-full" defaultValue={String(draft?.get("method")??"manual_mbway")}><option value="manual_mbway">MB WAY</option><option value="manual_revolut">Revolut</option></select></label>
   <button className="btn-primary w-full">Rever oferta · {eur(giftPriceCents(pack.price_cents))}</button>
  </form>:<div className="space-y-4">
   <div><p className="font-semibold">{pack.name}</p><p className="text-sm text-ink-500">{pack.sessions} sessões · <del>{eur(pack.price_cents)}</del> · <strong>{eur(giftPriceCents(pack.price_cents))}</strong></p></div>
   <div className="space-y-1 break-words text-sm"><p>Para <strong>{String(review.get("recipient_name"))}</strong></p><p>{String(review.get("recipient_email"))}</p><p>{String(review.get("recipient_phone"))}</p></div>
   <p className="text-xs text-ink-500">Confirma os contactos: são usados para associar a oferta à conta certa. As sessões não entram no teu saldo.</p>
   <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={pending} onClick={()=>start(async()=>{try{const result=await createPackGift(review);if(result.error){setFeedback(result.error);return;}if(result.href)router.push(result.href);}catch{setFeedback("Não foi possível preparar a oferta. Tenta novamente.");}})}>{pending?"A preparar…":"Continuar para pagamento"}</button><button type="button" className="btn-outline" disabled={pending} onClick={()=>{setReview(null);request.current=null;}}>Voltar</button></div>
  </div>}
  {feedback&&<p role="alert" className="text-sm">{feedback}</p>}
 </section>;
}
