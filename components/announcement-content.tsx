import Image from "next/image";
import type {ReactNode} from "react";
import {X} from "lucide-react";
import modal from "./modal.module.css";
export function AnnouncementContent({title,body,photo,children,onClose,closing=false}:{title:string;body:string;photo:string|null;children?:ReactNode;onClose?:()=>void;closing?:boolean}){
 return <div className={onClose?modal.content:"space-y-4 p-5"}>
  <div className={`${onClose?`${modal.header} px-5 pb-2 pt-3`:""} flex items-center justify-between gap-3 bg-bone-50 dark:bg-ink-900`}>
   <p className="text-xs font-semibold uppercase tracking-widest text-gold-700 dark:text-gold-300">Comunicado LEAP</p>
   {onClose&&<button type="button" aria-label="Fechar comunicado" aria-busy={closing} disabled={closing} onClick={onClose} className="-mr-2 grid min-h-12 min-w-12 shrink-0 touch-manipulation place-items-center rounded-full text-ink-600 hover:bg-ink-900/5 disabled:opacity-40 dark:text-bone-100 dark:hover:bg-white/10"><X size={22} aria-hidden="true"/></button>}
  </div>
  <div className={onClose?`${modal.body} space-y-4 px-5 pb-5 pt-2`:"space-y-4"}>
   <h2 className="text-xl font-bold">{title}</h2>
   {photo&&<Image width={1200} height={1200} unoptimized style={{height:"auto"}} src={photo} alt="Imagem do comunicado" className="max-h-96 w-full rounded-xl object-contain"/>}
   <p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{body}</p>{children}
  </div>
 </div>;
}
