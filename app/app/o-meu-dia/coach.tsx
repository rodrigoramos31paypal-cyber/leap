"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {RecordSubmissionModal} from "@/components/record-submission-modal";
import {initial,places,schedule,requirements,type Coach,type Prefs,type Routine} from "@/lib/nutrition/coaching";
import type {ClientWeekActivity} from "@/lib/nutrition/activity";
import {Preferences} from "./plan-options";
import type {Plan} from "@/lib/nutrition/planner";
import type {Recipe} from "@/lib/nutrition/catalog-types";
import {Training} from "./training";
import {saveCoach} from "./coach-actions";
export function Settings({coach,privacy,recipes,plan,apply,reference}:{coach:Coach;privacy?:boolean;recipes:Recipe[];plan:Plan;apply:(next:Plan)=>void;reference:()=>void}){
 const router=useRouter();
 const [step,go]=useState(privacy?3:0),[p,set]=useState(coach.prefs?.payload??initial);
 const [busy,wait]=useState(false),[error,fail]=useState(false);
 const [rev,version]=useState(coach.prefs?.revision);
 function choice(label:string,key:keyof Prefs,values:(string|number)[]){
 return <fieldset className="mb-4"><legend className="mb-2 font-semibold">{label}</legend><div className="flex flex-wrap gap-2">{values.map(v=><button key={v} className="nl-chip" aria-pressed={p[key]===v} onClick={()=>set({...p,[key]:v})}>{places[v]??v}</button>)}</div></fieldset>}
 async function save(){
 wait(true);const revision=await saveCoach({prefs:p,revision:rev}).catch(()=>null);wait(false);fail(!revision);
 if(revision){version(revision);go(0);router.refresh()}
 }
 return <><div className="flex justify-between gap-2 py-2 text-sm"><button className="nl-gold" onClick={()=>go(1)}>{rev?"Preferências LEAP+":"Preparar o meu plano"} ›</button><button onClick={()=>go(3)}>Partilha com o João ›</button></div>
 {step>0&&<RecordSubmissionModal variant="sheet" compact heading={["","O meu treino","Alimentação","Partilha com o João"][step]} closeLabel="Fechar" onClose={()=>{if(!busy){set(coach.prefs?.payload??initial);go(0)}}}>
 <div className="nl nl-sheet"><p className="nl-sub mb-3">Passo {step} de 3</p>
 {step===1&&<>{choice("Objetivo","goal",["Força","Resistência","Mobilidade"])}{choice("Onde treinas?","place",Object.keys(places))}{choice("Material em casa","equipment",["Sem material","Material doméstico","Halteres","Elástico"])}{choice("Minutos disponíveis","minutes",[10,15,20,25])}{choice("Treinos extra por semana","count",[1,2,3])}<p className="nl-sub">As sugestões respeitam os teus dias de PT. Podes sempre escolher na biblioteca.</p></>}
 {step===2&&<Preferences recipes={recipes} plan={plan} apply={next=>{apply(next);go(3)}} reference={()=>{go(0);reference()}} expires={null}/>}
 {step===3&&<>{([["history","Treinos registados e datas"],["feedback","Esforço e comentários"],["food","Plano semanal de refeições"],["reference","Referência diária e macros"]] as const).map(([k,label])=><label key={k} className="flex justify-between gap-2 border-b border-neutral-500/30 py-4">{label}<input type="checkbox" className="size-5 accent-yellow-500" checked={p[k]} disabled={k==="feedback"&&!p.history} onChange={()=>set({...p,[k]:!p[k],...(k==="history"&&p.history?{feedback:false}:{})})}/></label>)}
 <p className="nl-sub my-3">Podes retirar a partilha quando quiseres. Só inclui treinos que decidiste partilhar. O João vê sempre as preferências de treino e os treinos que te atribuiu. O plano não indica o que comeste.</p></>}
 {error&&<p role="alert">Não foi possível guardar. Reabre a página e confirma as preferências.</p>}
 <div className="nl-actions">{step>1&&<button className="nl-chip" disabled={busy} onClick={()=>go(step-1)}>Voltar</button>}<button className="nl-primary" disabled={busy} onClick={()=>step===3?void save():go(step+1)}>{step===3?"Guardar preferências":step===2?"Manter alimentação atual":"Continuar"}</button></div></div></RecordSubmissionModal>}</>
}
export function Guided({coach,activity,day,overview,workouts}:{coach:Coach;activity:ClientWeekActivity;day:number;overview:boolean;workouts:Routine[]}){
 const [library,show]=useState(false),[error,fail]=useState(false),[busy,wait]=useState(false);
 const [share,setShare]=useState(true);
 const [done,finish]=useState("");
 const router=useRouter(),date=activity.days[day],today=date===activity.today;
 const plan=schedule(coach,activity,workouts),pick=plan[day],manual=coach.assignments.some(a=>a.slot===date&&a.payload.mode==="manual");
 const log=coach.logs.find(l=>l.slot===date)?.payload;
 const pt=activity.byDay[day].some(a=>a.kind==="pt");
 const record=today&&!log&&!done?(w:Routine)=><form className="space-y-3" onSubmit={async e=>{
 e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);wait(true);
 const ok=await saveCoach({day:date,id:w.id,full:f.get("state")==="full",effort:f.get("effort"),note:f.get("note"),share}).catch(()=>null);
 wait(false);fail(!ok);if(ok){finish(w.title+" · "+(f.get("state")==="full"?"Concluído":"Parcial"));router.refresh()}
 }}><h3>Como correu o treino?</h3>
 <select required name="state" defaultValue="" className="input w-full"><option value="">Escolhe o resultado</option><option value="full">Concluído</option><option value="part">Parcial</option></select>
 <select name="effort" className="input w-full"><option value="">Esforço (opcional)</option>{["Leve","Moderado","Exigente"].map(t=><option key={t}>{t}</option>)}</select>
 <textarea className="input w-full" name="note" maxLength={500} placeholder="Como te sentiste?"/>
 {coach.prefs?.payload.history&&<label className="flex items-center gap-2"><input type="checkbox" checked={share} onChange={()=>setShare(!share)}/>Partilhar este registo com o João</label>}
 <p className="nl-sub">{coach.prefs?.payload.feedback&&share?"O João verá o teu comentário.":"Comentário privado."} Para pontuar, envia o comprovativo em «Treinei hoje».</p>
 {error&&<p role="alert">Não foi possível confirmar o registo. Verifica o teu plano.</p>}<button disabled={busy} className="nl-primary">Guardar treino</button></form>:undefined;
 return <>
 {!overview&&<><div className="nl-tabs mb-3">{["O meu plano","Biblioteca"].map((t,i)=><button key={t} aria-pressed={library===!!i} onClick={()=>show(!!i)}>{t}</button>)}</div>
 {!library&&<div className="nl-highlight mb-2">Esta semana · {activity.byDay.flat().filter(x=>x.kind==="pt").length} sessões PT · {coach.logs.filter(x=>x.payload.full).length} extras concluídos
 {plan.map((a,i)=>{
 const logged=coach.logs.find(l=>l.slot===activity.days[i])?.payload;
 const label=logged?logged.title+(logged.full?" · Concluído":" · Parcial"):activity.byDay[i].some(x=>x.kind==="pt")?"Sessão com PT":a?a.workout.title+" · "+a.workout.minutes+" min":"";
 return label&&<p key={i} className="nl-sub">{["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][i]} {activity.days[i].slice(8)} · {label}</p>
 })}</div>}</>}
 {(done||log)&&<p className="nl-highlight">{done||log?.title+" · "+(log?.full?"Concluído":"Parcial")}</p>}
 {library?<Training workouts={workouts} featuredId="" overview={false} suggest={false} trial={false} today={today} record={record}/>:!done&&!log&&pick?<><p className="nl-sub">{manual?"Definido pelo João":"Sugestão automática"} · {requirements(pick.workout)}</p>{pick.note&&<p className="my-2">{pick.note}</p>}<Training workouts={[pick.workout]} featuredId={pick.workout.id} overview suggest trial={false} today={today} record={record}/></>:!overview&&!done&&!log&&<p className="nl-sub">{activity.unavailable?"Agenda indisponível.":pt?"Dia de PT. Sem sugestão extra.":"Sem treino planeado. Podes escolher na biblioteca."}</p>}
 </>
}
