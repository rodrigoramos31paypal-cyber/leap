"use client";
import {AnnouncementModal} from "./announcement-modal";
import {useEffect,useRef,useState,useTransition} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {Megaphone,ChevronRight} from "lucide-react";
import {loadPublishedAnnouncement,acknowledgeAnnouncement} from "@/app/admin/comunicados/actions";
import type {Announcement,AnnouncementSummary} from "@/lib/announcements";
export function HomeAnnouncements({items,all=false,selected}:{items:AnnouncementSummary[];all?:boolean;selected?:Announcement|null}){
 const router=useRouter();
 const opened=useRef(new Set<string>());
 const [seen,setSeen]=useState<Set<string>>(()=>new Set(items.filter(a=>a.seen).map(a=>a.id)));
 const [item,setItem]=useState<Announcement|null>(selected??null);
 const [error,setError]=useState(selected===null?"Este comunicado já não está disponível.":"");
 const [pending,start]=useTransition();
 useEffect(()=>{const onRead=(event:Event)=>setSeen(previous=>new Set([...previous,(event as CustomEvent<string>).detail]));window.addEventListener("leap:announcement-read",onRead);return()=>window.removeEventListener("leap:announcement-read",onRead);},[]);
 function open(id:string){start(async()=>{setError("");try{const result=await loadPublishedAnnouncement(id);if(result)setItem(result);else setError("Este comunicado já não está disponível.");}catch{setError("Não foi possível abrir o comunicado. Tenta novamente.");}});}
 function recordOpening(){
  if(!item||opened.current.has(item.id)||document.visibilityState!=="visible")return;
  const id=item.id;
  opened.current.add(id);
  window.dispatchEvent(new CustomEvent("leap:announcement-read",{detail:id}));
  void acknowledgeAnnouncement(id).then(result=>{
   if(result.error)opened.current.delete(id);
   else window.dispatchEvent(new Event("leap:notifications-update"));
  }).catch(()=>opened.current.delete(id));
 }
 function close(){
  if(!item)return;
  recordOpening();
  setItem(null);setError("");
  if(selected?.id===item.id&&new URLSearchParams(location.search).get("aviso")===item.id)
   router.replace("/app/comunicados",{scroll:false});
 }

 return <section className="space-y-3" aria-label="Últimos comunicados"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">{all?"Comunicados":"Últimos comunicados"}</h2>{!all&&items.length>0&&<Link href="/app/comunicados" className="inline-flex min-h-11 items-center text-xs font-semibold text-gold-700 dark:text-gold-300">Ver todos →</Link>}</div><div className="overflow-hidden rounded-2xl border border-ink-900/10 bg-white dark:border-white/10 dark:bg-ink-800">{items.length===0?<p className="p-4 text-sm text-ink-500">Ainda não há comunicados disponíveis.</p>:(all?items:items.slice(0,3)).map(a=><button type="button" key={a.id} disabled={pending} onClick={()=>open(a.id)} className="flex min-h-20 w-full items-center gap-3 border-b border-ink-900/5 p-4 text-left last:border-0 hover:bg-ink-900/5 disabled:opacity-50 dark:border-white/5 dark:hover:bg-white/5"><Megaphone size={19} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{a.title}</span><span className="mt-1 block text-xs text-ink-500">{new Date(a.published_at).toLocaleDateString("pt-PT",{timeZone:"Europe/Lisbon",day:"numeric",month:"short"})}</span></span>{!a.seen&&!seen.has(a.id)&&<span className="rounded-full bg-gold-400/15 px-2 py-1 text-[10px] font-semibold text-gold-700 dark:text-gold-300">Novo</span>}<ChevronRight size={16} aria-hidden="true" className="shrink-0 text-ink-500"/></button>)}</div>{error&&!item&&<p role="alert" className="text-sm text-red-600">{error}</p>}{item&&<AnnouncementModal item={item} onVisible={recordOpening} onClose={close}/>}</section>;
}
