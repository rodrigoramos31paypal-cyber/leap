"use client";
import {useEffect,useRef,useState} from "react";
import Image from "next/image";
import Link from "next/link";
import {SampleTraining} from "./sample-training";
import Script from "next/script";
import {ChevronRight,Dumbbell,Play} from "lucide-react";
import {RecordSubmissionModal} from "@/components/record-submission-modal";

import type {Dose,SetEntry} from "@/lib/nutrition/program";
export type Workout={id:string;title:string;minutes:number;place:string;exercises:{name:string;motion:string;reps:string;dose?:Dose;note?:string}[]};
type Motion={play():void;pause():void;destroy():void};
function Demo({name}:{name:string}){
 const ref=useRef<HTMLDivElement>(null);
 const [ready,setReady]=useState(false);
 const [fail,setFail]=useState(false);
 const [playing,setPlaying]=useState(true);
 const handle=useRef<Motion|null>(null);
 useEffect(()=>{
   if(!ready||!ref.current)return;
   const library=(window as Window & {FocoWorkoutMotion?:{mount:(root:HTMLElement,name:string)=>Motion|null}}).FocoWorkoutMotion;
   const motion=library?.mount(ref.current,name);
   if(!motion)return;
   handle.current=motion;
   return ()=>{motion.destroy();handle.current=null;};
 },[ready,name]);
 useEffect(()=>{if(playing)handle.current?.play();else handle.current?.pause();},[playing,ready,name]);
 return <><Script src="/leap-plus-motion.js" onReady={()=>setReady(true)} onError={()=>setFail(true)}/>
 {fail?<small>Demonstração indisponível.</small>:<button className="w-full nl-gold" onClick={()=>setPlaying(!playing)}>
 <span ref={ref} className="block h-40 rounded-xl bg-[#13241f]"/>{playing?"Pausar":"Reproduzir"} demonstração</button>}</>;
}
export function Training({partial=false,record,workouts,overview,suggest,trial,today,featuredId}:{partial?:boolean;record?:(w:Workout,entries?:SetEntry[][])=>React.ReactNode;featuredId:string;workouts:Workout[];overview:boolean;suggest:boolean;trial:boolean;today:boolean}){
 const [gym,setGym]=useState(false);
 const [selected,select]=useState<Workout|null>(null);
 const [step,setStep]=useState(0);
 const [limit,setLimit]=useState(0);
 const [entries,write]=useState<SetEntry[][]>([]);
 const open=(w:Workout)=>{write(w.exercises.map(ex=>Array.from({length:Number(ex.dose?.sets.split("–").at(-1)??0)},()=>({}))));select(w);setStep(0);};
 const featured=workouts.find(w=>w.id===featuredId);
 const current=selected?.exercises[step];
 if(trial&&featured?.id==="geral:A")return <SampleTraining workout={featured}/>;
 if(overview&&(!suggest||!featured))return null;
 return <>
 {overview&&featured?<div className={trial?"lp-training":"lp-training lp-focus"}>
   <Image src="/images/studio/treino-cordas.webp" alt="" width={340} height={240} unoptimized/>
   <div><p>{partial?"Treino parcial":trial?"Treino grátis":today?"Treino de hoje":"Treino planeado"}</p><strong>{featured.title}</strong>
   <p>≈ {featured.minutes} min · {featured.place==="gym"?"Ginásio":featured.place==="both"?"Casa ou ginásio":"Em casa"}</p>
   {featured.exercises.some(x=>x.dose)&&featured.exercises.some(x=>!x.dose)&&<small>Inclui recuperação opcional no final.</small>}
   <button className="nl-primary" onClick={()=>open(featured)}><Play size={14} fill="currentColor"/>{partial?"Rever exercícios":today||trial?"Começar treino":"Ver treino"}</button></div>
 {!trial&&<details><summary>Ver exercícios · {featured.exercises.length}</summary>{featured.exercises.map((ex,i)=><p key={i}>{ex.name} · {ex.reps}</p>)}</details>}
 </div>:<>
 {!trial&&<div className="nl-actions my-3"><button className="nl-chip" aria-pressed={!gym} onClick={()=>setGym(false)}>Em casa</button><button className="nl-chip" aria-pressed={gym} onClick={()=>setGym(true)}>No ginásio</button>
 <select className="nl-chip min-w-0" aria-label="Tempo disponível" value={limit} onChange={e=>setLimit(Number(e.target.value))}><option value={0}>Duração</option>{[20,30,45,60].map(n=><option key={n} value={n}>Até {n} min</option>)}</select></div>}
 {workouts.filter(w=>(w.place==="both"||w.place===(gym?"gym":"home"))&&(!limit||w.minutes<=limit)).map(w=>
 <button key={w.id} className="nl-line" onClick={()=>open(w)}><Dumbbell size={18} className="nl-gold"/><span><strong>{w.title}</strong><small>{w.id==="gluteos:B"?"Variação B · ":w.id.startsWith("inicio")?"Iniciação · ":""}≈ {w.minutes} min · {w.exercises.length} exercícios</small></span><ChevronRight size={16}/></button>)}
 </>}
 {selected&&<RecordSubmissionModal variant="sheet" compact heading={selected.title} closeLabel="Fechar" onClose={()=>select(null)}>
 <div className="nl nl-sheet">
 {current?<><small>Exercício {step+1} de {selected.exercises.length}</small>
 <h3 className="text-lg font-semibold">{current.name}</h3><strong className="nl-gold">{current.reps}</strong>
 {step===0&&current.dose&&<p className="nl-sub">Reserva tempo para aquecer antes de começar. A duração é uma estimativa com pausas.</p>}
 {current.dose&&<p className="nl-sub">RIR é o número de repetições que ainda conseguirias fazer com boa técnica.</p>}
 {current.note&&<p>{current.note}</p>}
 <Demo name={current.motion} key={current.motion}/>
 {current.dose&&today&&record&&<fieldset className="space-y-2"><legend className="font-semibold">As tuas séries · opcional</legend>
 {current.dose.hint&&<p className="nl-highlight">{current.dose.hint}</p>}
 {current.dose.last&&<p className="nl-sub">Último treino · {current.dose.last.map(e=>[e.kg!=null&&e.kg+" kg",e.reps!=null&&e.reps+" rep.",e.seconds!=null&&e.seconds+" s",e.rir!=null&&"RIR "+e.rir].filter(Boolean).join(" ")).filter(Boolean).join(" / ")}</p>}
 {entries[step].map((set,i)=><div key={i} className="flex items-center gap-2"><span>{i+1}.</span>{(["kg",current.dose!.timed?"seconds":"reps","rir"] as const).map(key=><label key={key} className="min-w-0 flex-1 text-xs">{({kg:"Kg",seconds:"Segundos",reps:"Rep.",rir:"RIR"})[key]}<input className="input w-full min-w-0" type="number" inputMode={key==="kg"?"decimal":"numeric"} min={key==="kg"||key==="rir"?0:1} max={key==="rir"?10:key==="seconds"?7200:key==="kg"?1000:999} step={key==="kg"?"any":1} value={set[key]??""} onChange={e=>{
 const v=e.currentTarget.valueAsNumber;
 write(all=>all.map((row,j)=>j!==step?row:row.map((r,n)=>n===i?{...r,[key]:Number.isFinite(v)?v:undefined}:r)))
 }}/></label>)}</div>)}
 <small>Guarda o registo no fim da sequência.</small></fieldset>}
 {!selected.id.includes("recovery")&&(current.dose||!selected.exercises.some(x=>x.dose))&&<p className="nl-sub">Descanso sugerido entre séries · {step===0?90:60} s</p>}</>:<p>Chegaste ao fim da sequência. O treino não foi registado automaticamente.</p>}
 {record&&!current&&record(selected,entries)}<div className="nl-actions mt-3">{step>0&&<button className="nl-chip" onClick={()=>setStep(step-1)}>Anterior</button>}
 {current?<button className="nl-primary" onClick={e=>{if(e.currentTarget.closest(".nl-sheet")?.querySelector<HTMLInputElement>("input:invalid")?.reportValidity()===false)return;setStep(step+1)}}>{step+1===selected.exercises.length?"Terminar treino":"Seguinte"}</button>:
 today&&!trial?<Link href="/app/dashboard#atividade-extra" className="nl-primary">Registar em «Treinei hoje»</Link>:<button className="nl-primary" onClick={()=>select(null)}>Voltar</button>}</div>
 </div></RecordSubmissionModal>}
 </>;
}
