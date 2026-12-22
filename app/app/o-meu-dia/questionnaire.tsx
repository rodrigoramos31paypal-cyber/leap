"use client";
import {useState,useEffect} from "react";
import {useRouter} from "next/navigation";
import {ArrowLeft,Check,ChevronRight,Dumbbell,Utensils,Timer,CalendarDays,ShieldCheck,ClipboardCheck,Target,House,Building2,Coffee,Sun,Pencil} from "lucide-react";
import {RecordSubmissionModal} from "@/components/record-submission-modal";
import {initial,type Coach,type Prefs} from "@/lib/nutrition/coaching";
import {equipmentOptions,tracks} from "@/lib/nutrition/foco/engine.cjs";
import {buildPlan,avoid,extraFoods,toggle,type Plan} from "@/lib/nutrition/planner";
import type {Recipe} from "@/lib/nutrition/catalog-types";
import {recommend} from "./program-profile";
import {saveCoach} from "./coach-actions";

type Props={coach:Coach;step:number;go:(n:number)=>void;recipes:Recipe[];plan:Plan;apply:(next:Plan)=>Promise<boolean|undefined>|undefined;status:string;retry:()=>void;navigate:(area:"Treinos"|"Alimentação")=>void};
const privacy=[["history","Treinos e datas"],["performance","Séries, cargas e repetições"],["feedback","Esforço e comentários"],["food","Plano de refeições"],["reference","Calorias e macros"]] as const;
const questions={
 meals:"Quantas refeições preferes por dia?",omit:"O que preferes evitar?",mode:"Como queres começar?",goal:"Qual é o teu objetivo?",stats:"Quais são as tuas medidas?",activity:"Como é o teu dia a dia?",eligible:"Precisas de acompanhamento individual?",sex:"Queres estimar calorias e macros?",experience:"Há quanto tempo treinas?",focus:"O que queres trabalhar?",limits:"Tens alguma limitação?",place:"Onde vais treinar nos dias sem PT?",homeGear:"Que material tens em casa?",gear:"Que material tens disponível?",minutes:"Quanto tempo tens para treinar?",count:"Quantos treinos extra queres por semana?",share:"O que queres partilhar com o João?",review:"Está tudo ao teu gosto?",quick:"Qual é a tua prioridade?",level:"Qual é o teu nível?",location:"Onde vais treinar?",material:"Que material tens em casa?"
};
type Key=keyof typeof questions;
export function Settings(props:Props){
 const [draft,setDraft]=useState(false);
 const [complete,finish]=useState(false);
 useEffect(()=>{if(complete){const timer=setTimeout(()=>finish(false),3000);return ()=>clearTimeout(timer)}},[complete]);
 if(complete&&!props.step)return <div role="status" className="nl-highlight mb-3"><strong>Preferências guardadas</strong><p>Consulta o teu plano ou abre as refeições de hoje.</p><div className="nl-actions mt-2"><button className="nl-chip" onClick={()=>{finish(false);props.navigate("Alimentação")}}>Ver refeições</button><button className="nl-chip" onClick={()=>finish(false)}>Fechar</button></div></div>;
 if(!props.step&&!draft)return null;
 return <Wizard key={props.step===3?"privacy":"plan"} {...props} keep={b=>{setDraft(b);if(!b&&props.step!==3)finish(true)}}/>;
}
function Wizard({coach,step,go,recipes,plan,apply,status,retry,navigate,keep}:Props&{keep:(b:boolean)=>void}){
 const router=useRouter();
 const [p,set]=useState<Prefs>(coach.prefs?.payload??initial);
 const [food,diet]=useState(plan.prefs);
 const [a,answer]=useState<Record<string,string>>({age:coach.age?String(coach.age):"",goal:p.program?.goal??"",focus:p.program?.focus??"",place:p.place==="both"?"both":p.place==="gym"?"ginasio":"casa"});
 const [homeGear,homeEquip]=useState<string[]>(p.program?.homeGear??[]);
 const [gear,equip]=useState<string[]>(p.program?.gear??[]);
 const [mode,choose]=useState(""),[page,show]=useState<Key>(step===3?"share":"meals");
 const [busy,wait]=useState(false),[error,fail]=useState(""),[editing,edit]=useState(false);
 const only=step===3,full=mode==="full";
 const path:Key[]=only?["share","review"]:["meals","omit","mode",...(full?["goal","stats","activity","eligible",...(a.eligible==="yes"?["sex"]:[]),"experience","focus","limits","place",...(a.place==="both"?["homeGear"]:[]),"gear"]:mode==="quick"?["quick","level","location",...(p.place==="gym"?[]:["material"])]:[]) as Key[],"minutes","count","share","review"];
 const i=path.indexOf(page),last=page==="review",sharing=page==="share";
 const meal=page==="meals"||page==="omit";
 const stage=last?5:sharing?4:meal?1:["mode","stats","activity","goal","eligible","sex"].includes(page)?2:3;
 const stages=only?[4,5]:[1,2,3,4,5];
 const [restored,resume]=useState(false);
 const draftKey=!only&&!coach.prefs?coach.draftKey:undefined;
 const [loaded,ready]=useState(false);
 useEffect(()=>{
  if(!draftKey)return;
  try{
   const draft=JSON.parse(localStorage.getItem(draftKey)??"null");
   if(!draft||!Number.isFinite(draft.time)||Date.now()-draft.time>86400000||draft.time>Date.now())return;
   if(draft.count===3||draft.count===4)diet(old=>({...old,count:draft.count}));
   if([20,30,45,60].includes(draft.minutes))set(old=>({...old,minutes:draft.minutes,count:[1,2,3].includes(draft.sessions)?draft.sessions:old.count}));
   if(draft.page==="omit"||draft.page==="mode"){
    show(draft.page);resume(true);
   }
  }catch{}finally{ready(true)}
 },[draftKey]);
 useEffect(()=>{
  if(!draftKey||!loaded)return;
  try{
   // Never cache health data, body measurements, dietary restrictions or consent.
   const checkpoint=page==="meals"?"meals":page==="omit"||food.omit.length||food.excludeTags?.length?"omit":"mode";
   localStorage.setItem(draftKey,JSON.stringify({time:Date.now(),page:checkpoint,count:food.count,minutes:p.minutes,sessions:p.count}));
  }catch{}
 },[loaded,draftKey,page,food,p.minutes,p.count]);
 const result=full&&a.place&&a.limits&&a.age?recommend(p,a,gear,homeGear):undefined;
 const pref=result?.profile??p;
 const nextPlan=only?plan:buildPlan(recipes,plan.monday,plan,{prefs:food});
 const to=(k:Key)=>{fail("");resume(false);show(k)};
 const next=()=>{if(editing){edit(false);to("review")}else to(path[i+1])};
 const back=()=>{if(editing&&page==="omit"&&!nextPlan){to("meals");return}if(editing){edit(false);to("review")}else if(i>0)to(path[i-1])};
 const Icon=last?ClipboardCheck:sharing?ShieldCheck:meal||page==="sex"?Utensils:page==="minutes"?Timer:page==="count"?CalendarDays:page==="goal"?Target:Dumbbell;
 const options=(pairs:string[][],pick:(key:string)=>void,current?:string)=>pairs.map(([key,label,desc],idx)=>{
 const Glyph=page==="meals"?(idx?Coffee:Sun):page==="place"?(idx?Building2:House):Icon;
 return <button className="lq-row" key={key} aria-pressed={key===current} onClick={()=>pick(key)}><Glyph size={20}/><span><span>{label}</span>{desc&&<small>{desc}</small>}</span>{current===key?<Check size={18}/>:<ChevronRight size={18}/>}</button>});
 const single=(pairs:string[][])=>options(pairs,key=>{
 answer({...a,[page]:key,...(page==="eligible"&&key==="no"?{sex:""}:{})});
 if(page==="place"&&a.place!==key){equip([]);homeEquip([])}
 if(page==="place")to(key==="both"?"homeGear":"gear");else if(page==="eligible")to(key==="yes"?"sex":"experience");else next();
 },a[page]);
 const multi=(pairs:string[][],value:string[],change:(x:string[])=>void)=><div className="nl-chips">{pairs.map(([key,label])=><button key={key} className="nl-chip" aria-pressed={value.includes(key)} onClick={()=>change(toggle(value,key))}>{value.includes(key)?"✓ ":""}{label}</button>)}</div>;
 const advance=(text="Continuar")=><button className="nl-primary mt-3" onClick={next}>{text} →</button>;
 const review=(k:Key,name:string,value:string)=><button className="lq-row" onClick={()=>{edit(k!=="mode");to(k)}}><span><small>{name}</small><span>{value}</span></span><Pencil size={16}/></button>;
 async function save(){
 if(busy||!nextPlan||status!=="idle")return;
 wait(true);fail("");
 try{
 if(!only){
 const changed=JSON.stringify(food)!==JSON.stringify(plan.prefs);
 const ref=full?(result?.ref??null):plan.reference;
 if((changed||ref!==plan.reference)&&!await apply({...nextPlan,reference:ref})){fail("Não foi possível guardar a alimentação. Confirma a ligação e tenta novamente.");return}
 }
 const revision=await saveCoach({prefs:pref,revision:coach.prefs?.revision});
 if(!revision){fail("Não foi possível guardar as preferências. Confirma o plano alimentar antes de tentar novamente.");return}
 if(draftKey)try{localStorage.removeItem(draftKey)}catch{}
 keep(false);go(0);if(!only)navigate("Treinos");router.refresh();
 }catch{fail("Não foi possível guardar tudo. Tenta novamente.")}finally{wait(false)}
 }
 if(!step)return null;
 return <RecordSubmissionModal key={page} variant="task" heading="LEAP+" closeLabel="Fechar" onClose={()=>{if(!busy){keep(!only);go(0)}}}>
 <div className="nl nl-sheet lq">
 <div className="flex items-center gap-2">{i>0&&<button disabled={busy} aria-label="Voltar" className="grid size-11 place-items-center" onClick={back}><ArrowLeft size={19}/></button>}<div className="flex flex-1 gap-1">{stages.map(k=><span key={k} className="h-1 flex-1 rounded-full" style={{background:k<=stage?"var(--n-btn)":"var(--n-edge)"}}/>)}</div></div>
 <div className="lq-hero"><Icon size={28}/></div>
 <div className="nl-gold text-center text-xs uppercase tracking-widest">{last?"Resumo":sharing?"Privacidade":meal?"Alimentação":["mode","stats","activity","goal","eligible","sex"].includes(page)?"Perfil":"Treinos"} · {stages.indexOf(stage)+1} de {stages.length}</div>
 <h3>{a.place==="both"&&page==="gear"?"Que material tens no ginásio?":questions[page]}</h3>
 {restored&&<p>Recuperámos as preferências básicas neste dispositivo. Volta a confirmar as respostas privadas.</p>}
 {page==="meals"&&options([["3","3 refeições","Pequeno-almoço, almoço e jantar"],["4","4 refeições","Inclui também um lanche"]],k=>{diet({...food,count:k==="3"?3:4});if(editing)to("omit");else next()},String(food.count))}
 {page==="omit"&&<>{multi(avoid.map(x=>[x,x]),food.omit,omit=>diet({...food,omit}))}<details><summary>Mais filtros</summary>{multi(Object.entries(extraFoods),food.excludeTags??[],excludeTags=>diet({...food,excludeTags}))}</details><p>Se tens alergias, confirma sempre os ingredientes e os rótulos.</p>{nextPlan?advance():<p role="alert">Faltam receitas compatíveis. Revê os filtros ou volta ao número de refeições.</p>}</>}
 {page==="mode"&&options([...(coach.prefs?[["keep","Manter o meu perfil","Ajustar apenas o tempo e a frequência"]]:[]),["full","Personalizar o plano de força","Adaptar exercícios ao teu nível e material"],["quick","Sugestões rápidas","Escolher treinos da biblioteca"]],k=>{choose(k);if(k==="keep")set(coach.prefs!.payload);if(k==="quick")set({...p,program:undefined});to(k==="full"?"goal":k==="quick"?"quick":"minutes")})}
 {page==="goal"&&single([["perder","Perder gordura"],["ganhar","Ganhar massa muscular"],["manter","Manter a forma"]])}
 {page==="stats"&&<form className="nl-form" onSubmit={e=>{e.preventDefault();next()}}><p>{coach.age?"Confirma a idade calculada a partir do perfil. ":""}Usamos estes dados para adaptar a recomendação. As medidas ficam apenas neste formulário.</p>{([["age","Idade",1,110],["height","Altura (cm)",100,250],["weight","Peso (kg)",25,350]] as const).map(([k,t,min,max])=><label key={k}>{t}<input required type="number" inputMode={k==="age"?"numeric":"decimal"} min={min} max={max} step={k==="age"?1:0.1} value={a[k]??""} onChange={e=>answer({...a,[k]:e.target.value})}/></label>)}<button className="nl-primary">Continuar →</button></form>}
 {page==="activity"&&single([["sedentary","Passo o dia sentado"],["low","Pouco ativo"],["moderate","Moderadamente ativo"],["high","Muito ativo"]])}
 {page==="eligible"&&single([["yes","Sou adulto e não tenho necessidades específicas"],["no","Preciso de acompanhamento individual"]])}
 {page==="sex"&&<><p>O cálculo é opcional e não altera as porções. Escolhe o sexo para a estimativa ou avança sem calcular.</p>{single([["female","Feminino"],["male","Masculino"],["","Não calcular"]])}</>}
 {page==="experience"&&single([["nunca","Nunca treinei"],["parado","Regresso após uma pausa"],["menos1","Menos de um ano"],["mais1","Um ano ou mais"]])}
 {page==="focus"&&single([["corpo","Corpo inteiro"],["gluteos","Pernas e glúteos"]])}
 {page==="limits"&&single([["nenhuma","Nenhuma"],["dor","Dor ou lesão"],["medica","Restrição médica"]])}
 {page==="place"&&single([["casa","Em casa"],["ginasio","No ginásio"],["both","Em casa e no ginásio"]])}
 {page==="homeGear"&&<>{multi(equipmentOptions.casa,homeGear,homeEquip)}{advance(homeGear.length?"Continuar":"Sem material")}</>}
 {page==="gear"&&<>{multi(equipmentOptions[a.place==="casa"?"casa":"ginasio"],gear,equip)}{advance(gear.length?"Continuar":"Sem material")}</>}
 {page==="quick"&&options(["Força","Resistência","Mobilidade"].map(v=>[v,v]),goal=>{set({...p,goal});next()},p.goal)}
 {page==="level"&&options(["Iniciante","Intermédio","Avançado"].map(v=>[v,v]),experience=>{set({...p,experience});next()},p.experience)}
 {page==="location"&&options([["home","Em casa"],["gym","No ginásio"],["both","Em casa e no ginásio"]],place=>{set({...p,place});to(place==="gym"?"minutes":"material")},p.place)}
 {page==="material"&&options(["Sem material","Material doméstico","Halteres","Elástico"].map(v=>[v,v]),equipment=>{set({...p,equipment});next()},p.equipment)}
 {page==="minutes"&&<><p>Escolhe o tempo máximo, incluindo pausas. O treino pode terminar mais cedo.</p>{options([20,30,45,60].map(n=>[String(n),n+" min"]),v=>{set({...p,minutes:Number(v),timedPlan:true});next()},String(p.minutes))}</>}
 {page==="count"&&<><p>Reservamos os dias de PT para treinares com o João.</p>{options([1,2,3].map(n=>[String(n),n===1?"1 treino":n+" treinos"]),v=>{set({...p,count:Number(v)});next()},String(p.count))}</>}
 {sharing&&<>{privacy.map(([k,label])=><label className="flex min-h-12 items-center justify-between gap-3" key={k}>{label}<input type="checkbox" className="size-5 accent-yellow-500" checked={!!p[k]} disabled={!p.history&&(k==="feedback"||k==="performance")} onChange={()=>set({...p,[k]:!p[k],...(k==="history"&&p.history?{performance:false,feedback:false}:{})})}/></label>)}<p>O João vê as preferências de treino e os treinos que atribuiu. Podes retirar a partilha quando quiseres.</p>{advance("Rever escolhas")}</>}
 {last&&<fieldset disabled={busy}>{!only&&<>{review("meals","Alimentação",food.count+" refeições por dia")}{review("omit","Evitar",[...food.omit,...(food.excludeTags??[]).map(t=>extraFoods[t as keyof typeof extraFoods])].join(", ")||"Sem exclusões")}{review("mode","Treino",pref.place==="both"&&(!pref.program||pref.program.track)?"Casa e ginásio":pref.program?pref.program.track?tracks[pref.program.track]+" · "+(pref.place==="home"?"Casa":"Ginásio"):"Acompanhamento individual":pref.goal)}{review("minutes","Tempo disponível","Até "+p.minutes+" min")}{review("count","Treinos extra por semana",String(p.count))}{full&&a.sex&&<p>{result?.ref?"Referência diária estimada de "+result.ref.kcal+" kcal":"Sem estimativa disponível para este perfil."}</p>}{full&&!a.sex&&plan.reference&&<p>A referência diária anterior será removida.</p>}</>}
 {review("share","Partilha com o João",privacy.filter(([k])=>p[k]).map(([,t])=>t).join(", ")||"Privado")}
 {status!=="idle"&&<p>{status==="saving"?"A guardar alimentação…":"Não foi possível guardar a alimentação."}{status==="network"&&<button onClick={retry}>Tentar novamente</button>}</p>}
 {error&&<p role="alert">{error}</p>}
 <button className="nl-primary mt-3" disabled={busy||status!=="idle"||!nextPlan||(full&&!result)} onClick={save}>{busy?"A guardar…":only?"Guardar partilha":"Guardar e ver o meu plano"}</button></fieldset>}
 </div></RecordSubmissionModal>
}
