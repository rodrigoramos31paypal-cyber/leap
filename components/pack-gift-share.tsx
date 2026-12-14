"use client";
import {useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {deliverPackGift} from "@/app/app/oferecer/actions";

export function GiftShare({id,name,email,phone,sessions,manualDelivery=false,delivered=false}:{id:string;name:string;email:string;phone:string;sessions:number;manualDelivery?:boolean;delivered?:boolean}){
 const router=useRouter();const [message,setMessage]=useState("");const [error,setError]=useState("");const [busyPdf,setBusyPdf]=useState(false);const [deliveredLocally,setDeliveredLocally]=useState(delivered);const [pending,start]=useTransition();const delivering=useRef(false);
 async function downloadVoucher(){
  if(busyPdf)return;setBusyPdf(true);setError("");
  try{
   const response=await fetch(`/api/pack-gifts/${id}/voucher`,{headers:{Accept:"application/pdf"},cache:"no-store"});
   if(!response.ok||!response.headers.get("content-type")?.includes("application/pdf"))throw Error();
   const blob=await response.blob();const filename=`vale-leap-${id.slice(0,8)}.pdf`;const file=new File([blob],filename,{type:"application/pdf"});
   const nav=navigator as unknown as {canShare?:(data:{files:File[]})=>boolean;share?:(data:{files:File[];title?:string})=>Promise<void>};
   if(nav.canShare&&nav.share&&nav.canShare({files:[file]})){
    try{await nav.share({files:[file],title:"Vale de oferta LEAP"});setMessage("Vale pronto para guardar ou partilhar.");return;}
    catch(cause){if((cause as {name?:string})?.name==="AbortError")return;}
   }
   const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download=filename;link.rel="noopener";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);setMessage("Vale PDF descarregado.");
  }catch{setError("Não foi possível descarregar o vale. Tenta novamente.");}
  finally{setBusyPdf(false);}
 }
 return <section className="card space-y-4 p-4" aria-label="Entregar a oferta">
  <div><h2 className="font-semibold">O teu vale de oferta</h2><p className="mt-1 text-sm text-ink-500">Descarrega o vale para imprimir ou partilhar com quem o vai receber.</p></div>
  <div className="flex flex-wrap gap-2">
   <button type="button" className="btn-primary" disabled={busyPdf} onClick={()=>void downloadVoucher()}>{busyPdf?"A preparar o vale…":"Descarregar vale PDF"}</button>
   <button type="button" className="btn-outline" onClick={async()=>{setError("");const text=`${name}, ofereci-te ${sessions} sessões na LEAP! Entra ou cria a tua conta em ${window.location.origin}/registar com o e-mail ${email} e telefone ${phone}. ${manualDelivery?"As sessões ficam disponíveis depois de a entrega estar confirmada e de a tua conta estar aprovada.":"Depois de confirmares o e-mail e a conta ser aprovada, as sessões aparecem na tua conta."}`;try{await navigator.clipboard.writeText(text);setMessage("Mensagem copiada. Já podes partilhar a oferta.");}catch{setError("Não foi possível copiar. Podes partilhar os dados apresentados acima.");}}}>Copiar mensagem para oferecer</button>
  </div>
  {manualDelivery&&!deliveredLocally&&<div className="space-y-2 border-t border-ink-900/10 pt-4 dark:border-white/10"><p className="text-xs text-ink-500">Depois de entregares o vale, confirma aqui. As sessões podem ser associadas à conta do destinatário e ele pode ser avisado.</p><button type="button" className="btn-primary" disabled={pending} onClick={()=>{if(delivering.current)return;delivering.current=true;setError("");start(async()=>{try{const result=await deliverPackGift(id);if("error" in result){setError(result.error);return;}setDeliveredLocally(true);setMessage("Oferta entregue. A entrega ficou registada.");router.refresh();}catch{setError("Não foi possível confirmar a entrega. Tenta novamente.");}finally{delivering.current=false;}});}}>{pending?"A confirmar entrega…":"Já entreguei a oferta"}</button></div>}
  {message&&<p className="text-xs" role="status">{message}</p>}{error&&<p className="text-xs" role="alert">{error}</p>}
 </section>;
}
