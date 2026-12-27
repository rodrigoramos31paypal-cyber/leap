"use client";

import {useEffect, useRef, useState} from "react";
import Image from "next/image";
import {useRouter} from "next/navigation";
import {Settings as Gear,ArrowLeft, BookOpen, CalendarDays, ChevronDown, ChevronRight, Info, RefreshCw, ShoppingBasket, SlidersHorizontal, Utensils} from "lucide-react";
import {RecordSubmissionModal} from "@/components/record-submission-modal";
import type {NutritionAccess} from "@/lib/nutrition/access";
import type {ClientWeekActivity} from "@/lib/nutrition/activity";
import type {Recipe} from "@/lib/nutrition/catalog-types";
import type {SavedPlan, SaveResult} from "@/lib/nutrition/saved-plan";
import {suggestPortions,resizeMeal,alternatives, fmt, getMeals, labels, nutritionKeys, sections, shopping, spare, swap, toggle, totals, undoExtra, applySecondPortion, WEEK, type Plan} from "@/lib/nutrition/planner";
import {lisbonToday} from "@/lib/my-day-model";
import {mealLabel} from "@/lib/nutrition/planner";
import {Guided,Settings} from "./coach";
import type {Coach} from "@/lib/nutrition/coaching";
import {fits} from "@/lib/nutrition/planner";
import {Training,type Workout} from "./training";
import {Activity} from "./activity";
import {renewalChoice} from "./coach-actions";
import {Checkout, Included, Offer} from "./offer";
import {Chip, Favorite, Photo, RecipeDetail, Recipes} from "./recipes";
import {metrics, Preferences, ReferenceForm, shortDay, Values, Week} from "./plan-options";
import {saveNutritionPlan} from "./actions";

type Area="Hoje"|"Alimentação"|"Treinos";
type Props={renewal?:string|null;draftKey?:string;privacy?:boolean;coach?:Coach;workouts:Workout[];activity:ClientWeekActivity; access:NutritionAccess; recipes:Recipe[]; saved:SavedPlan|null};
type Tab="day"|"library"|"shopping";
const tabs=[["day","Refeições",Utensils],["library","Receitas",BookOpen],["shopping","Compras",ShoppingBasket]] as const;
const titles={prefs:"Preferências",week:"A minha semana",info:"Total das refeições",reference:"Referência diária",tip:"Dica do João",more:"LEAP+"};
type Sheet=keyof typeof titles|{recipe:Recipe}|{slot:number}|null;

// Apply each change immediately, but serialize writes. Intermediate snapshots
// can be coalesced as the latest plan always includes the previous edits.
function useWorkspace(initial:SavedPlan, paid:boolean){
  const [plan,setPlan]=useState(initial.plan);
  const [status,setStatus]=useState<"idle"|"saving"|"network"|"session"|"invalid"|"conflict">("idle");
  const revision=useRef(initial.revision);
  const queue=useRef<Plan|null>(null);
  const writing=useRef(false);
  async function flush(){
    if(writing.current)return;
    writing.current=true;setStatus("saving");
    while(queue.current){
      const current=queue.current;queue.current=null;
      let res:SaveResult;
      try{res=await saveNutritionPlan({revision:revision.current,plan:current});}
      catch{res={error:"network"};}
      if("error" in res){
        if(!queue.current)queue.current=current;
        setStatus(res.error);writing.current=false;return;
      }
      revision.current=res.revision;
    }
    writing.current=false;setStatus("idle");return true;
  }
  function save(next:Plan){
    if(next===plan)return Promise.resolve(status==="idle");
    if(paid&&status!=="idle"&&status!=="saving"&&status!=="network")return;
    setPlan(next);
    if(paid){queue.current=next;return flush();}
  }
  return {plan,save,status,retry:flush};
}

