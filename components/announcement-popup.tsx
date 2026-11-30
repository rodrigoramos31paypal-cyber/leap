"use client";
import {useEffect,useRef,useState,useTransition} from "react";
import {loadAnnouncement,acknowledgeAnnouncement} from "@/app/admin/comunicados/actions";
import {AnnouncementContent} from "@/components/announcement-content";
import type {Announcement} from "@/lib/announcements";
export function AnnouncementPopup(){const [item,setItem]=useState<Announcement|null>(null);const [error,setError]=useState("");const [pending,start]=useTransition();const dialog=useRef<HTMLDialogElement>(null);const current=useRef<Announcement|null>(null);
useEffect(()=>{let alive=true;let loading=false;const load=async()=>{if(loading||current.current||document.visibilityState!=="visible")return;loading=true;try{const next=await loadAnnouncement();if(alive){current.current=next;setItem(next);}}catch{}finally{loading=false;}};void load();const timer=setInterval(()=>void load(),30000);document.addEventListener("visibilitychange",load);return()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);};},[]);
useEffect(()=>{if(item&&!dialog.current?.open)dialog.current?.showModal();},[item]);
if(!item)return null;
return <dialog ref={dialog} onCancel={e=>e.preventDefault()} aria-label={item.title} className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl bg-bone-50 p-0 text-ink-900 shadow-xl backdrop:bg-black/75 dark:bg-ink-900 dark:text-bone-50"><AnnouncementContent title={item.title} body={item.body} photo={item.photo}>{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}<button className="btn-primary w-full bg-gold-400 text-ink-900 dark:bg-gold-400 dark:text-ink-900" disabled={pending} onClick={()=>start(async()=>{try{const result=await acknowledgeAnnouncement(item.id);if(result.error){setError(result.error);return;}dialog.current?.close();setItem(null);setError("");const next=await loadAnnouncement();current.current=next;setItem(next);}catch{setError("Não foi possível confirmar. Tenta novamente.");}})}>{pending?"A guardar…":"Entendido"}</button></AnnouncementContent></dialog>;
}
