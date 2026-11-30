"use client";
import {useRef} from "react";
import {Trophy,ChevronRight,X} from "lucide-react";
import {PromoSlot} from "./promo-slot";
import type {PromoBanner} from "./promo-banner-static";
export function HomePromo({banners}:{banners:PromoBanner[]}){
 const dialog=useRef<HTMLDialogElement>(null);
 if(!banners.length)return null;
 return <><button type="button" onClick={()=>dialog.current?.showModal()} className="flex min-h-20 w-full items-center gap-3 rounded-2xl border border-gold-400/40 bg-gold-400/5 p-4 text-left"><Trophy size={25} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{banners.length===1?banners[0].title||"Prémios do mês":"Destaques LEAP"}</span><span className="mt-1 block text-xs text-ink-500">O teu esforço merece destaque.</span></span><ChevronRight size={18} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/></button><dialog ref={dialog} aria-label="Destaques LEAP" className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl bg-bone-50 p-4 text-ink-900 backdrop:bg-black/75 dark:bg-ink-900 dark:text-bone-50"><div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Destaques LEAP</h2><button type="button" aria-label="Fechar destaques" onClick={()=>dialog.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-ink-900/5 dark:hover:bg-white/10"><X size={20}/></button></div><PromoSlot banners={banners}/></dialog></>;
}