function Renewal({reference,expires}:{reference:string;expires:string}){
 const [state,set]=useState<"ready"|"saving"|"saved"|"error">("ready");
 async function reply(value:boolean){
  set("saving");
  try{set(await renewalChoice(reference,value)==="saved"?"saved":"error")}catch{set("error")}
 }
 return <div className="nl-highlight" role="status">{state==="saved"?"Resposta guardada. O teu acesso mantém-se sem alterações.":<>
   <strong>A meio do teu acesso anual, gostavas de continuar no próximo ano?</strong>
   <p>Tens acesso até {new Date(expires).toLocaleDateString("pt-PT",{timeZone:"Europe/Lisbon"})}. A resposta não faz qualquer cobrança ou renovação.</p>
   <div className="nl-actions mt-2">{[true,false].map(v=><button key={String(v)} disabled={state==="saving"} className={v?"nl-primary":"nl-secondary"} onClick={()=>reply(v)}>{v?"Sim, tenho interesse":"Não, obrigado"}</button>)}</div>
   {state==="error"&&<p>Não foi possível confirmar a resposta. Atualiza a página.</p>}
 </>}</div>
}
export function ClientDay({renewal,draftKey,privacy,coach,workouts,activity,access,recipes,saved}:Props){
  const router=useRouter();
  const [day,setDay]=useState(Math.max(0,activity.days.indexOf(activity.today)));
  const [settings,setSettings]=useState(!coach?.prefs?1:privacy?3:0);
  const [area,setArea]=useState<Area>("Hoje");
  const [trial,setTrial]=useState(false);
  const [expired,setExpired]=useState(false);
  const [sheet,setSheet]=useState<Sheet>(null);
  useEffect(()=>{
    function check(){
      if(document.hidden)return;
      if(access.expiresAt&&Date.parse(access.expiresAt)<=Date.now()){
        setExpired(true);router.refresh();
      }else if(lisbonToday()!==activity.today)router.refresh();
    }
    const timer=setInterval(check,60000);
    document.addEventListener("visibilitychange",check);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check);};
  },[activity.today,access.expiresAt,router]);
  const paid=access.status==="active";
  const activeDemo=trial&&!paid;
  useEffect(()=>{
    if(!paid)document.querySelector("#client-app-shell main")?.scrollTo(0,0);
  },[paid,area,trial]);
  const enter=()=>{setSheet(null);setTrial(true);};
  const ready=saved&&!expired&&access.status!=="unavailable";
  return <div data-client-area={area} className="mx-auto max-w-xl">
    <Activity settings={paid&&coach&&ready?<button aria-label="Preferências LEAP+" className="grid size-11 place-items-center text-gold-600 dark:text-gold-300" onClick={()=>setSettings(1)}><Gear size={19}/></button>:null} activity={activity} day={day} onDay={setDay} plus={paid} overview={area==="Hoje"}>
      <div className="nl"><div className="nl-tabs lp-nav" role="group" aria-label="O meu dia">
        {(["Hoje","Alimentação","Treinos"] as const).map(x=><button key={x} aria-pressed={x===area} onClick={()=>{setArea(x);if(!paid){setTrial(x!=="Hoje");setSheet(null);}}}>{x}</button>)}
      </div></div>
    </Activity>
    <section className="nl mt-2" aria-label="LEAP+">
      {paid&&ready&&renewal&&access.expiresAt&&<Renewal key={renewal} reference={renewal} expires={access.expiresAt}/>}
      {paid&&area==="Alimentação"&&ready&&<div className="nl-heading">
        <button className="nl-tool" onClick={()=>setSheet("week")}><CalendarDays size={15}/>A minha semana<ChevronDown size={13}/></button>
        <button className="nl-settings" aria-label="Preferências" onClick={()=>setSheet("prefs")}><SlidersHorizontal size={17}/></button>
      </div>}
      {!ready?<div className="nl-highlight" role="alert">Não foi possível carregar o teu plano. <button className="underline" onClick={()=>window.location.reload()}>Voltar a tentar</button></div>:
        <Workspace draftKey={draftKey} settings={settings} setSettings={setSettings} coach={coach} area={area} changeArea={setArea} workouts={workouts} activity={activity} recipes={recipes} access={access} saved={saved} day={day} setDay={setDay}
          trial={activeDemo} enter={enter} back={()=>{setTrial(false);setArea("Hoje");}} sheet={sheet} open={setSheet}/>}
    </section>
  </div>;
}

