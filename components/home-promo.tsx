"use client";
import {useRef} from "react";
import {Trophy,ChevronRight,X} from "lucide-react";
import modal from "./modal.module.css";
import type {MonthlyPrizes} from "@/lib/monthly-prizes";
const badges=["bg-gold-400 text-ink-900","bg-[#BFC0C2] text-[#202124]","bg-[#B47A49] text-[#24170E]"];
export function HomePromo({config}:{config:MonthlyPrizes}){
 const dialog=useRef<HTMLDialogElement>(null);
 if(!config.enabled)return null;
 return <>
  <button type="button" onClick={()=>dialog.current?.showModal()} className="flex min-h-20 w-full items-center gap-3 rounded-2xl border border-gold-400/40 bg-gold-400/5 p-4 text-left">
   <Trophy size={25} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/>
   <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Prémios do mês</span><span className="mt-1 block text-xs text-ink-500">O teu esforço merece destaque.</span></span>
   <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/>
  </button>
  <dialog ref={dialog} aria-labelledby="monthly-prizes-title" className={`${modal.frame} rounded-2xl bg-bone-50 text-ink-900 shadow-xl backdrop:bg-black/75 dark:bg-ink-900 dark:text-bone-50`}>
   <div className={`${modal.header} flex items-center justify-between gap-3 px-4 pb-3 pt-3`}><h2 id="monthly-prizes-title" className="flex items-center gap-2 text-lg font-semibold"><Trophy size={20} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/>Prémios do mês</h2><button type="button" aria-label="Fechar prémios" onClick={()=>dialog.current?.close()} className="-mr-1 grid min-h-12 min-w-12 shrink-0 touch-manipulation place-items-center rounded-full hover:bg-ink-900/5 dark:hover:bg-white/10"><X size={20} aria-hidden="true"/></button></div>
   <ol className={`${modal.body} space-y-3 px-4 pb-4`}>{config.prizes.map(prize=><li key={prize.place} className={`flex items-start gap-3 rounded-xl border p-4 ${prize.place===1?"border-gold-400/40 bg-gold-400/5":"border-ink-900/10 dark:border-white/10"}`}><span aria-hidden="true" className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${badges[prize.place-1]}`}>{prize.place}</span><div className="min-w-0"><p className="text-xs text-ink-500">{prize.place}.º lugar</p><p className="mt-1 text-base font-semibold">{prize.title}</p><p className="mt-1 text-sm leading-relaxed text-ink-600 dark:text-bone-100">{prize.extra}</p></div></li>)}</ol>
  </dialog>
 </>;
}
