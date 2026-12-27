"use client";
import {useState} from "react";
import Link from "next/link";
import {ChevronLeft, ChevronRight, Dumbbell, Footprints, Activity} from "lucide-react";
import {eur} from "@/lib/utils";
export function Ring({value,label,green=false}:{value:number;label:string;green?:boolean}){
 return <span className="relative mx-auto my-2 grid aspect-square w-full max-w-[74px] place-items-center text-sm font-bold tabular-nums">
 <svg viewBox="0 0 42 42" aria-hidden="true" className="absolute inset-0 w-full -rotate-90" fill="none" strokeWidth="3">
 <circle r="18" cx="21" cy="21" stroke="currentColor" opacity=".12"/>
 <circle r="18" cx="21" cy="21" pathLength="100" stroke={green?"#47ba93":"#d4b333"} strokeDasharray={Math.max(0,Math.min(value,100))+" 100"} strokeLinecap={value>0?"round":"butt"}/></svg>{label}</span>
}
const short=(day:string)=>day.slice(8)+"/"+day.slice(5,7);
export function WeekStrip({days,events,today}:{days:string[];events:Record<string,string[]>;today:string}){
 const [week,set]=useState(1),[chosen,pick]=useState(days.indexOf(today)%7);
 const dates=days.slice(week*7,week*7+7),date=dates[chosen];
 return <section className="client-week card p-3"><div className="flex items-center justify-between text-center">
 <button aria-label="Semana anterior" disabled={!week} onClick={()=>set(0)} className="grid size-11 place-items-center disabled:opacity-20"><ChevronLeft size={18}/></button>
 <div><b>{week?"Esta semana":"Semana anterior"}</b><p className="text-xs opacity-70">{short(dates[0])} – {short(dates[6])}</p></div>
 <button aria-label="Semana seguinte" disabled={!!week} onClick={()=>set(1)} className="grid size-11 place-items-center disabled:opacity-20"><ChevronRight size={18}/></button></div>
 <div className="my-3 grid grid-cols-7">{dates.map((d,i)=>{
 const items=events[d]??[],pt=items.some(v=>v.includes("PT")),Icon=pt?Dumbbell:items.includes("Cardio")?Footprints:Activity;
 return <button key={d} aria-label={short(d)+" · "+(items.join(", ")||"Sem atividade")} aria-pressed={i===chosen} onClick={()=>pick(i)} className="rounded-xl py-1 text-xs aria-pressed:bg-gold-400/15 aria-pressed:ring-1 aria-pressed:ring-gold-500">{"STQQSSD"[i]}<span className={"mx-auto mt-1 grid size-8 place-items-center rounded-full "+(pt?"bg-emerald-500/20":items.length?"bg-gold-400/20":"opacity-70")}>{items.length?<Icon size={16}/>:Number(d.slice(8))}</span></button>
 })}</div><p aria-live="polite" className="text-center text-sm">{short(date)} · {events[date]?.join(" · ")||"Sem atividade"}</p>
 <Link className="mt-3 block text-center text-sm font-semibold text-gold-700 dark:text-gold-300" href="/app/historico">{dates.reduce((n,d)=>n+(events[d]?.length??0),0)} registos · Ver histórico →</Link></section>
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
