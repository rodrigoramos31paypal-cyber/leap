"use client";
import modal from "./modal.module.css";
import {useEffect,useRef,useState,useTransition} from "react";
import {loadAnnouncement,acknowledgeAnnouncement} from "@/app/admin/comunicados/actions";
import {AnnouncementContent} from "@/components/announcement-content";
import type {Announcement} from "@/lib/announcements";
export function AnnouncementPopup(){const [item,setItem]=useState<Announcement|null>(null);const [error,setError]=useState("");const [pending,start]=useTransition();const dialog=useRef<HTMLDialogElement>(null);const current=useRef<Announcement|null>(null);
useEffect(()=>{let alive=true;let loading=false;const load=async()=>{if(loading||current.current||document.visibilityState!=="visible"||document.querySelector("dialog[open]"))return;loading=true;try{const next=await loadAnnouncement();if(alive&&!document.querySelector("dialog[open]")){current.current=next;setItem(next);}}catch{}finally{loading=false;}};void load();const timer=setInterval(()=>void load(),30000);document.addEventListener("visibilitychange",load);document.addEventListener("close",load,true);return()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);document.removeEventListener("close",load,true);};},[]);
useEffect(()=>{if(item&&!dialog.current?.open){if(document.querySelector("dialog[open]")){current.current=null;setItem(null);return;}dialog.current?.showModal();}},[item]);
if(!item)return null;
return <dialog ref={dialog} onCancel={e=>e.preventDefault()} aria-label={item.title} className={`${modal.frame} rounded-2xl bg-bone-50 text-ink-900 shadow-xl backdrop:bg-black/75 dark:bg-ink-900 dark:text-bone-50`}><AnnouncementContent title={item.title} body={item.body} photo={item.photo} closing={pending} onClose={()=>start(async()=>{try{const result=await acknowledgeAnnouncement(item.id);if(result.error){setError(result.error);return;}window.dispatchEvent(new CustomEvent("leap:announcement-read",{detail:item.id}));dialog.current?.close();setItem(null);setError("");const next=await loadAnnouncement();const available=document.querySelector("dialog[open]")?null:next;current.current=available;setItem(available);}catch{if(!dialog.current?.open)current.current=null;setError("Não foi possível fechar. Tenta novamente.");}})}>{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}</AnnouncementContent></dialog>;
}
