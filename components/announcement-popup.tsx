"use client";
import {useEffect,useRef,useState} from "react";
import {loadAnnouncement,acknowledgeAnnouncement} from "@/app/admin/comunicados/actions";
import {AnnouncementModal} from "./announcement-modal";
import type {Announcement} from "@/lib/announcements";
export function AnnouncementPopup(){
 const [item,setItem]=useState<Announcement|null>(null);
 const current=useRef<Announcement|null>(null);
 const dismissed=useRef(new Set<string>());
 const receipts=useRef(new Set<string>());
 useEffect(()=>{
  let alive=true,loading=false;
  const load=async()=>{
   if(loading||current.current||document.visibilityState!=="visible"||document.querySelector('dialog[open],[data-leap-announcement-modal],[data-leap-client-modal]'))return;
   loading=true;
   try{
    for(const id of receipts.current){try{const result=await acknowledgeAnnouncement(id);if(!result.error)receipts.current.delete(id);}catch{}}
    const next=await loadAnnouncement();
    if(alive&&next&&!dismissed.current.has(next.id)&&!document.querySelector('dialog[open],[data-leap-announcement-modal],[data-leap-client-modal]')){current.current=next;setItem(next);}
   }catch{}finally{loading=false;}
  };
  void load();const timer=setInterval(()=>void load(),30000);
  document.addEventListener("visibilitychange",load);document.addEventListener("close",load,true);
  window.addEventListener("leap:announcement-closed",load);
  return()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);document.removeEventListener("close",load,true);window.removeEventListener("leap:announcement-closed",load);};
 },[]);
 if(!item)return null;
 return <AnnouncementModal item={item} onClose={()=>{
  dismissed.current.add(item.id);receipts.current.add(item.id);current.current=null;setItem(null);
  window.dispatchEvent(new CustomEvent("leap:announcement-read",{detail:item.id}));
  // Closing is immediate, even offline. Retry the receipt on the next poll.
  void acknowledgeAnnouncement(item.id).then(result=>{if(!result.error)receipts.current.delete(item.id);}).catch(()=>{});
 }}/>;
}
