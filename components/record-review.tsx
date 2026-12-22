"use client";
import Image from "next/image";
import {useCallback,useEffect,useRef,useState,useTransition} from "react";
import {recordProof,decideRecord} from "@/app/admin/recordes/actions";
export function RecordReview({id,onDecided,classificationRequired=false}:{id:string;onDecided?:()=>void;classificationRequired?:boolean}){
 const [photo,setPhoto]=useState("");const [message,setMessage]=useState("");const [loading,setLoading]=useState(true);const [expanded,setExpanded]=useState(false);const [pending,start]=useTransition();const saving=useRef(false);const request=useRef({generation:0});
 const load=useCallback(async()=>{const token=++request.current.generation;setLoading(true);setMessage("");try{const result=await recordProof(id);if(token!==request.current.generation)return;if(result.photo)setPhoto(result.photo);else setMessage(result.error??"Comprovativo indisponível.");}catch{if(token===request.current.generation)setMessage("Não foi possível carregar o comprovativo.");}finally{if(token===request.current.generation)setLoading(false);}},[id]);
 useEffect(()=>{const control=request.current;void load();return()=>{control.generation++;};},[load]);
 function decide(status:"validated"|"rejected"){
  if(!photo||saving.current)return;saving.current=true;
  start(async()=>{try{const result=await decideRecord(id,status);if(result.error){setMessage(result.error);return;}setPhoto("");setMessage("Decisão guardada; comprovativo apagado.");onDecided?.();}catch{setMessage("Não foi possível guardar. Tenta novamente.");}finally{saving.current=false;}});
 }
 return <div className="mt-3 space-y-3">
 {photo?<button type="button" className="block w-full overflow-hidden rounded-xl border border-ink-900/10 dark:border-white/10" aria-label={expanded?"Reduzir comprovativo":"Ampliar comprovativo"} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><Image width={1200} height={1200} unoptimized style={{height:"auto"}} src={photo} alt="Comprovativo do recorde enviado pelo cliente" className={`${expanded?"":"max-h-80"} w-full object-contain`}/><span className="block p-2 text-xs text-ink-500">{expanded?"Tocar para reduzir":"Tocar para ampliar"}</span></button>:loading?<p role="status" className="rounded-xl bg-ink-900/5 p-4 text-sm text-ink-500 dark:bg-white/5">A carregar comprovativo…</p>:<button className="btn-outline" type="button" onClick={()=>void load()}>Tentar carregar novamente</button>}
 <div className="flex flex-wrap gap-2"><button className="min-h-11 grow rounded-xl bg-gold-400 px-4 py-3 text-sm font-semibold text-ink-900 hover:bg-gold-300 disabled:opacity-50" disabled={pending||!photo||classificationRequired} onClick={()=>decide("validated")}>{pending?"A guardar…":onDecided?"Aprovar e ver seguinte →":"Aprovar"}</button><button className="btn-outline disabled:opacity-50" disabled={pending||!photo} onClick={()=>decide("rejected")}>Rejeitar</button></div><p role="status" className="text-sm">{message}</p>
 </div>;
}
