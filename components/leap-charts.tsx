"use client";
import {useState} from "react";
import Link from "next/link";
import {eur} from "@/lib/utils";
export function Ring({value,label,green=false}:{value:number;label:string;green?:boolean}){
 return <span className="relative mx-auto my-2 grid aspect-square w-full max-w-[74px] place-items-center text-sm font-bold tabular-nums">
 <svg viewBox="0 0 42 42" aria-hidden="true" className="absolute inset-0 w-full -rotate-90" fill="none" strokeWidth="3">
 <circle r="18" cx="21" cy="21" stroke="currentColor" opacity=".12"/>
 <circle r="18" cx="21" cy="21" pathLength="100" stroke={green?"#47ba93":"#d4b333"} strokeDasharray={Math.max(0,Math.min(value,100))+" 100"} strokeLinecap={value>0?"round":"butt"}/></svg>{label}</span>
}
function comparison(now:number,previous:number|null){
 if(previous===null||previous===0)return "Sem base de comparação";
 const change=(now-previous)*100/previous;
 return (change>0?"+":"")+change.toLocaleString("pt-PT",{maximumFractionDigits:1})+"% face ao mês anterior"
}
export function Revenue({groups,last,packs,gifts,extra,previous,activeClients}:{activeClients:number;groups:number[];last:number;packs:number;gifts:number;extra:number|null;previous:number|null}){
 const [sum,set]=useState(false),[active,pick]=useState(0);
 const amounts=groups.map((v,i)=>sum?groups.slice(0,i+1).reduce((a,b)=>a+b,0):v);
 const end=[7,14,21,last],total=packs+gifts+(extra??0);
 return <section className="card space-y-4 p-4"><h2 className="text-lg font-bold">Receita do mês</h2><strong className="block text-3xl">{eur(total)}</strong><p className="text-sm">{comparison(total,previous)}</p>
 <div className="flex gap-2">{["Por período","Acumulado"].map((t,i)=><button key={t} aria-pressed={sum===!!i} className={"flex-1 "+(sum===!!i?"btn-primary":"btn-outline")} onClick={()=>set(!!i)}>{t}</button>)}</div>
 <div className="grid grid-cols-4 gap-3">{amounts.map((v,i)=><button key={i} aria-pressed={active===i} aria-label={`Dias ${sum?1:1+7*i} a ${end[i]}, ${eur(v)}`} onClick={()=>pick(i)} className="flex h-36 flex-col items-center justify-end gap-2 text-xs">
 <span className={"w-3/4 rounded-t-md "+(i===active?"bg-gold-400":"bg-gold-500/40")} style={{height:Math.max(2,110*v/Math.max(1,...amounts))}}/>{sum?"Até "+end[i]:1+7*i+"–"+end[i]}</button>)}</div>
 <div aria-live="polite" className="flex justify-between"><span>{sum?"Até ao dia "+end[active]:"Neste período"}</span><b>{eur(amounts[active])}</b></div>
 <h3 className="border-t pt-3 font-semibold">Composição da receita</h3>
 {Object.entries({"Packs":packs,"Packs de oferta":gifts,"LEAP+":extra,"Total confirmado":total}).map(([k,v])=>v===null?null:<div className="flex justify-between text-sm" key={k}>{k}<b>{eur(v)}</b></div>)}
 <p className="text-sm">{activeClients} clientes ativos · Média por cliente {activeClients?eur(Math.round(total/activeClients)):"—"}</p>
 <Link className="btn-outline w-full" href="/admin/pagamentos?tab=confirmados">Consultar pagamentos</Link></section>
}
