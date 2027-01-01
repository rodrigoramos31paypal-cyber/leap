"use client";

import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {AnnouncementContent} from "./announcement-content";
import type {Announcement} from "@/lib/announcements";

// Render outside the clipped/flex app shell. In iPhone standalone mode a
// native dialog could leave its modal backdrop active without visible content.
export function AnnouncementModal({item,onClose,onVisible}:{item:Announcement;onClose:()=>void;onVisible:()=>void}){
 const [host,setHost]=useState<HTMLElement|null>(null);
 const panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const root=document.createElement("div");
  root.dataset.leapAnnouncementModal="true";
  document.body.appendChild(root);setHost(root);
  const siblings=Array.from(document.body.children).filter(el=>el!==root&&el instanceof HTMLElement) as HTMLElement[];
  const inert=siblings.map(el=>el.inert);
  siblings.forEach(el=>{el.inert=true;});
  const overflow=document.body.style.overflow;document.body.style.overflow="hidden";
  return()=>{siblings.forEach((el,i)=>{el.inert=inert[i];});document.body.style.overflow=overflow;root.remove();previous?.focus({preventScroll:true});};
 },[]);
 useEffect(()=>{if(host)panel.current?.querySelector<HTMLButtonElement>("button")?.focus({preventScroll:true});},[host]);
 // A server render, prefetch, or a suspended tab is not an opening.
 useEffect(()=>{
  if(!host)return;
  let frame=0;
  function check(){
   cancelAnimationFrame(frame);
   if(document.visibilityState!=="visible")return;
   frame=requestAnimationFrame(()=>{
    frame=requestAnimationFrame(()=>{
     if(document.visibilityState==="visible"&&panel.current?.getClientRects().length)onVisible();
    });
   });
  }
  check();
  document.addEventListener("visibilitychange",check);
  return()=>{cancelAnimationFrame(frame);document.removeEventListener("visibilitychange",check);};
 },[host,item.id,onVisible]);
 if(!host)return null;
 return createPortal(<div style={{position:"fixed",inset:0,zIndex:2147483647,display:"flex",alignItems:"center",justifyContent:"center",padding:"calc(env(safe-area-inset-top, 0px) + 16px) 16px calc(env(safe-area-inset-bottom, 0px) + 16px)",background:"rgba(0,0,0,.75)"}}>
  <div ref={panel} role="dialog" aria-modal="true" aria-label={item.title} className="w-full max-w-md overflow-hidden rounded-2xl bg-bone-50 text-ink-900 shadow-xl dark:bg-ink-900 dark:text-bone-50" style={{display:"flex",flexDirection:"column",maxHeight:"calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 32px)"}} onKeyDown={event=>{
   if(event.key==="Escape"){event.preventDefault();onClose();}
   if(event.key==="Tab"){const targets=panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,textarea,select,[tabindex="0"]');if(!targets?.length)return;const first=targets[0],last=targets[targets.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  }}><AnnouncementContent {...item} onClose={onClose}/></div>
 </div>,host);
}
