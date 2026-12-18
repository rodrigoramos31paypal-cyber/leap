"use client";
import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {X} from "lucide-react";

// Shared across nested portals. Only the last modal may receive input; original
// inert/overflow states are restored exactly once after the entire stack closes.
const modalRoots:HTMLElement[]=[];
const originalInert=new Map<HTMLElement,boolean>();
let originalOverflow='';
let modalReturnFocus:HTMLElement|null=null;
function syncModalStack(){const top=modalRoots.at(-1);for(const node of Array.from(document.body.children)){if(!(node instanceof HTMLElement))continue;if(!originalInert.has(node))originalInert.set(node,node.inert);node.inert=node!==top;}document.body.style.overflow='hidden';}
function registerModal(root:HTMLElement,previous:HTMLElement|null){if(!modalRoots.length){originalOverflow=document.body.style.overflow;modalReturnFocus=previous;}modalRoots.push(root);syncModalStack();}
function unregisterModal(root:HTMLElement,previous:HTMLElement|null){const index=modalRoots.indexOf(root);if(index>=0)modalRoots.splice(index,1);root.remove();if(modalRoots.length){syncModalStack();if(previous?.isConnected&&!previous.closest('[inert]'))previous.focus({preventScroll:true});return;}for(const [node,inert]of originalInert)if(node.isConnected)node.inert=inert;originalInert.clear();document.body.style.overflow=originalOverflow;const target=previous?.isConnected&&!previous.closest('[inert]')?previous:modalReturnFocus;if(target?.isConnected&&!target.closest('[inert]'))target.focus({preventScroll:true});modalReturnFocus=null;}

// A portal avoids native dialog positioning under the status bar in iOS PWA.
// Header stays outside the scrolling form and closing never waits for the network.
export function RecordSubmissionModal({children,onClose,heading="Registar um resultado",closeLabel="Fechar registo",variant="record",compact=false}:{children:ReactNode;onClose:()=>void;heading?:string;closeLabel?:string;variant?:"record"|"task"|"sheet";compact?:boolean}){
 const title=useId();const panel=useRef<HTMLDivElement>(null);const [host,setHost]=useState<HTMLElement|null>(null);
 const [viewport,setViewport]=useState<{top:number;left:number;width:number;height:number}|null>(null);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;const root=document.createElement("div");root.dataset.leapClientModal="true";document.body.appendChild(root);setHost(root);
  registerModal(root,previous);
  const view=window.visualViewport;const update=()=>{setViewport({top:Math.max(0,view?.offsetTop??0),left:Math.max(0,view?.offsetLeft??0),width:view?.width??window.innerWidth,height:view?.height??window.innerHeight});requestAnimationFrame(()=>{const active=document.activeElement;if(active instanceof HTMLElement&&panel.current?.contains(active)&&active.matches('input,textarea,select'))active.scrollIntoView({block:'nearest'});});};update();view?.addEventListener("resize",update);view?.addEventListener("scroll",update);window.addEventListener("resize",update);
  return()=>{view?.removeEventListener("resize",update);view?.removeEventListener("scroll",update);window.removeEventListener("resize",update);unregisterModal(root,previous);window.dispatchEvent(new Event("leap:announcement-closed"));};
 },[]);
 useEffect(()=>{if(host)panel.current?.querySelector<HTMLButtonElement>("button")?.focus({preventScroll:true});},[host]);
 if(!host)return null;
 return createPortal(<div style={{position:"fixed",left:viewport?.left??0,width:viewport?.width??"100%",top:viewport?.top??0,height:viewport?.height??"100dvh",zIndex:2147483647,display:"flex",alignItems:variant==="sheet"?"flex-end":"center",justifyContent:"center",boxSizing:"border-box",padding:variant==="sheet"?"calc(env(safe-area-inset-top, 0px) + 12px) env(safe-area-inset-right, 0px) 0 env(safe-area-inset-left, 0px)":"calc(var(--leap-modal-safe-top, env(safe-area-inset-top, 0px)) + 16px) calc(env(safe-area-inset-right, 0px) + 16px) calc(var(--leap-modal-safe-bottom, env(safe-area-inset-bottom, 0px)) + 16px) calc(env(safe-area-inset-left, 0px) + 16px)",background:"rgba(0,0,0,.75)"}}>
 <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={title} className={variant==="sheet"?"leap-task-bottom-sheet w-full max-w-xl overflow-hidden rounded-t-2xl border border-ink-900/10 bg-white text-ink-900 shadow-xl dark:border-white/10 dark:bg-ink-900 dark:text-bone-50":variant==="task"?"w-full max-w-md overflow-hidden rounded-2xl border border-ink-900/10 bg-white text-ink-900 shadow-xl dark:border-white/10 dark:bg-ink-800 dark:text-bone-50":"w-full max-w-md overflow-hidden rounded-2xl bg-bone-50 text-ink-900 shadow-xl dark:bg-ink-900 dark:text-bone-50"} style={{display:"flex",flexDirection:"column",maxHeight:"100%",minHeight:0,...(variant==="sheet"&&!compact?{height:"min(92dvh, 880px)"}:{})}} onKeyDown={event=>{
  if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();}
  if(event.key==="Tab"){const targets=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getBoundingClientRect().height>0);const first=targets[0],last=targets.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
 }}><header className={variant==="task"?"flex shrink-0 items-center justify-between gap-3 px-4 pb-0 pt-3":"flex shrink-0 items-center justify-between gap-3 border-b border-ink-900/10 px-4 py-2 dark:border-white/10"}><h2 id={title} className={variant==="task"?"font-display text-lg font-bold":"text-lg font-bold"}>{heading}</h2><button type="button" className="-mr-1 grid min-h-12 min-w-12 shrink-0 place-items-center rounded-full touch-manipulation hover:bg-ink-900/5 dark:hover:bg-white/10" onClick={onClose} aria-label={closeLabel}><X size={21}/></button></header><div data-modal-scroll className="min-h-0 overflow-y-auto p-4" style={{overscrollBehavior:"contain",...(variant==="sheet"?{paddingBottom:"calc(env(safe-area-inset-bottom, 0px) + 20px)"}:{})}}>{children}</div></div></div>,host);
}
