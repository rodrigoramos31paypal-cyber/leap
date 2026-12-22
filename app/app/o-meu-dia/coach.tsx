"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
export {Settings} from "./questionnaire";
import {places,schedule,requirements,type Coach,type Routine} from "@/lib/nutrition/coaching";
import type {ClientWeekActivity} from "@/lib/nutrition/activity";



import {ProfileSummary} from "./program-profile";
import {Training} from "./training";
import {saveCoach} from "./coach-actions";
export function Guided({coach,activity,day,overview,workouts,onDay}:{onDay:(day:number)=>void;coach:Coach;activity:ClientWeekActivity;day:number;overview:boolean;workouts:Routine[]}){
 const [library,show]=useState(false),[error,fail]=useState(false),[busy,wait]=useState(false);
 const [share,setShare]=useState(true);
 const [done,finish]=useState("");
 const [completed,setCompleted]=useState(false);
 const router=useRouter(),date=activity.days[day],today=date===activity.today;
 const pts=activity.byDay.flat().filter(x=>x.kind==="pt").length;
 const plan=schedule(coach,activity,workouts),pick=plan[day],manual=coach.assignments.some(a=>a.slot===date&&a.payload.mode==="manual");
 const saved=coach.logs.find(l=>l.slot===date),log=saved?.payload;
 const partial=today&&log?.full===false&&saved?coach.assignments.find(a=>a.slot===date&&a.payload.workout?.id===log.id)?.payload.workout??workouts.find(w=>w.id===log.id):undefined;
 const pt=activity.byDay[day].some(a=>a.kind==="pt");
 const record=today&&!log&&!done?(w:Routine,entries?:import("@/lib/nutrition/program").SetEntry[][])=><form className="space-y-3" onSubmit={async e=>{
 e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);wait(true);
 const ok=await saveCoach({day:date,id:w.id,entries,full:f.get("state")==="full",effort:f.get("effort"),note:f.get("note"),share}).catch(()=>null);
 wait(false);fail(!ok);if(ok){finish(w.title+" · "+(f.get("state")==="full"?"Concluído":"Parcial"));router.refresh()}
 }}><h3>Como correu o treino?</h3>
 <select required name="state" defaultValue="" className="input w-full"><option value="">Escolhe o resultado</option><option value="full">Concluído</option><option value="part">Parcial</option></select>
 <select name="effort" className="input w-full"><option value="">Esforço (opcional)</option>{["Leve","Moderado","Exigente"].map(t=><option key={t}>{t}</option>)}</select>
 <textarea className="input w-full" name="note" maxLength={500} placeholder="Como te sentiste?"/>
 {coach.prefs?.payload.performance&&share&&<p className="nl-sub">As séries deste treino serão partilhadas com o João.</p>}
 {coach.prefs?.payload.history&&<label className="flex items-center gap-2"><input type="checkbox" checked={share} onChange={()=>setShare(!share)}/>Partilhar este registo com o João</label>}
 <p className="nl-sub">{coach.prefs?.payload.feedback&&share?"O João verá o teu comentário.":"Comentário privado."} Para pontuar, envia o comprovativo em «Treinei hoje».</p>
 {error&&<p role="alert">Não foi possível confirmar o registo. Verifica o teu plano.</p>}<button disabled={busy} className="nl-primary">Guardar treino</button></form>:undefined;
 return <>
 {!overview&&<><div className="nl-tabs mb-3">{["O meu plano","Biblioteca"].map((t,i)=><button key={t} aria-pressed={library===!!i} onClick={()=>show(!!i)}>{t}</button>)}</div>
 {!library&&coach.prefs&&<ProfileSummary prefs={coach.prefs.payload}/>}
 {!library&&<div className="nl-highlight mb-2">Esta semana · {pts} {pts===1?"sessão":"sessões"} PT · {coach.logs.filter(x=>x.payload.full).length} extras concluídos
 {plan.map((a,i)=>{
 const logged=coach.logs.find(l=>l.slot===activity.days[i])?.payload;
 const label=logged?logged.title+(logged.full?" · Concluído":" · Parcial"):activity.byDay[i].some(x=>x.kind==="pt")?"Sessão com PT":a?a.workout.title+" · "+a.workout.minutes+" min":"";
 return label&&<button type="button" className="nl-week-pick" key={i} aria-pressed={i===day} onClick={()=>onDay(i)}><span>{["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][i]} {activity.days[i].slice(8)} · {label}{a&&coach.prefs?.payload.place==="both"&&!logged?" · "+places[a.workout.place]:""}</span><span aria-hidden="true">›</span></button>
 })}</div>}</>}
 {(done||log)&&<p className="nl-highlight">{done||log?.title+" · "+(log?.full?"Concluído":"Parcial")}</p>}
 {partial&&saved&&!library&&!completed&&<>
 <Training partial workouts={[partial]} featuredId={partial.id} overview suggest trial={false} today={today}/>
 <button className="nl-chip mt-3 w-full" disabled={busy} onClick={async()=>{
 if(busy)return;
 wait(true);
 const ok=await saveCoach({day:date,id:partial.id,resume:saved.revision}).catch(()=>null);
 wait(false);fail(!ok);
 if(ok){setCompleted(true);finish(partial.title+" · Concluído");router.refresh()}
 }}>Já terminei este treino</button>
 {error&&<p role="alert">Não foi possível confirmar. Atualiza o plano.</p>}</>}
 {coach.prefs?.payload.program&&!coach.prefs.payload.program.track&&!manual?<p className="nl-sub">A aguardar orientação do João.</p>:library?<Training workouts={workouts} featuredId="" overview={false} suggest={false} trial={false} today={today} record={record}/>:!done&&!log&&pick?<><p className="nl-sub">{manual?"Definido pelo João":"Sugestão automática"} · {pick.workout.program?places[pick.workout.place]:requirements(pick.workout)}</p>{pick.note&&<p className="my-2">{pick.note}</p>}<Training workouts={[pick.workout]} featuredId={pick.workout.id} overview suggest trial={false} today={today} record={record}/></>:!overview&&!done&&!log&&<p className="nl-sub">{activity.unavailable?"Agenda indisponível.":pt?"Hoje tens PT. Seleciona outro dia para veres o treino.":!plan.some(Boolean)&&coach.prefs&&!coach.logs.length?"Sem dias ou treinos compatíveis esta semana. Revê o tempo, material e preferências ou consulta a biblioteca.":"Sem treino planeado. Podes escolher na biblioteca."}</p>}
 </>
}