function Workspace({draftKey,settings,setSettings,coach,area,changeArea,workouts,activity,access,recipes,saved,day,setDay,trial,enter,back,sheet,open}:Omit<Props,"saved">&{
  settings:number;setSettings:(s:number)=>void;area:Area;changeArea:(a:Area)=>void; saved:SavedPlan;day:number;setDay:(d:number)=>void;trial:boolean;enter:()=>void;back:()=>void;sheet:Sheet;open:(s:Sheet)=>void;
}){
  const paid=access.status==="active",pending=access.status==="pending";
  const {plan,save,status,retry}=useWorkspace(saved,paid);
  const [tab,setTab]=useState<Tab>("day");
  useEffect(()=>{if(trial&&area==="Treinos")setTab("day");},[trial,area]);
  const [weekly,setWeekly]=useState(true);
  const [changed,setChanged]=useState(false);
  const d=trial?0:day;
  const menu=getMeals(recipes,plan,d);
  const sum=totals(menu);
  const proposal=paid&&sheet==="info"&&activity.days[d]>=activity.today?suggestPortions(recipes,plan,d):null;
  const star=recipes.find(r=>r.id===coach?.highlight&&fits(r,plan.prefs));
  const ref=plan.reference;
  const range=weekly&&paid?WEEK:d;
  const list=tab==="shopping"?shopping(recipes,plan,range):[];
  const checks=plan.checks[range];
  const apply=(next:Plan)=>{save(next);open(null);setTab("day");};
  const changeMark=(id:string)=>save({...plan,checks:plan.checks.map((items,j)=>j===range?toggle(items,id):items)});
  const openRecipe=(r:Recipe)=>open({recipe:r});
  const short=(index:number)=>shortDay(activity.days[index],index);
  const extra=paid?spare(recipes,plan,d):null;
  const session=activity.byDay[d].find(x=>x.kind==="pt");
  const tip=plan.carry[d]?"A segunda dose ficou para "+short(d+1).toLowerCase()+".":plan.carry[d-1]?"O almoço já ficou preparado.":extra?
    extra.recipe.id==="v2-p27"?"Guarda dois tacos para amanhã.":"Aproveita a segunda dose amanhã.":
    session?"Deixa uma refeição pronta para depois do treino.":"Aproveita o que tens em casa.";
  const replacement=plan.carry[d]?undoExtra(recipes,plan,d):null;
  const heading=sheet===null?"":typeof sheet==="string"?titles[sheet]:"recipe" in sheet?"Receita":"Trocar "+labels[sheet.slot].toLowerCase();
  const multiples=menu.filter(x=>x.recipe.servings>1&&!x.reused);
  return <>
    {status!=="idle"&&status!=="saving"&&<p role="alert" className="nl-highlight">
      {status==="network"?<>Não foi possível guardar. <button className="underline" onClick={retry}>Tentar novamente</button></>:
        <>{status==="conflict"?"O plano mudou entretanto.":"Não foi possível confirmar a alteração."} <button className="underline" onClick={()=>window.location.reload()}>Recarregar plano</button></>}
    </p>}
    {status==="saving"&&<span role="status" className="sr-only">A guardar…</span>}
    {!paid&&!trial?<Offer draftKey={draftKey} more={()=>open("more")} pending={pending} enter={()=>{changeArea("Alimentação");enter();}}/>:<>
      {trial&&<div className="nl-heading"><button className="nl-tool" onClick={()=>{back();setTab("day");}}><ArrowLeft size={17}/>Sair da demonstração</button><strong>O teu dia grátis</strong></div>}
      {paid&&coach&&<Settings existing={!!saved.revision} coach={coach} step={settings} go={setSettings} plan={plan} recipes={recipes} apply={save} status={status} retry={retry} navigate={changeArea}/>}
      {paid&&coach&&!coach.prefs&&!settings&&<button className="nl-primary mb-3" onClick={()=>setSettings(1)}>Retomar questionário LEAP+ →</button>}
      {paid&&star&&area==="Alimentação"&&<button className="nl-line" onClick={()=>openRecipe(star)}><Photo recipe={star}/><span><small>Receita da semana</small><strong>{star.name}</strong></span><ChevronRight size={16}/></button>}
      {paid&&coach&&area!=="Alimentação"&&<Guided onDay={setDay} key={area+day} {...{coach,activity,day,workouts}} overview={area==="Hoje"}/>}
      {!coach&&area!=="Alimentação"&&<Training key={area+day} workouts={workouts} trial={trial} today={activity.days[day]===activity.today} overview={area==="Hoje"}
        featuredId={trial?"geral:A":activity.byDay[day-1]?.length?"common:recovery":["casa:C","common:core","casa:A","casa:B","casa:C","common:functional","common:recovery"][day]}
        suggest={trial||(!activity.unavailable&&activity.days[day]>=activity.today&&!activity.byDay[day].length)}/>}
      {area==="Hoje"&&<>
        <div className="nl-heading"><h2>As minhas refeições</h2><button className="nl-tool" onClick={()=>{setTab("day");changeArea("Alimentação");}}>Ver plano<ChevronRight size={16}/></button></div>
        <div className="lp-meals">{menu.map(({slot,recipe,factor})=><button key={slot} className="nl-open" onClick={()=>openRecipe(recipe)}><Photo recipe={recipe}/><span className="nl-copy"><small>{mealLabel(plan.prefs,slot)}{factor!==1?" · "+fmt(factor)+(factor>1?" doses":" dose"):""}</small><strong>{recipe.name}</strong></span><ChevronRight size={15}/></button>)}</div>
        <button className="nl-secondary mt-2" onClick={()=>{setTab("shopping");changeArea("Alimentação");}}><ShoppingBasket size={17}/>Lista de compras</button>
      </>}
      {area==="Alimentação"&&<>
      {trial&&<p className="nl-sub mb-2">{changed?"Refeição atualizada.":"Experimenta trocar o pequeno-almoço."}</p>}
      <div className="nl-tabs" role="group" aria-label="Ver nutrição">
        {tabs.map(([key,title,Icon])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon aria-hidden size={15}/>{title}</button>)}
      </div>
      {tab==="day"&&<>
        <button className="nl-summary" onClick={()=>open("info")}>
          <span><span className="nl-gold">{menu.length===1?"Total de 1 refeição":"Total das "+menu.length+" refeições"} <Info size={13}/></span><span>{trial?"1 dose de cada":ref?"Ref. diária · "+fmt(ref.kcal)+" kcal":"Referência diária"}</span></span>
          <Values values={sum}/>
        </button>
        <div className="nl-meals">{menu.map(({slot,recipe:r,reused,factor})=><article key={slot} className="flex-wrap">
          <button className="nl-open" onClick={()=>openRecipe(r)}>
            <Photo recipe={r}/>
            <span className="nl-copy">
              <small className="nl-gold">{mealLabel(plan.prefs,slot)}{reused?" · 2.ª dose":r.minutes?" · "+r.minutes+" min":""}</small>
              <strong>{r.name}</strong>
              <small>≈ {fmt(Math.round(r.kcal*factor*10)/10)} kcal · {fmt(Math.round(r.protein*factor*10)/10)} g de proteína{r.illustrative?" · Imagem ilustrativa":""}</small>
            </span>
          </button>
          {paid&&!plan.eaten?.[d+"-"+slot]&&!reused&&plan.carry[d]?.from!==slot&&<label className="meal-size flex items-center justify-between gap-2">A minha porção<span aria-hidden="true">{fmt(factor)} {factor<=1?"dose":"doses"}<ChevronDown size={14}/></span><select aria-label={"Porção de "+r.name} value={factor} onChange={e=>save(resizeMeal(recipes,plan,d,slot,Number(e.target.value)))}>{[0.5,1,1.5,2].map(n=><option key={n} value={n}>{fmt(n)} {n<=1?"dose":"doses"}</option>)}</select></label>}
          {paid&&activity.days[d]<=activity.today&&<button className="nl-chip order-last basis-full" aria-pressed={plan.eaten?.[d+"-"+slot]===r.id} onClick={()=>{
            const key=d+"-"+slot,eaten={...plan.eaten};
            if(eaten[key])delete eaten[key];else eaten[key]=r.id;
            save({...plan,eaten});
          }}>{plan.eaten?.[d+"-"+slot]===r.id?"✓ Consumida · Desfazer":"Marcar como consumida"}</button>}
          {paid&&<Favorite recipe={r} plan={plan} save={save}/>}
          <button className="nl-swap" disabled={!!plan.eaten?.[d+"-"+slot]} aria-label={"Trocar "+labels[slot].toLowerCase()} onClick={()=>open({slot})}><RefreshCw size={15}/>Trocar</button>
        </article>)}</div>
        {paid&&<p className="nl-sub">A porção ajusta os totais do dia. A lista de compras conta receitas inteiras. As refeições com segunda dose reservada mantêm uma dose por dia.</p>}
        {paid&&<button className="nl-tip" onClick={()=>open("tip")}><Image src="/images/nutricao/joao.jpg" unoptimized alt="" width={38} height={38}/>
          <span><small className="nl-gold">Dica do João</small>{tip}</span><ChevronRight size={16}/></button>}
      </>}
      {tab==="library"&&<Recipes recipes={trial?menu.map(m=>m.recipe):recipes} open={openRecipe} trial={trial} plan={plan} save={save}/>}
      {tab==="shopping"&&<>
        <div className="nl-heading">{trial?<strong>Lista de compras</strong>:<div className="nl-chips">
          <Chip on={weekly} click={()=>setWeekly(true)}>Semana</Chip><Chip on={!weekly} click={()=>setWeekly(false)}>{short(d)}</Chip>
        </div>}<small aria-live="polite">{checks.length} de {list.length}</small></div>
        <p className="nl-sub">{range===WEEK?"Quantidades para a semana, sem contar duas vezes as doses aproveitadas.":plan.carry[d-1]?"Os ingredientes do almoço já entraram na lista do dia anterior.":multiples.length?"Inclui a receita completa. O total nutricional conta uma dose de cada prato.":"Quantidades para uma dose de cada receita."}</p>
        <div className="nl-list">{sections.map((group,k)=>{
          const rows=list.filter(item=>item.group===k);
          return rows.length?<div key={group}><h4>{group}</h4>
            {rows.map(item=><label key={item.key}><input type="checkbox" checked={checks.includes(item.key)} onChange={()=>changeMark(item.key)}/><span>{item.name}</span><small>{item.amount}</small></label>)}
          </div>:null;
        })}</div>
      </>}
      </>}
      {trial&&area==="Alimentação"&&<button className="nl-secondary my-3" onClick={()=>changeArea("Treinos")}>Ver o treino de hoje →</button>}
      {trial&&<Checkout draftKey={draftKey} trial pending={pending}/>}
    </>}
    {sheet&&<RecordSubmissionModal key={heading} compact variant="sheet" heading={heading} closeLabel="Fechar" onClose={()=>open(null)}>
      <div className="nl nl-sheet">
        {sheet==="more"&&<Included enter={enter}/>}
        {sheet==="prefs"&&<Preferences recipes={recipes} plan={plan} apply={apply} reference={()=>open("reference")} expires={access.expiresAt}/>}
        {sheet==="reference"&&<ReferenceForm current={ref} apply={reference=>apply({...plan,reference})}/>}
        {sheet==="week"&&<Week recipes={recipes} plan={plan} day={day} dates={activity.days} apply={apply} goto={i=>{setDay(i);setTab("day");open(null);}}/>}
        {sheet==="info"&&<>
          <p>{trial?"Contamos uma dose de cada receita.":"Os totais refletem as porções escolhidas para este dia."} Os valores são estimativas.</p>
          <table><thead><tr><th>Nutriente</th><th>Refeições</th>{ref&&<th>Referência</th>}</tr></thead>
          <tbody>{nutritionKeys.map(k=><tr key={k}><th>{metrics[k]}</th><td>{fmt(sum[k])} {k==="kcal"?"kcal":"g"}</td>{ref&&<td>{fmt(ref[k])} {k==="kcal"?"kcal":"g"}</td>}</tr>)}</tbody></table>
          {proposal?<section className="nl-highlight"><h4>Aproximar da referência</h4>
          <p>{fmt(sum.kcal)} → {fmt(proposal.sum.kcal)} kcal</p>
          {proposal.changes.map(c=><p key={c}>{c}</p>)}<Values values={proposal.sum}/>
          <p>Estimativa para o dia completo. Confirma que incluíste todas as refeições.</p>
          <button className="nl-primary mt-2" onClick={()=>apply(proposal.plan)}>Aplicar a este dia</button></section>:<p className="nl-sub">As porções mantêm-se até as alterares.</p>}
          {paid&&<details><summary>Distribuição por refeição</summary>{menu.map(item=><div key={item.slot} className="mt-3"><strong>{mealLabel(plan.prefs,item.slot)}</strong><Values values={totals([item])}/></div>)}</details>}
          {multiples.map(({recipe:r})=><p key={r.id}>{r.name} · {r.servings} doses. A lista inclui os ingredientes para a receita completa.</p>)}
          {paid&&<button className="nl-secondary mt-3" onClick={()=>open("reference")}>{ref?"Atualizar referência":"Calcular referência diária"}</button>}
        </>}
        {typeof sheet==="object"&&"recipe" in sheet&&<RecipeDetail recipe={sheet.recipe} trial={trial} plan={plan} save={save}/>}
        {typeof sheet==="object"&&"slot" in sheet&&<>
          {trial&&sheet.slot===0?<p className="nl-sub">O que te apetece?</p>:<p className="nl-sub">Primeiro aparecem os pratos com valores nutricionais mais próximos. A troca atualiza o dia e a lista de compras.</p>}
          {(trial&&sheet.slot===0?recipes.filter(r=>r.slots.includes("pequeno")):alternatives(recipes,plan,d,sheet.slot)).map(r=><button key={r.id} className="nl-line" aria-pressed={plan.days[d][sheet.slot]===r.id} onClick={()=>{
            if(plan.days[d][sheet.slot]===r.id){open(null);return;}
            setChanged(true);
            if(trial&&sheet.slot===0&&plan.days[d][2]===r.id){
              const days=plan.days.map(row=>row.slice());
              [days[d][0],days[d][2]]=[days[d][2],days[d][0]];
              apply({...plan,days});
            }else apply(swap(recipes,plan,d,sheet.slot,r.id));
          }}>
            <Image unoptimized width={60} height={54} alt="" src={r.photo}/><span><strong>{r.name}</strong><small>{r.minutes?r.minutes+" min · ":""}≈ {fmt(r.kcal)} kcal · {fmt(r.protein)} g de proteína</small></span><ChevronRight size={16}/>
          </button>)}
          {!alternatives(recipes,plan,d,sheet.slot).length&&<p>Não há outra opção compatível. Podes rever as tuas preferências.</p>}
        </>}
        {sheet==="tip"&&<>
          <div className="nl-line"><Image src="/images/nutricao/joao.jpg" alt="" width={42} height={42} unoptimized/><strong>{tip}</strong></div>
          {replacement?<><p>O almoço de {short(d+1)} já está descontado da lista de compras.</p>
            <button className="nl-secondary mt-4" onClick={()=>apply(replacement)}>Desfazer · {recipes.find(r=>r.id===replacement.days[d+1][1])?.name}</button></>:
            plan.carry[d-1]?<p>Aproveita a dose que guardaste ontem. Os ingredientes já estão incluídos na lista do dia anterior.</p>:
            extra?<><p>{extra.recipe.name} rende {extra.recipe.servings} doses. Guarda uma para o almoço de {short(d+1)}, em vez de {recipes.find(r=>r.id===plan.days[d+1][1])?.name}.</p>
              <button className="nl-primary mt-4" onClick={()=>apply(applySecondPortion(recipes,plan,d))}>Aproveitar a segunda dose</button></>:
              <><p>{session?"Tens uma sessão às "+session.detail+". Podes adiantar a preparação da refeição para quando voltares.":"Escolhe os ingredientes que já tens em «O que tenho em casa?» para encontrares ideias para a próxima refeição."}</p>
              <button className="nl-secondary mt-4" onClick={()=>{open(null);setTab("library");}}>Ver receitas</button></>}
        </>}
      </div>
    </RecordSubmissionModal>}
  </>;
}
