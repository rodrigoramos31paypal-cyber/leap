"use client";
import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {X} from "lucide-react";

// A portal avoids native dialog positioning under the status bar in iOS PWA.
// Header stays outside the scrolling form and closing never waits for the network.
export function RecordSubmissionModal({children,onClose,heading="Registar um resultado",closeLabel="Fechar registo",variant="record"}:{children:ReactNode;onClose:()=>void;heading?:string;closeLabel?:string;variant?:"record"|"task"}){
 const title=useId();const panel=useRef<HTMLDivElement>(null);const [host,setHost]=useState<HTMLElement|null>(null);
 const [viewport,setViewport]=useState<{top:number;left:number;width:number;height:number}|null>(null);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;const root=document.createElement("div");root.dataset.leapClientModal="true";document.body.appendChild(root);setHost(root);
  const siblings=Array.from(document.body.children).filter(el=>el!==root&&el instanceof HTMLElement) as HTMLElement[];const states=siblings.map(el=>el.inert);siblings.forEach(el=>{el.inert=true;});const overflow=document.body.style.overflow;document.body.style.overflow="hidden";
  const view=window.visualViewport;const update=()=>setViewport({top:Math.max(0,view?.offsetTop??0),left:Math.max(0,view?.offsetLeft??0),width:view?.width??window.innerWidth,height:view?.height??window.innerHeight});update();view?.addEventListener("resize",update);view?.addEventListener("scroll",update);window.addEventListener("resize",update);
  return()=>{view?.removeEventListener("resize",update);view?.removeEventListener("scroll",update);window.removeEventListener("resize",update);siblings.forEach((el,index)=>{el.inert=states[index];});document.body.style.overflow=overflow;root.remove();previous?.focus({preventScroll:true});window.dispatchEvent(new Event("leap:announcement-closed"));};
 },[]);
 useEffect(()=>{if(host)panel.current?.querySelector<HTMLButtonElement>("button")?.focus({preventScroll:true});},[host]);
 if(!host)return null;
 return createPortal(<div style={{position:"fixed",left:viewport?.left??0,width:viewport?.width??"100%",top:viewport?.top??0,height:viewport?.height??"100dvh",zIndex:2147483647,display:"flex",alignItems:"center",justifyContent:"center",boxSizing:"border-box",padding:"calc(var(--leap-modal-safe-top, env(safe-area-inset-top, 0px)) + 16px) calc(env(safe-area-inset-right, 0px) + 16px) calc(var(--leap-modal-safe-bottom, env(safe-area-inset-bottom, 0px)) + 16px) calc(env(safe-area-inset-left, 0px) + 16px)",background:"rgba(0,0,0,.75)"}}>
 <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={title} className={variant==="task"?"w-full max-w-md overflow-hidden rounded-2xl border border-ink-900/10 bg-white text-ink-900 shadow-xl dark:border-white/10 dark:bg-ink-800 dark:text-bone-50":"w-full max-w-md overflow-hidden rounded-2xl bg-bone-50 text-ink-900 shadow-xl dark:bg-ink-900 dark:text-bone-50"} style={{display:"flex",flexDirection:"column",maxHeight:"100%",minHeight:0}} onKeyDown={event=>{
  if(event.key==="Escape"){event.preventDefault();onClose();}
  if(event.key==="Tab"){const targets=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getBoundingClientRect().height>0);const first=targets[0],last=targets.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
 }}><header className={variant==="task"?"flex shrink-0 items-center justify-between gap-3 px-4 pb-0 pt-3":"flex shrink-0 items-center justify-between gap-3 border-b border-ink-900/10 px-4 py-2 dark:border-white/10"}><h2 id={title} className={variant==="task"?"font-display text-lg font-bold":"text-lg font-bold"}>{heading}</h2><button type="button" className="-mr-1 grid min-h-12 min-w-12 shrink-0 place-items-center rounded-full touch-manipulation hover:bg-ink-900/5 dark:hover:bg-white/10" onClick={onClose} aria-label={closeLabel}><X size={21}/></button></header><div className="min-h-0 overflow-y-auto p-4" style={{overscrollBehavior:"contain"}}>{children}</div></div></div>,host);
}
