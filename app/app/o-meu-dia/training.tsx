"use client";
import {useEffect,useRef,useState} from "react";
import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import {ChevronRight,Dumbbell,Play} from "lucide-react";
import {RecordSubmissionModal} from "@/components/record-submission-modal";

export type Workout={id:string;title:string;minutes:number;place:string;exercises:{name:string;motion:string;reps:string;note?:string}[]};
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
export function Training({record,workouts,overview,suggest,trial,today,featuredId}:{record?:(w:Workout)=>React.ReactNode;featuredId:string;workouts:Workout[];overview:boolean;suggest:boolean;trial:boolean;today:boolean}){
 const [gym,setGym]=useState(false);
 const [selected,select]=useState<Workout|null>(null);
 const [step,setStep]=useState(0);
 const [limit,setLimit]=useState(0);
 const open=(w:Workout)=>{select(w);setStep(0);};
 const featured=workouts.find(w=>w.id===featuredId);
 const current=selected?.exercises[step];
 if(overview&&(!suggest||!featured))return null;
 return <>
 {overview&&featured?<div className="lp-training">
   <Image src="/images/nutricao/treino.webp" alt="" width={340} height={240} unoptimized/>
   <div><p>{trial?"Treino grátis":"Treino sugerido"}</p><strong>{featured.title}</strong>
   <p>≈ {featured.minutes} min · {featured.place==="gym"?"Ginásio":featured.place==="both"?"Casa ou ginásio":"Em casa"}</p>
   <button className="nl-primary" onClick={()=>open(featured)}><Play size={14} fill="currentColor"/>Começar treino</button></div>
 </div>:<>
 {!trial&&<div className="nl-actions my-3"><button className="nl-chip" aria-pressed={!gym} onClick={()=>setGym(false)}>Em casa</button><button className="nl-chip" aria-pressed={gym} onClick={()=>setGym(true)}>No ginásio</button>
 <select className="nl-chip min-w-0" aria-label="Tempo disponível" value={limit} onChange={e=>setLimit(Number(e.target.value))}><option value={0}>Duração</option>{[10,15,20,25].map(n=><option key={n} value={n}>Até {n} min</option>)}</select></div>}
 {workouts.filter(w=>(w.place==="both"||w.place===(gym?"gym":"home"))&&(!limit||w.minutes<=limit)).map(w=>
 <button key={w.id} className="nl-line" onClick={()=>open(w)}><Dumbbell size={18} className="nl-gold"/><span><strong>{w.title}</strong><small>{w.id==="gluteos:B"?"Variação B · ":w.id.startsWith("inicio")?"Iniciação · ":""}≈ {w.minutes} min · {w.exercises.length} exercícios</small></span><ChevronRight size={16}/></button>)}
 </>}
 {selected&&<RecordSubmissionModal variant="sheet" compact heading={selected.title} closeLabel="Fechar" onClose={()=>select(null)}>
 <div className="nl nl-sheet">
 {current?<><small>Exercício {step+1} de {selected.exercises.length}</small>
 <h3 className="text-lg font-semibold">{current.name}</h3><strong className="nl-gold">{current.reps}</strong>
 {current.note&&<p>{current.note}</p>}
 <Demo name={current.motion} key={current.motion}/>
 {!selected.id.includes("recovery")&&<p className="nl-sub">Descanso sugerido entre séries · {step===0?90:60} s</p>}</>:<p>Chegaste ao fim da sequência. O treino não foi registado automaticamente.</p>}
 {record&&!current&&record(selected)}<div className="nl-actions mt-3">{step>0&&<button className="nl-chip" onClick={()=>setStep(step-1)}>Anterior</button>}
 {current?<button className="nl-primary" onClick={()=>setStep(step+1)}>{step+1===selected.exercises.length?"Terminar treino":"Seguinte"}</button>:
 today&&!trial?<Link href="/app/dashboard#atividade-extra" className="nl-primary">Registar em «Treinei hoje»</Link>:<button className="nl-primary" onClick={()=>select(null)}>Voltar</button>}</div>
 </div></RecordSubmissionModal>}
 </>;
}
