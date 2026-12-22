"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
import {places,requirements,type Routine,type Coach} from "@/lib/nutrition/coaching";
import type {Recipe} from "@/lib/nutrition/catalog-types";
import {slots,labels,avoid} from "@/lib/nutrition/planner";
import catalogMoves from "@/lib/nutrition/foco/movements.json";
import base from "@/lib/nutrition/leap-workouts.json";
import {publishItem} from "./actions";
import type {catalog} from "@/lib/nutrition/coach-store";
type Lib=Awaited<ReturnType<typeof catalog>>;
function Save({data,label="Guardar",after}:{data:unknown;label?:string;after?:()=>void}){
 const router=useRouter(),[busy,set]=useState(false),[msg,note]=useState("");
 return <div><button type="button" className="btn-gold w-full" disabled={busy} onClick={async()=>{set(true);const error=await publishItem(data).catch(()=>"Verifica a ligação.");set(false);note(error||"Guardado");if(!error){router.refresh();after?.()}}}>{busy?"A guardar…":label}</button><p role="status">{msg}</p></div>
}
export function Assign({client,today,workouts,assignments}:{client:string;today:string;workouts:Routine[];assignments:Coach["assignments"]}){
 const [mode,choose]=useState("manual");
 const [day,date]=useState(today),old=assignments.find(a=>a.slot===day);
 const [id,select]=useState(workouts[0].id),[note,set]=useState("");
 return <details className="card p-4"><summary>Atribuir treino</summary><div className="space-y-3 pt-3">
 <input aria-label="Dia" type="date" min={today} value={day} onChange={e=>date(e.target.value)}/>
 <select aria-label="Modo de treino" value={mode} onChange={e=>choose(e.target.value)}><option value="manual">Definido por mim</option><option value="auto">Automático</option><option value="free">Livre</option></select>
 {mode==="manual"&&<><select aria-label="Treino" value={id} onChange={e=>select(e.target.value)}>{workouts.map(w=><option key={w.id} value={w.id}>{w.title} · {places[w.place]} · {w.minutes} min</option>)}</select>
 <textarea placeholder="Nota para o cliente" value={note} onChange={e=>set(e.target.value)}/></>}
 <p>{mode==="free"?"Neste dia, o cliente escolhe na biblioteca.":mode==="auto"?"Usar as preferências do cliente neste dia.":old?.payload.mode==="manual"?"Vai substituir "+old.payload.workout.title:"Tem prioridade sobre a sugestão automática."}</p>
 <Save label={old?"Substituir treino":"Atribuir treino"} data={{kind:"assignment",key:"",revision:old?.revision,value:{client,day,id,note,mode}}}/></div></details>
}
const movements=[...base.flatMap(w=>w.exercises),...catalogMoves].filter((m,i,all)=>all.findIndex(x=>x.motion===m.motion&&x.name===m.name)===i);
function EditWorkout({item,revision,close}:{item?:Routine;revision?:string;close:()=>void}){
 const [w,set]=useState<Routine>({id:"",title:"",minutes:15,place:"home",exercises:[],goal:item?.id==="common:recovery"?"Mobilidade":item?.id==="common:functional"?"Resistência":"Força",equipment:item?requirements(item):"Sem material",...item});
 return <section className="card space-y-3 p-4"><h2>Treino</h2><label>Nome<input value={w.title} onChange={e=>set({...w,title:e.target.value})}/></label>
 <label>Duração em minutos<input type="number" value={w.minutes} onChange={e=>set({...w,minutes:+e.target.value})}/></label>
 {(["place","goal","equipment"] as const).map(k=><select aria-label={k} key={k} value={w[k]} onChange={e=>set({...w,[k]:e.target.value})}>{(k==="place"?Object.keys(places):k==="goal"?["Força","Resistência","Mobilidade"]:["Sem material","Material doméstico","Halteres","Elástico","Ginásio"]).map(v=><option key={v} value={v}>{places[v]??v}</option>)}</select>)}
 {w.exercises.map((x,i)=><div key={i}><strong>{i+1}. {x.name}</strong><input aria-label="Séries e repetições" value={x.reps} onChange={e=>set({...w,exercises:w.exercises.map((a,j)=>j===i?{...a,reps:e.target.value}:a)})}/>
 <button className="mr-5 py-2" disabled={!i} onClick={()=>{const a=w.exercises.slice();a.splice(i-1,0,...a.splice(i,1));set({...w,exercises:a})}}>↑ Subir</button><button onClick={()=>set({...w,exercises:w.exercises.filter((_,j)=>j!==i)})}>Retirar</button></div>)}
 <select aria-label="Adicionar exercício" value="" onChange={e=>set({...w,exercises:[...w.exercises,movements[+e.target.value]]})}><option disabled value="">+ Adicionar exercício</option>{movements.map((x,i)=><option value={i} key={i}>{x.name} · {x.reps}</option>)}</select>
 <Save data={{kind:"workout",key:w.id,revision,value:w}} after={close}/></section>
}
function EditRecipe({item,revision,recipes,close}:{item?:Recipe;revision?:string;recipes:Recipe[];close:()=>void}){
 const [r,set]=useState<Recipe>(item??{id:"",name:"",title:"",photo:recipes[0].photo,volume:0,page:0,servings:1,portion:"1 dose",kcal:0,carbs:0,fat:0,protein:0,slots:[],autoPlan:false,items:[],shop:[],steps:[],alert:"",exclusions:[]});
 return <section className="card space-y-3 p-4"><h2>Receita</h2>
 <Image unoptimized width={420} height={180} className="h-36 w-full rounded-xl object-cover" alt="" src={r.photo}/>
 <label>Fotografia da biblioteca<select value={r.photo} onChange={e=>set({...r,photo:e.target.value})}>{recipes.map(a=><option key={a.id} value={a.photo}>{a.name}</option>)}</select></label>
 {([["name","Nome"],["video","Vídeo · Instagram Reel"],["portion","Porção"],["alert","Aviso"]] as const).map(([k,l])=><label key={k}>{l}<input value={r[k]??""} onChange={e=>set({...r,[k]:e.target.value||(k==="video"?undefined:"")})}/></label>)}
 <div className="grid grid-cols-2 gap-3">{([["servings","Doses"],["minutes","Minutos"],["kcal","kcal / dose"],["protein","Proteína (g)"],["fat","Gordura (g)"],["carbs","Hidratos (g)"]] as const).map(([k,l])=><label key={k}>{l}<input type="number" value={r[k]??""} onChange={e=>set({...r,[k]:!e.target.value&&k==="minutes"?undefined:+e.target.value})}/></label>)}</div>
 {(["items","steps"] as const).map(k=><label key={k}>{k==="items"?"Ingredientes":"Preparação"} · um por linha<textarea rows={5} value={r[k].join("\n")} onChange={e=>set({...r,[k]:e.target.value.split("\n")})}/></label>)}
 <h3>Lista de compras · receita inteira</h3>
 {r.shop.map((x,i)=><div key={i} className="space-y-1">{(["name","qty","maximum","unit"] as const).map((k,j)=><label key={k}>{["Ingrediente","Quantidade","Máximo","Unidade"][j]}<input value={x[k]??""} onChange={e=>set({...r,shop:r.shop.map((a,b)=>i===b?{...a,[k]:k==="qty"||k==="maximum"?e.target.value?Number(e.target.value):null:e.target.value}:a)})}/></label>)}
 <label><input type="checkbox" checked={x.optional} onChange={()=>set({...r,shop:r.shop.map((a,b)=>i===b?{...a,optional:!x.optional}:a)})}/> Opcional</label>
 <button onClick={()=>set({...r,shop:r.shop.filter((_,j)=>i!==j)})}>Retirar ingrediente</button></div>)}
 <button onClick={()=>set({...r,shop:[...r.shop,{name:"",qty:null,maximum:null,unit:"",optional:false}]})}>+ Ingrediente</button>
 <h3>Refeições</h3>{slots.map((s,i)=><label key={s}><input type="checkbox" checked={r.slots.includes(s)} onChange={()=>set({...r,slots:r.slots.includes(s)?r.slots.filter(x=>x!==s):[...r.slots,s]})}/> {labels[i]}</label>)}
 <h3>Contém</h3>{avoid.map(s=><label key={s}><input type="checkbox" checked={r.exclusions.includes(s)} onChange={()=>set({...r,exclusions:r.exclusions.includes(s)?r.exclusions.filter(x=>x!==s):[...r.exclusions,s]})}/> {s}</label>)}
 <label><input type="checkbox" checked={r.autoPlan} onChange={()=>set({...r,autoPlan:!r.autoPlan})}/> Incluir nos planos automáticos</label>
 <Save data={{kind:"recipe",key:r.id,revision,value:r}} after={close}/></section>
}
export function Library({lib,food}:{lib:Lib;food:boolean}){
 const [edit,open]=useState<string|null>(null),[q,search]=useState(""),[place,filter]=useState(""),[limit,time]=useState(0);
 if(edit!==null){const props={revision:lib.revisions[(food?"recipe":"workout")+edit],close:()=>open(null)};
 return <><button onClick={props.close}>← Biblioteca</button>{food?<EditRecipe {...props} recipes={lib.recipes} item={lib.recipes.find(x=>x.id===edit)}/>:<EditWorkout {...props} item={lib.workouts.find(x=>x.id===edit)}/>}</>}
 return <><button className="btn-gold" onClick={()=>open("")}>{food?"+ Nova receita":"+ Novo treino"}</button>
 <input placeholder="Pesquisar na biblioteca" value={q} onChange={e=>search(e.target.value)}/>
 {food?<p>{lib.recipes.length} receitas · {lib.recipes.filter(r=>r.autoPlan).length} no plano automático</p>:<div className="flex gap-2"><select aria-label="Local" onChange={e=>filter(e.target.value)}><option value="">Todos</option><option value="home">Casa</option><option value="gym">Ginásio</option></select><select aria-label="Tempo" onChange={e=>time(+e.target.value)}><option value="">Duração</option>{[20,30,45,60].map(n=><option key={n} value={n}>Até {n} min</option>)}</select></div>}
 {(food?lib.recipes:lib.workouts).filter(x=>("photo" in x?x.name:x.title).toLowerCase().includes(q.toLowerCase())&&("photo" in x||((!place||x.place===place||x.place==="both")&&(!limit||x.minutes<=limit)))).map(x=><section className="card space-y-2 p-3" key={x.id}>
 <button onClick={()=>open(x.id)} className="flex w-full items-center gap-3 text-left">{"photo" in x&&<Image unoptimized width={64} height={64} alt="" className="size-16 rounded-lg object-cover" src={x.photo}/>}<span className="flex-1"><strong>{"photo" in x?x.name:x.title}</strong><small className="block">{"photo" in x?x.kcal+" kcal por dose":places[x.place]+" · "+x.minutes+" min"}</small></span>Editar ›</button>
 {"photo" in x&&(lib.highlight===x.id?<p>★ Receita da semana</p>:<Save label="Destacar esta semana" data={{kind:"highlight",key:x.id,revision:lib.highlightRev,value:null}}/>)}</section>)}</>
}
