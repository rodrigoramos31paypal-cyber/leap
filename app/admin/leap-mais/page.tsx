import {personalize,tracks} from "@/lib/nutrition/program";
import Link from "next/link";
import {coachAccess} from "@/lib/nutrition/coach-store";
import {eur} from "@/lib/utils";
import {lisbonToday,shiftDay,weekDays} from "@/lib/my-day-model";
import {catalog,coaching,db,collect,pt} from "@/lib/nutrition/coach-store";
import {schedule,shared,places,type Prefs,type Log} from "@/lib/nutrition/coaching";
import {getMeals,mealLabel,fmt,type Plan} from "@/lib/nutrition/planner";
import {GiftAccess} from "../pagamentos/nutricao/order-card";
import {Assign,Library} from "./editor";
import "./style.css";
type Order={archived_at:string|null;id:string;client_id:string;payment_method:string|null;amount_cents:number;stripe_refunded_cents:number;status:string;expires_at:string|null;confirmed_at:string|null;client:{full_name:string}|null};
const url="/admin/leap-mais";
const tabs=["Resumo","Clientes","Treinos","Receitas","Vendas"];
const date=(v:string)=>v.split("-").reverse().join("/");
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string;id?:string;q?:string;filter?:string}>}){
 const {allowed}=await coachAccess();
 const {tab,id,q="",filter=""}=await searchParams;
 const key=id?1:Math.max(0,tabs.indexOf(tab??""));
 return <div className="coach mx-auto max-w-xl space-y-3 pb-6"><h1 className="text-2xl font-bold">LEAP<span className="text-gold-500">+</span></h1>
 <nav className="flex overflow-x-auto rounded-xl bg-neutral-500/10 p-1">{tabs.map((t,i)=>!allowed&&(i===2||i===3)?null:<Link className="flex-1 rounded-lg px-1 py-3 text-center text-xs font-medium" aria-current={key===i?"page":undefined} key={t} href={url+"?tab="+t}>{t}</Link>)}</nav>
 {!allowed&&<p className="card p-3">Para acompanhar treinos e refeições, entra com a conta de PT do João. Nesta conta podes gerir acessos e pagamentos.</p>}
 { !allowed&&(key===2||key===3)?<Link href={url}>Voltar ao resumo</Link>:key===2||key===3?<Library key={key} lib={await catalog()} food={key===3}/>:<Overview {...{id,q,filter,section:key,allowed}}/>}</div>
}
async function Overview({id,q,filter,section,allowed}:{allowed:boolean;id?:string;q:string;filter:string;section:number}){
 const today=lisbonToday(),days=weekDays(today),now=Date.now();
 const orders=await collect<Order>(i=>{const query=db().from("nutrition_orders").select("id,archived_at,client_id,payment_method,amount_cents,stripe_refunded_cents,status,confirmed_at,expires_at,client:profiles!client_id(full_name)").or("stripe_mode.is.null,stripe_mode.eq.live");if(id)query.eq("client_id",id);
 if(section===0)query.or("status.eq.pending,expires_at.gt."+new Date(now).toISOString());
 if(section===4&&filter==="Arquivo")query.or("status.eq.confirmed,status.eq.pending,archived_at.not.is.null");
 else query.in("status",["confirmed","pending"]);
 return query.order("id").range(i,i+499)});
 const paid=orders.filter(o=>o.status==="confirmed"),pending=orders.filter(o=>o.status==="pending"&&!o.archived_at);
 const active=[...new Map(paid.filter(o=>Date.parse(o.expires_at??"")>now)
 .sort((a,b)=>Date.parse(a.expires_at!)-Date.parse(b.expires_at!)).map(o=>[o.client_id,o])).values()];
 const free=active.filter(o=>o.payment_method==="complimentary");
 const month=paid.filter(o=>o.confirmed_at&&lisbonToday(new Date(o.confirmed_at)).slice(0,7)===today.slice(0,7));
 const amount=month.reduce((n,o)=>n+Math.max(0,o.amount_cents-(o.stripe_refunded_cents??0)),0);
 const state=(o:Order)=>active.includes(o)?"Ativos":pending.includes(o)?"Pendentes":"Expirados";
 const people=[...new Map([...paid.sort((a,b)=>Date.parse(a.expires_at!)-Date.parse(b.expires_at!)),...pending,...active].map(o=>[o.client_id,o])).values()];
 const line=(o:Order)=><Link key={o.id} href={url+"?id="+o.client_id} className="card flex items-center justify-between p-4"><span><strong>{o.client?.full_name||"Conta removida"}</strong><small className="block">{o.status==="pending"?"Pendente":(active.includes(o)?"Até ":"Expirou a ")+date(lisbonToday(new Date(o.expires_at!)))}</small></span>{o.payment_method==="complimentary"?"Oferta ›":"›"}</Link>;
 if(section===4)return <><div className="card space-y-2 p-4"><p>Vendas de {today.slice(5,7)}/{today.slice(0,4)} após reembolsos</p><h2>{eur(amount)}</h2><p>{month.filter(o=>o.amount_cents>0).length} vendas · {month.filter(o=>!o.amount_cents).length} ofertas · {month.filter(o=>o.stripe_refunded_cents>0).length} reembolsos</p></div>
 <nav className="flex justify-between gap-1">{["Pendentes","Confirmados","Arquivo"].map(t=><Link className="btn-outline text-xs" aria-current={(filter||"Confirmados")===t?"page":undefined} href={url+"?tab=Vendas&filter="+t} key={t}>{t}{t==="Pendentes"?" · "+pending.length:""}</Link>)}</nav>
 {orders.filter(o=>filter==="Arquivo"?o.archived_at:!o.archived_at&&o.status===(filter==="Pendentes"?"pending":"confirmed")).sort((a,b)=>(b.confirmed_at??"").localeCompare(a.confirmed_at??"")).slice(0,20).map(o=><Link key={o.id} href={"/admin/pagamentos?tipo=leap&pedido="+o.id} className="card flex justify-between p-4"><span>{o.client?.full_name||"Conta removida"}<small className="block">{o.confirmed_at?date(lisbonToday(new Date(o.confirmed_at)))+" · ":""}{o.payment_method==="complimentary"?"Acesso oferecido":o.payment_method==="manual_cash"?"Dinheiro":o.payment_method==="manual_mbway"?"MB WAY":o.payment_method==="manual_revolut"?"Revolut":"Online"}</small></span>{eur(o.amount_cents-(o.stripe_refunded_cents??0))}</Link>)}
 <Link className="btn-gold" href={"/admin/pagamentos?tipo=leap&tab="+(filter||"Confirmados").toLowerCase()}>Abrir todos os pagamentos ›</Link><p>Os acessos oferecidos ficam registados a 0 € e não aumentam a receita.</p></>;
 if(id){
 const o=people.find(a=>a.client_id===id);
 if(!o)return <p>Acesso não encontrado.</p>;
 return <><Link href={url+"?tab=Clientes"}>← Clientes LEAP+</Link><h2>{o.client?.full_name}</h2>
 <Link className="block" href={"/admin/clientes/"+id}>Ficha de cliente ›</Link>
 {active.includes(o)?<><p>{o.payment_method==="complimentary"?"Acesso oferecido":"Acesso pago"} · Até {date(lisbonToday(new Date(o.expires_at!)))}</p>{allowed&&<Member filter={filter} client={id} today={today} days={days}/>}</>:o.status==="pending"?<Link className="btn-gold" href="/admin/pagamentos?tipo=leap&tab=pendentes">Ver pedido pendente</Link>:<GiftAccess target={id}/>}</>
 }
 if(section===1)return <><form className="space-y-2"><input type="hidden" name="tab" value="Clientes"/><input placeholder="Procurar cliente" name="q" defaultValue={q}/><div className="flex flex-wrap gap-2">{["Todos","Ativos","Pendentes","Expirados"].map(s=><button name="filter" value={s} className="btn-outline text-xs" aria-pressed={(filter||"Todos")===s} key={s}>{s}</button>)}</div></form><Link className="block" href="/admin/clientes">Oferecer acesso a outro cliente ›</Link>{people.filter(o=>(!filter||filter==="Todos"||state(o)===filter)&&o.client?.full_name?.toLowerCase().includes(q.toLowerCase())).map(line)}</>;
 const totals=<><Link className="card block p-4" href={url+"?tab=Clientes"}>Acessos ativos<h2>{active.length}</h2>{active.length-free.length} pagos · {free.length} oferecidos ›</Link><Link className="card block p-3" href="/admin/pagamentos?tipo=leap&tab=pendentes">Pagamentos pendentes · {pending.length} ›</Link></>;
 if(!allowed)return totals;
 const [plans,prefs,logs]=await Promise.all([
 db().rpc("leap_shared_meals",{recipient:null}).then(({data,error})=>error?null:data?.count),
 collect<{client_id:string;history:boolean}>(i=>db().from("leap_coaching").select("client_id,history:payload->history").eq("kind","prefs").order("id").range(i,i+499)),
 collect<{client_id:string;slot:string;full:Log["full"]}>(i=>db().from("leap_coaching").select("client_id,slot,full:payload->full").eq("kind","session").eq("payload->>share","true").gte("slot",shiftDay(today,-6)).order("id").range(i,i+499))]);
 const configured=new Set(prefs.map(p=>p.client_id));
 const enabled=new Set(prefs.filter(p=>p.history).map(p=>p.client_id));
 const activeIds=new Set(active.map(o=>o.client_id));
 const visible=logs.filter(l=>enabled.has(l.client_id)&&activeIds.has(l.client_id));
 const seen=new Set(visible.map(l=>l.client_id));
 const completed=visible.filter(l=>l.slot>=days[0]&&("full" in l&&l.full===true));
 const follow=active.filter(o=>!configured.has(o.client_id)||lisbonToday(new Date(o.expires_at!))<=shiftDay(today,7)||(enabled.has(o.client_id)&&!seen.has(o.client_id)&&o.confirmed_at&&lisbonToday(new Date(o.confirmed_at))<=shiftDay(today,-7)));
 return <><Link href={url+"?tab=Clientes"} className="card block space-y-1 bg-gradient-to-br from-gold-500/15 to-transparent p-4">Acessos ativos<h2>{active.length}</h2>{active.length-free.length} pagos · {free.length} oferecidos ›</Link>
 <div className="grid grid-cols-2 gap-3"><div className="card p-3">Treinos concluídos<h2>{completed.length}</h2>Esta semana · {new Set(completed.map(l=>l.client_id)).size} clientes</div><Link className="card p-3" href="/admin/pagamentos?tipo=leap&tab=pendentes">Pendentes<h2>{pending.length}</h2>Ver pagamentos ›</Link></div>
 <Link className="card block p-3" href={url+"?tab=Clientes"}>{typeof plans==="number"?plans+" planos de alimentação guardados":"Contagem indisponível"} · {active.length} acessos</Link>
 <Link className="btn-gold" href={url+"?tab=Clientes&filter=Ativos"}>+ Atribuir treino</Link>
 <h2>A acompanhar</h2><small>Questionários por concluir, acessos a terminar ou 7 dias sem registos partilhados. Atividade apenas de quem a partilha.</small>{follow.length?follow.map(o=><div key={o.id}>{line(o)}<small>{[!configured.has(o.client_id)?"Questionário por concluir":enabled.has(o.client_id)&&!seen.has(o.client_id)?"Sem registos partilhados nos últimos 7 dias":"",lisbonToday(new Date(o.expires_at!))<=shiftDay(today,7)?"Acesso a terminar":""].filter(Boolean).join(" · ")}</small></div>):<p>Sem alertas.</p>}</>
}
async function Member({client,today,days,filter}:{filter:string;client:string;today:string;days:string[]}){
 const [c,lib,sessions]=await Promise.all([coaching(client,true),catalog(),pt(client,days[0],days[6])]);
 const p=c.prefs?.payload,logs=shared(p,c.logs);
 const permitted={...c,logs:p?.history?c.logs.filter(l=>l.payload.share).map(l=>({...l,payload:{...l.payload,performance:l.payload.shareSets&&p.performance?l.payload.performance:undefined}})):[]};
 const adapted=personalize(lib.workouts,permitted,today);
 const extras=p?.history?await db().from("activities").select("activity_date").eq("client_id",client).in("type",["autonomous","cardio"]).in("status",["pending","validated"]).gte("activity_date",days[0]).lte("activity_date",days[6]):null;
 const occupied=new Set(extras?.data?.map(x=>x.activity_date));
 const hidden=c.logs.some(x=>!x.payload.share&&days.includes(x.slot));
 const week=schedule({...c,previous:c.logs.filter(l=>l.slot<days[0]).map(l=>({...l,payload:{...l.payload,performance:undefined,note:"",effort:""}})),logs:p?.history?c.logs.filter(l=>l.payload.share&&days.includes(l.slot)):[]},{days,today,unavailable:!p?.history||!!extras?.error||hidden,byDay:days.map(d=>sessions.includes(d)?[{id:d,kind:"pt",title:"PT",detail:""}]:occupied.has(d)?[{id:d,kind:"autonomous",title:"",detail:""}]:[])},adapted);
 const {data,error}=p?.food||p?.reference?await db().rpc("leap_shared_meals",{recipient:client}):{data:null,error:null};
 const progress=new Map<string,{name:string;kg:number;previous?:number}>();
 for(const log of [...(logs??[])].filter(x=>x.full).sort((a,b)=>b.day.localeCompare(a.day))){
  for(const ex of log.performance??[]){
   const kg=Math.max(0,...ex.sets.map(s=>s.kg??0));
   if(!kg)continue;
   const last=progress.get(ex.key);
   if(!last)progress.set(ex.key,{name:ex.name,kg});
   else if(!last.previous)last.previous=kg;
  }
 }
 const plan=data?.plan as Plan|undefined,ref=p?.reference&&data?.reference;
 return <><nav className="flex gap-2">{["Acompanhamento","Plano","Histórico"].map(t=><Link className="flex-1 rounded-xl p-2 text-center text-xs" aria-current={(filter||"Acompanhamento")===t?"page":undefined} key={t} href={url+"?id="+client+"&filter="+t}>{t}</Link>)}</nav>
 {filter!=="Histórico"&&<><section className="card space-y-2 p-4"><h2>Esta semana · {sessions.length} {sessions.length===1?"sessão":"sessões"} PT</h2>
 {p?.program&&<h3>{p.program.track?p.place==="both"?"Casa e ginásio":tracks[p.program.track]:"Acompanhamento individual"}</h3>}
 <p>{p?[p.goal,p.experience,places[p.place],p.equipment,p.minutes+" min",p.count+" extras por semana"].filter(Boolean).join(" · "):"Preferências por definir"}</p>
 {logs&&<p>{logs.filter(l=>l.full&&days.includes(l.day)).length} extras concluídos esta semana</p>}
 {sessions.map((d,i)=><p key={i}>{date(d)} · Sessão com PT</p>)}
 {p?.history&&(hidden||extras?.error)&&<p>Não foi possível confirmar as sugestões desta semana.</p>}
 {week.map((a,i)=>a&&!a.mode&&<details className="py-2" key={i}><summary>{date(days[i])} · {a.workout.title} · {places[a.workout.place]} · {a.workout.minutes} min</summary>
 <p className="text-sm">Sugestão sujeita à atividade do cliente</p>
 {a.workout.exercises.map((ex,j)=><p key={j} className="py-1 text-sm">{ex.name} · {ex.reps}</p>)}</details>)}
 {c.assignments.filter(a=>a.slot>=days[0]&&a.payload.mode==="manual").map(a=><p key={a.slot}>{date(a.slot)} · {a.payload.workout.title} · PT {a.payload.note}</p>)}</section>
 <Assign client={client} today={today} workouts={lib.workouts} assignments={c.assignments}/></>}
 {filter!=="Plano"&&progress.size>0&&<details className="card p-3"><summary>Cargas · últimas sessões partilhadas</summary>
 {Array.from(progress.entries()).map(([key,v])=><p className="mt-2" key={key}>{v.name} · {v.previous?v.previous+" → ":""}{v.kg} kg</p>)}</details>}
 {filter!=="Plano"&&<section className="card space-y-3 p-4"><h2>{filter==="Histórico"?"Histórico · últimas 13 semanas":"Registos desta semana"}</h2>{!logs?"Histórico privado":!logs.some(l=>filter==="Histórico"||days.includes(l.day))?"Sem registos recentes":logs.filter(l=>filter==="Histórico"||days.includes(l.day)).map(l=><div key={l.day}>{date(l.day)} · {l.title}<p>{l.full?"Concluído":"Parcial"} {l.effort} {l.note}</p>
 {l.performance?.map(ex=><details key={ex.key} className="py-2"><summary>{ex.name}</summary>{ex.sets.map((entry,i)=><p key={i} className="text-sm">{i+1}. {[entry.kg!=null&&entry.kg+" kg",entry.reps!=null&&entry.reps+" rep.",entry.seconds!=null&&entry.seconds+" s",entry.rir!=null&&"RIR "+entry.rir].filter(Boolean).join(" · ")||"Sem registo"}</p>)}</details>)}</div>)}</section>}
 {filter!=="Histórico"&&<section className="card space-y-2 p-4"><h2>Alimentação</h2>{error?"Leitura indisponível":<>
 {ref&&<p>{ref.kcal} kcal · Proteína {ref.protein} g · Hidratos {ref.carbs} g · Gordura {ref.fat} g</p>}
 {!p?.food?"Plano privado":plan?.monday===days[0]?<><small>{p?.mealDetails?"Plano partilhado · horários e doses":"Plano partilhado"}</small>{days.map((d,i)=><details className="py-2" key={d} open={d===today}><summary>{date(d)} · {getMeals(lib.recipes,plan,i).length} refeições</summary>{getMeals(lib.recipes,plan,i).map(m=><span className="block text-sm mt-2" key={m.slot}>{mealLabel(plan.prefs,m.slot)} · {m.recipe?.name??"Receita indisponível"}{p?.mealDetails?" · "+fmt(m.factor)+(m.factor>1?" doses":" dose"):""}{plan.eaten?.[i+"-"+m.slot]===m.recipe?.id&&m.recipe?" · Consumida":""}</span>)}</details>)}</>:"Sem plano guardado esta semana"}</>}</section>}</>
}
