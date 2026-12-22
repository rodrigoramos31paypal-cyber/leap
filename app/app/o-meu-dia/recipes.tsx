import { useState } from "react";
import Image from "next/image";
import { ArrowUpRight, Check, Clock3, Heart, Play, Refrigerator, Search, X } from "lucide-react";
import {RecordSubmissionModal} from "@/components/record-submission-modal";
import type {Recipe} from "@/lib/nutrition/catalog-types";
import { contains, fits, fmt, labels, pantry, slots, toggle, type Plan } from "@/lib/nutrition/planner";

export function Photo({recipe:r}:{recipe:Recipe}){
  return <span className="nl-photo">
    <Image unoptimized src={r.photo} alt="" width={300} height={200}/>
    {r.video&&<i aria-label="Com vídeo"><Play size={11} fill="currentColor"/></i>}
  </span>;
}
export function Favorite({recipe,plan,save,label=false}:{recipe:Recipe;plan:Plan;save:(p:Plan)=>void;label?:boolean}){
  const on=plan.favorites.includes(recipe.id);
  return <button aria-pressed={on} aria-label={"Favoritos · "+recipe.name} className="nl-heart"
    onClick={()=>save({...plan,favorites:toggle(plan.favorites,recipe.id)})}>
    <Heart size={17} fill={on?"currentColor":"none"}/>{label&&<span>{on?"Guardada":"Guardar"}</span>}
  </button>;
}
export function RecipeDetail({recipe:r,plan,save,trial}:{recipe:Recipe;plan:Plan;save:(p:Plan)=>void;trial:boolean}){
  const video=r.video?.startsWith("https://www.instagram.com/reel/")?r.video:null;
  return <div className="nl-recipe">
    <Image width={540} height={290} unoptimized src={r.photo} alt=""/>
    {r.illustrative&&<small>Imagem ilustrativa</small>}
    <h3>{r.name}</h3>
    <p className="nl-sub">{r.minutes?r.minutes+" min · ":""}{r.volume?"Vol. "+r.volume+" · pág. "+r.page:"LEAP+"} · {r.servings===1?r.portion||"1 dose":r.servings+" doses"}{r.servings>1&&r.portion&&r.portion!=="1 dose"?" · "+r.portion+" por dose":""}</p>
    {(video||!trial)&&<div className="nl-actions">{video&&<a href={video} target="_blank" rel="noopener noreferrer" className="nl-secondary"><Play size={15}/>Ver vídeo <ArrowUpRight size={14}/></a>}
      {!trial&&<Favorite recipe={r} plan={plan} save={save} label/>}</div>}
    <p className="nl-highlight">Por dose · ≈ {fmt(r.kcal)} kcal · {fmt(r.protein)} g de proteína<br/>{fmt(r.carbs)} g de hidratos · {fmt(r.fat)} g de gordura</p>
    <h4>Ingredientes para {r.servings===1?"1 dose":r.servings+" doses"}</h4>
    <ul>{r.items.map((item,i)=><li key={i}>{item}</li>)}</ul>
    <p className="nl-sub">{r.alert}</p>
    <h4>Preparação</h4>
    <ol>{r.steps.map((item,i)=><li key={i}>{item}</li>)}</ol>
  </div>;
}

export function Chip({on,click,children}:{on:boolean;click:()=>void;children:React.ReactNode}){
  return <button type="button" className="nl-chip" aria-pressed={on} onClick={click}>{on&&<Check size={13} aria-hidden/>}{children}</button>;
}
type Filter="all"|"quick"|"video"|"home"|"fav";
export function Recipes({recipes,open,plan,save,trial}:{recipes:Recipe[];open:(r:Recipe)=>void;plan:Plan;save:(p:Plan)=>void;trial:boolean}){
  const [query,search]=useState("");
  const [filter,select]=useState<Filter>("all");
  const [kind,choose]=useState("all");
  const [foods,setFoods]=useState<string[]>([]);
  const [draft,setDraft]=useState<string[]|null>(null);
  const match=(r:Recipe,items=foods)=>items.filter(k=>contains(r,k));
  const toggleMode=(key:Filter)=>select(filter===key?"all":key);
  const options=recipes.filter(r=>fits(r,plan.prefs));
  const count=draft?options.filter(r=>match(r,draft).length>0).length:0;
  const list=options.filter(r=>{
    if(query&&!contains(r,query))return false;
    if(kind!=="all"&&!r.slots.some(v=>v===kind))return false;
    if(filter==="fav")return plan.favorites.includes(r.id);
    if(filter==="video")return !!r.video;
    if(filter==="quick")return !!r.minutes&&r.minutes<=10;
    if(filter==="home")return match(r).length>0;
    return true;
  });
  if(filter==="home")list.sort((a,b)=>match(b).length-match(a).length);
  return <>
    {!trial&&<div className="nl-filters">
      <label className="nl-search"><Search size={16}/><input aria-label="Pesquisar receitas ou ingredientes" type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Pesquisar receita ou ingrediente" maxLength={70}/></label>
      <div><select aria-label="Refeição" value={kind} onChange={e=>choose(e.target.value)}>
        <option value="all">Todas</option>{slots.map((s,i)=><option key={s} value={s}>{labels[i]}</option>)}
      </select>
      <Chip on={filter==="fav"} click={()=>toggleMode("fav")}><Heart size={15}/>Favoritas</Chip>
      <Chip on={filter==="video"} click={()=>toggleMode("video")}><Play size={14}/>Vídeos</Chip></div>
      <div><Chip on={filter==="quick"} click={()=>toggleMode("quick")}><Clock3 size={15}/>Até 10 min</Chip>
      <Chip on={filter==="home"} click={()=>setDraft(foods)}><Refrigerator size={16}/>O que tenho em casa?</Chip></div>
      {filter==="home"&&<button className="nl-tool" onClick={()=>select("all")}>Limpar ingredientes <X size={14}/></button>}
    </div>}
    <div className="nl-library" aria-live="polite">
      {!list.length&&<p className="col-span-full nl-sub">{filter==="fav"&&!plan.favorites.length?"Toca no coração de uma receita para a guardares aqui.":"Não há receitas com estes filtros. Experimenta outra combinação."}</p>}
      {list.map(r=><article key={r.id}>
        <button onClick={()=>open(r)}><Photo recipe={r}/><strong>{r.name}</strong>
          <small>{filter==="home"?match(r).join(" · "):(r.minutes?r.minutes+" min · ":"")+"≈ "+fmt(r.kcal)+" kcal"}</small>
          {r.illustrative&&<small>Imagem ilustrativa</small>}</button>
        {!trial&&<Favorite recipe={r} plan={plan} save={save}/>}
      </article>)}
    </div>
    {draft&&<RecordSubmissionModal heading="O que tenho em casa?" variant="sheet" compact closeLabel="Fechar" onClose={()=>setDraft(null)}>
      <div className="nl"><p>Escolhe o que já tens. As receitas com mais ingredientes em comum aparecem primeiro.</p>
        <div className="nl-chips my-4">{pantry.map(k=><Chip key={k} on={draft.includes(k)} click={()=>setDraft(toggle(draft,k))}>{k}</Chip>)}</div>
        <button disabled={!count} className="nl-primary" onClick={()=>{setFoods(draft);setDraft(null);select("home");search("");choose("all");}}>
          {!draft.length?"Escolhe um ingrediente":count?"Ver "+count+(count===1?" receita":" receitas"):"Sem correspondências"}
        </button>
      </div>
    </RecordSubmissionModal>}
  </>;
}
