import {useState} from "react";
import Image from "next/image";
import { ChevronRight, RefreshCw } from "lucide-react";
import type {Recipe} from "@/lib/nutrition/catalog-types";
import {activeSlots,avoid, extraFoods, buildPlan, fmt, nutritionKeys, toggle, type Plan, type Reference} from "@/lib/nutrition/planner";
import {estimate} from "@/lib/nutrition/reference";
import {MealPicker} from "./meal-picker";
import {Chip} from "./recipes";

const days=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
export const shortDay=(iso:string,d:number)=>days[d]+" "+Number(iso.slice(-2));
export const metrics={kcal:"Energia",protein:"Proteína",carbs:"Hidratos",fat:"Gordura"};
export function Values({values}:{values:Omit<Reference,"goal">}){
  return <dl className="nl-values">{nutritionKeys.map(k=><div key={k}>
    <dt>{metrics[k]}</dt><dd>{k==="kcal"?"≈ ":""}{fmt(values[k])} <small>{k==="kcal"?"kcal":"g"}</small></dd>
  </div>)}</dl>;
}
type Props={recipes:Recipe[];plan:Plan;apply:(plan:Plan)=>void};
export function Preferences({recipes,plan,apply,reference,expires,wizard}:{wizard?:boolean;reference:()=>void;expires:string|null}&Props){
  const [prefs,setPrefs]=useState(plan.prefs);
  const next=buildPlan(recipes,plan.monday,plan,{prefs});
  return <>
    <h4>Refeições por dia</h4>
    <MealPicker prefs={prefs} change={setPrefs}/>
    {(prefs.vegetarian||buildPlan(recipes,plan.monday,undefined,{prefs:{...prefs,vegetarian:true,omit:[],excludeTags:[]}}))&&<>
    <h4>Preferência alimentar</h4>
    <div className="nl-chips"><Chip on={!prefs.vegetarian} click={()=>setPrefs({...prefs,vegetarian:false})}>Variada</Chip><Chip on={!!prefs.vegetarian} click={()=>setPrefs({...prefs,vegetarian:true})}>Vegetariana</Chip></div></>}
    <h4>O que preferes evitar?</h4>
    <div className="nl-chips">{avoid.map(food=><Chip key={food} on={prefs.omit.includes(food)} click={()=>setPrefs({...prefs,omit:toggle(prefs.omit,food)})}>{food}</Chip>)}</div>
    <details><summary>Mais filtros · {prefs.excludeTags?.length??0} selecionados</summary><div className="nl-chips">{Object.entries(extraFoods).map(([id,label])=><Chip key={id} on={!!prefs.excludeTags?.includes(id)} click={()=>setPrefs({...prefs,excludeTags:toggle(prefs.excludeTags??[],id)})}>{label}</Chip>)}</div></details>
    <p className="nl-sub">Estes filtros servem para escolher receitas. Se tens alergias, confirma sempre os ingredientes e os rótulos.</p>
    {!next?<p role="alert">Revê as restrições e as refeições já marcadas como consumidas antes de alterar o plano.</p>:
      <><p className="nl-highlight">Mantemos as escolhas compatíveis e atualizamos a lista de compras.</p>
      <button className="nl-primary" onClick={()=>apply(next)}>{wizard?"Confirmar e continuar":"Guardar preferências"}</button></>}
    <button className="nl-line mt-4" onClick={reference}><span><strong>Referência diária</strong><small>{plan.reference?fmt(plan.reference.kcal)+" kcal · Atualizar":"Calcular uma estimativa opcional"}</small></span><ChevronRight size={17}/></button>
    {expires&&<p className="nl-sub">Acesso até {new Date(expires).toLocaleDateString("pt-PT",{timeZone:"Europe/Lisbon"})} · Sem renovação automática</p>}
  </>;
}
export function Week({recipes,plan,dates,day,goto,apply}:Props&{dates:string[];day:number;goto:(day:number)=>void}){
  const [next,setNext]=useState<Plan|null>(null);
  const date=(iso:string)=>new Date(iso+"T12:00Z").toLocaleDateString("pt-PT",{day:"numeric",month:"short",timeZone:"Europe/Lisbon"});
  return <>
    <p className="nl-sub">{date(dates[0])} – {date(dates[6])} · {plan.prefs.meals?"Resumo da semana":"Almoços e jantares"}</p>
    {(next??plan).days.map((row,d)=>{
      const [lunch,dinner]=[...new Set([1,3,...activeSlots(plan.prefs)])].filter(k=>row[k]).map(k=>recipes.find(r=>r.id===row[k])!);
      const body=<><b className={d===day?"nl-gold":""}>{shortDay(dates[d],d)}</b><Image width={54} height={48} unoptimized src={lunch.photo} alt=""/><span><strong>{lunch.name}</strong><small>{dinner?.name}</small></span></>;
      return next?<div key={d} className="nl-line nl-week">{body}</div>:<button key={d} className="nl-line nl-week" onClick={()=>goto(d)}>{body}<ChevronRight size={16}/></button>;
    })}
    {next?<><p className="nl-highlight">Ao aceitar, substituis as refeições desta semana e atualizas a lista de compras.</p>
      <div className="nl-actions"><button className="nl-secondary" onClick={()=>setNext(null)}>Voltar</button><button className="nl-primary" onClick={()=>apply(next)}>Usar este plano</button></div></>:
      <button className="nl-primary mt-3" onClick={()=>setNext(buildPlan(recipes,plan.monday,plan,{regenerate:true}))}><RefreshCw size={17}/>Gerar nova semana</button>}
  </>;
}
export function ReferenceForm({current,apply}:{current:Reference|null;apply:(ref:Reference|null)=>void}){
  const [preview,setPreview]=useState<Reference|null|false>(false);
  return <form className="nl-form" onChange={()=>setPreview(false)} onSubmit={e=>{
    e.preventDefault();
    const fd=new FormData(e.currentTarget);
    const read=(k:string)=>String(fd.get(k)??"");
    const number=(k:string)=>Number(read(k).replace(",","."));
    setPreview(estimate({age:number("age"),height:number("height"),weight:number("weight"),sex:read("sex"),activity:read("activity"),goal:read("goal"),eligible:fd.has("eligible")}));
  }}>
    <p>Estimativa opcional para adultos. No total do dia podes rever sugestões de porções antes de as aplicar.</p>
    <div className="grid grid-cols-3 gap-2">{[["age","Idade"],["height","Altura (cm)"],["weight","Peso (kg)"]].map(([key,title])=>
      <label key={key}>{title}<input type="text" inputMode={key==="age"?"numeric":"decimal"} required maxLength={6} name={key}/></label>)}</div>
    <label>Sexo para o cálculo<select name="sex" required defaultValue=""><option value="" disabled>Selecionar</option><option value="female">Feminino</option><option value="male">Masculino</option></select></label>
    <label>Atividade diária<select name="activity" required defaultValue=""><option value="" disabled>Selecionar</option><option value="sedentary">Sedentária · sobretudo sentado</option><option value="low">Baixa · alguma caminhada</option><option value="moderate">Moderada · movimento regular</option><option value="high">Elevada · rotina exigente</option></select></label>
    <label>Objetivo<select name="goal" defaultValue={current?.goal??"manter"}><option value="manter">Manter o peso</option><option value="perder">Perder gordura</option><option value="ganhar">Ganhar massa muscular</option></select></label>
    <label className="flex items-start gap-2"><input type="checkbox" name="eligible" required/>Sou adulto e não preciso de acompanhamento nutricional específico.</label>
    <p className="nl-sub">Se estás grávida, a amamentar ou tens uma condição que exige um plano individual, fala com um nutricionista.</p>
    <details><summary>Como calculamos</summary><p className="nl-sub">Usamos a equação de Mifflin–St Jeor e um fator de atividade de 1,2, 1,4, 1,6 ou 1,8. Para perder gordura aplicamos −10% e para ganhar massa muscular +5%. Estimamos 1,6 g de proteína por kg, 30% da energia em gordura e o restante em hidratos. São valores indicativos.</p></details>
    {preview===null&&<p role="alert">Não conseguimos estimar uma referência adequada. Confirma os dados ou fala com um nutricionista.</p>}
    {preview?<><Values values={preview}/><p className="nl-sub">Guardamos apenas o objetivo e as estimativas. As medidas ficam neste dispositivo até fechares o formulário.</p>
      <button type="button" className="nl-primary" onClick={()=>apply(preview)}>Guardar referência</button></>:<button className="nl-primary" type="submit">Calcular referência</button>}
    {current&&<button type="button" className="nl-secondary" onClick={()=>apply(null)}>Retirar referência</button>}
  </form>;
}
