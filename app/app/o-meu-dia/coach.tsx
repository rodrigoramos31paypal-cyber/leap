"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
export {Settings} from "./questionnaire";
import {places,schedule,requirements,type Coach,type Routine} from "@/lib/nutrition/coaching";
import type {ClientWeekActivity} from "@/lib/nutrition/activity";



import Image from "next/image";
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
 const stamp=(i:number)=>["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][i]+" "+activity.days[i].slice(8);
 const nextIndex=plan.findIndex((a,i)=>i>day&&a&&!coach.logs.some(l=>l.slot===activity.days[i]));
 const upcoming=plan[nextIndex]?.workout;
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
 </>}
 {!library&&!overview&&pt&&<div className="lp-pt"><strong>{today?"Hoje tens sessão com o João":"Sessão com o João"}</strong><small>Sem treino extra neste dia.</small></div>}
 {!library&&!overview&&!pick&&!log&&upcoming&&<div className="lp-training lp-focus">
 <Image unoptimized src="/images/studio/treino-cordas.webp" width={340} height={240} alt=""/>
 <div><p>Próximo treino</p><strong>{upcoming.title}</strong>
 <p>{stamp(nextIndex)} · {places[upcoming.place]} · {upcoming.minutes} min</p>
 <button className="nl-primary" onClick={()=>onDay(nextIndex)}>Ver treino →</button></div></div>}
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
 {coach.prefs?.payload.program&&!coach.prefs.payload.program.track&&!manual?<p className="nl-sub">A aguardar orientação do João.</p>:library?<Training workouts={workouts} featuredId="" overview={false} suggest={false} trial={false} today={today} record={record}/>:!done&&!log&&pick?<><p className="nl-sub">{manual?"Definido pelo João":"Sugestão automática"} · {pick.workout.program?places[pick.workout.place]:requirements(pick.workout)}</p>{pick.note&&<p className="my-2">{pick.note}</p>}<Training workouts={[pick.workout]} featuredId={pick.workout.id} overview suggest trial={false} today={today} record={record}/></>:!overview&&!done&&!log&&!pt&&!upcoming&&<p className="nl-sub">{activity.unavailable?"Agenda indisponível.":!plan.some(Boolean)&&coach.prefs&&!coach.logs.length?"Sem dias ou treinos compatíveis esta semana. Revê o tempo, material e preferências ou consulta a biblioteca.":"Sem treino planeado. Podes escolher na biblioteca."}</p>}

 {!overview&&!library&&<>
 <div className="lp-week-title"><h3>Esta semana</h3><small>{pts} PT · {coach.logs.filter(x=>x.payload.full).length} extras concluídos</small></div>
 {plan.map((a,i)=>{
 const logged=coach.logs.find(l=>l.slot===activity.days[i])?.payload;
 const session=activity.byDay[i].some(x=>x.kind==="pt");
 if(!session&&!a&&!logged)return null;
 const title=logged?.title??(session?"Sessão com o João":a?.workout.title);
 const sub=logged?(logged.full?"✓ Concluído":"Parcial"):session?"Estúdio":a?places[a.workout.place]+" · "+a.workout.minutes+" min":"";
 return <button type="button" className="nl-week-pick" key={i} aria-pressed={i===day} onClick={()=>onDay(i)}>
 <Image unoptimized width={64} height={48} alt="" src={session?"/images/studio/treino-cordas.webp":a?.workout.place==="gym"?"/images/studio/zona-forca.webp":"/images/studio/treino-cordas.webp"}/>
 <span><strong>{title}</strong><small>{stamp(i)} · {sub}</small></span><span aria-hidden="true">›</span></button>
 })}
 {coach.logs.length+Number(coach.previous?.length??0)>0&&<details className="my-4"><summary>Histórico de treinos</summary>
 {[...coach.logs,...(coach.previous??[])].map(({slot,payload:l})=><div key={slot} className="my-3"><strong>{slot.split("-").reverse().join("/")} · {l.title}</strong> · {l.full?"Concluído":"Parcial"}
 {l.performance?.map(ex=><p key={ex.key}>{ex.name} · {ex.sets.map(e=>[e.kg!=null?e.kg+" kg":"",e.reps?e.reps+" rep.":"",e.seconds?e.seconds+" s":""].filter(Boolean).join(" × ")).join(" / ")}</p>)}</div>)}</details>}
 </>}
 </>
}
