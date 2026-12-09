"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {Bell,BellOff,CheckCircle2} from "lucide-react";
import {healPushSubscription} from "@/lib/push-client";

type State="checking"|"ready"|"active"|"repair"|"denied"|"install"|"unsupported";
// Persistent access in Settings; the home prompt is visible whenever activation needs attention.
export function PushSubscribeCard({persistent=false}:{persistent?:boolean}){
 const [state,setState]=useState<State>("checking");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const [ios,setIos]=useState(false);
 useEffect(()=>{
  let stopped=false;let checking=false;
  async function check(){
   if(checking||document.visibilityState==="hidden")return;
   checking=true;
   try{
    const apple=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
    if(!stopped)setIos(apple);
    const standalone=window.matchMedia("(display-mode: standalone)").matches||!!(navigator as Navigator&{standalone?:boolean}).standalone;
    let next:State;
    if(apple&&!standalone)next="install";
    else if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window))next="unsupported";
    else if(Notification.permission==="denied")next="denied";
    else if(Notification.permission==="granted")next=await healPushSubscription()?"active":"repair";
    else next="ready";
    if(!stopped)setState(next);
   }catch{if(!stopped)setState("repair");}
   finally{checking=false;}
  }
  void check();const resume=()=>{void check();};
  window.addEventListener("focus",resume);window.addEventListener("pageshow",resume);document.addEventListener("visibilitychange",resume);
  return()=>{stopped=true;window.removeEventListener("focus",resume);window.removeEventListener("pageshow",resume);document.removeEventListener("visibilitychange",resume);};
 },[]);
 async function enable(){
  setBusy(true);setError(false);
  try{
   // Permission must be requested directly from the tap (iOS requirement).
   const permission=Notification.permission==="default"?await Notification.requestPermission():Notification.permission;
   if(permission==="denied"){setState("denied");return;}
   if(permission!=="granted"){setState("ready");return;}
   if(await healPushSubscription())setState("active");else{setState("repair");setError(true);}
  }catch{setState("repair");setError(true);}
  finally{setBusy(false);}
 }
 if(state==="checking"||(!persistent&&(state==="active"||(state==="unsupported"&&!ios))))return null;
 const title=state==="active"?"Notificações ativas neste dispositivo":state==="denied"?"Notificações bloqueadas":state==="install"?"Notificações no iPhone":state==="unsupported"?"Notificações indisponíveis neste navegador":state==="repair"?"Concluir ativação das notificações":"Ativar notificações";
 return <section aria-label="Notificações neste dispositivo" className="card flex flex-wrap items-start gap-3 border-gold-400/25 p-4">
  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-gold-400/15 text-gold-700 dark:text-gold-300">{state==="active"?<CheckCircle2 size={19}/>:state==="denied"?<BellOff size={19}/>:<Bell size={19}/>}</span>
  <div className="min-w-0 flex-1 basis-44"><h2 className="text-sm font-semibold">{title}</h2>
   <p className="mt-1 text-xs leading-relaxed text-ink-500">{state==="active"?"Este dispositivo está registado. As categorias de avisos são escolhidas nas preferências abaixo.":state==="denied"?(ios?"No iPhone: Definições → Notificações → LEAP → Permitir notificações. Depois volta à app.":"Permite as notificações nas definições deste site no navegador e volta à app."):state==="install"?"Abre a LEAP pelo ícone instalado no ecrã principal. Se ainda não instalaste, adiciona-a através do Safari.":state==="unsupported"?"Abre num navegador atualizado. No iPhone, instala a app no ecrã principal e abre pelo ícone.":"Recebe mensagens, lembretes e avisos mesmo com a app fechada. Toca em Ativar e escolhe Permitir."}</p>
   {error&&<p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-300">Não foi possível registar este dispositivo. Verifica a ligação e tenta novamente.</p>}
   {state==="install"&&<Link href="/instalar" className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-gold-700 dark:text-gold-300">Como instalar a app →</Link>}
   {state==="denied"&&ios&&<a href="https://support.apple.com/en-ie/120681" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-gold-700 dark:text-gold-300">Como permitir notificações →</a>}
  </div>
  {["ready","repair","active"].includes(state)&&<button type="button" onClick={enable} disabled={busy} className="btn-gold min-h-11 shrink-0 text-xs">{busy?"A ativar…":state==="active"?"Verificar ligação":state==="repair"?"Tentar novamente":"Ativar"}</button>}
 </section>;
}
