"use client";
import {usePathname} from "next/navigation";
import {useEffect,useRef,useState} from "react";
import {backgroundRequest} from "@/lib/background-http";
const loadAnnouncement=()=>backgroundRequest<Announcement|null>("/api/announcements/next");
const acknowledgeAnnouncement=(id:string)=>backgroundRequest<{error?:string}>("/api/announcements/read",{id});
import {AnnouncementModal} from "./announcement-modal";
import type {Announcement} from "@/lib/announcements";
export function AnnouncementPopup(){
 const pathname=usePathname();const inChat=pathname?.startsWith("/app/mensagens")??false;
 const inAnnouncements=pathname==="/app/comunicados";
 const [item,setItem]=useState<Announcement|null>(null);
 const current=useRef<Announcement|null>(null);
 const dismissed=useRef(new Set<string>());
 const receipts=useRef(new Set<string>());
 const opened=useRef(new Set<string>());
 useEffect(()=>{
  if(inAnnouncements){current.current=null;setItem(null);return;}
  const composing=()=>inChat||!!document.querySelector("[data-chat-composer],[data-chat-dirty]")||!!document.activeElement?.matches("textarea,input:not([type=checkbox]):not([type=radio]),[contenteditable=true]");
  let alive=true,loading=false;
  const load=async()=>{
   if(composing()||loading||current.current||document.visibilityState!=="visible"||document.querySelector('dialog[open],[data-leap-announcement-modal],[data-leap-client-modal]'))return;
   loading=true;
   try{
    for(const id of receipts.current){try{const result=await acknowledgeAnnouncement(id);if(!result.error){
     receipts.current.delete(id);window.dispatchEvent(new Event("leap:notifications-update"));
    }}catch{}}
    const next=await loadAnnouncement();
    if(alive&&next&&!composing()&&!dismissed.current.has(next.id)&&!document.querySelector('dialog[open],[data-leap-announcement-modal],[data-leap-client-modal]')){current.current=next;setItem(next);}
   }catch{}finally{loading=false;}
  };
  void load();const timer=setInterval(()=>void load(),30000);
  document.addEventListener("visibilitychange",load);document.addEventListener("close",load,true);
  window.addEventListener("leap:announcement-closed",load);
  return()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);document.removeEventListener("close",load,true);window.removeEventListener("leap:announcement-closed",load);};
 },[inChat,inAnnouncements]);
 if(!item||inChat||inAnnouncements)return null;
 const recordOpening=()=>{
  const id=item.id;
  if(opened.current.has(id)||document.visibilityState!=="visible")return;
  opened.current.add(id);
  window.dispatchEvent(new CustomEvent("leap:announcement-read",{detail:id}));
  void acknowledgeAnnouncement(id).then(result=>{
   if(result.error)receipts.current.add(id);
   else window.dispatchEvent(new Event("leap:notifications-update"));
  }).catch(()=>receipts.current.add(id));
 };
 return <AnnouncementModal item={item} onVisible={recordOpening} onClose={()=>{
  recordOpening();
  dismissed.current.add(item.id);current.current=null;setItem(null);
 }}/>;
}
