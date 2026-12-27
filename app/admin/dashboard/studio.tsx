import Link from "next/link";
import {createClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import {lisbonToday,lisbonInstant,shiftDay,weekDays} from "@/lib/my-day-model";

export async function Studio({offset}:{offset:number}){
 const db=await createClient(),ids=await getAccessibleTrainerIds();
 if(!ids.length)return <p>Sem estúdio associado.</p>;
 const today=lisbonToday(),week=weekDays(shiftDay(today,7*offset)),start=lisbonInstant(week[0]),end=lisbonInstant(shiftDay(week[6],1));
 const [schedule,renewals,next]=await Promise.all([
 (db as any).from("bookings").select("id,starts_at,ends_at,session_type,client:profiles!client_id(full_name)").in("trainer_id",ids).in("status",["booked","confirmed"]).gte("starts_at",start).lt("starts_at",end).order("starts_at"),
 (db as any).from("purchases").select("id,client_id,expires_at,sessions_remaining,client:profiles!client_id(full_name)").in("trainer_id",ids).eq("status","confirmed").gt("sessions_remaining",0).or("expires_at.is.null,expires_at.gt."+new Date().toISOString()).order("expires_at"),
 (db as any).from("bookings").select("client_id,starts_at").in("trainer_id",ids).in("status",["booked","confirmed"]).gte("starts_at",new Date().toISOString()).lt("starts_at",lisbonInstant(shiftDay(today,7))).order("starts_at")
 ]);
 const review=(renewals.data??[]).filter((r:any)=> r.sessions_remaining===1&&next.data?.some((b:any)=>b.client_id===r.client_id)&&!renewals.data.some((other:any)=>other.id!==r.id&&other.client_id===r.client_id));
 const records=(schedule.data??[]) as {id:string;starts_at:string;ends_at:string;session_type:string;client:{full_name:string}|null}[];
 const todays=records.filter(b=>lisbonToday(new Date(b.starts_at))===today);
 const time=(v:string)=>new Date(v).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit"});
 return <div className="space-y-4">
 <Link href="/admin/dashboard" className="btn-outline">← Dashboard</Link>
 {offset===0&&<section className="card space-y-3 p-4"><h2 className="text-xl font-bold">Hoje no estúdio</h2>
 {schedule.error?<p>Agenda indisponível</p>:<>
 <p>{todays.length} sessões · {todays.filter(b=>Date.parse(b.starts_at)>Date.now()).length} por começar</p>
 {todays.map(b=><div key={b.id} className="flex items-center justify-between gap-3 text-sm"><b>{time(b.starts_at)} · {b.session_type==="tripla"?"TRIO":b.session_type==="dupla"?"DUO":"Individual"}</b>{b.client?.full_name}</div>)}</>}
 <Link href="/admin/agenda" className="btn-outline">Abrir agenda</Link></section>}
 <section className="card p-3"><h2 className="font-bold">Ocupação por horário</h2>
 <div className="my-3 flex items-center justify-between"><Link aria-label="Semana anterior" className="btn-outline" href={"?vista=estudio&w="+(offset-1)}>‹</Link>
 <b className="text-sm">{week[0].slice(5).split("-").reverse().join("/")} – {week[6].slice(5).split("-").reverse().join("/")}</b>
 <Link aria-label="Semana seguinte" className="btn-outline" href={"?vista=estudio&w="+(offset+1)}>›</Link></div>
 {schedule.error?<p>Não foi possível carregar a semana.</p>:<div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-1 text-center text-xs">
 <span/>{week.map((d,i)=><b key={d}>{"STQQSSD"[i]}</b>)}
 {[6,8,10,12,14,16,18,20].map(hour=><div className="contents" key={hour}>
 <span className="self-center">{hour}–{hour+2}</span>{week.map(day=>{
 const at=Date.parse(lisbonInstant(day,hour+":00"));
 const count=[0,1,2,3].filter(i=>records.some(b=>Date.parse(b.starts_at)<at+(i+1)*1800000&&Date.parse(b.ends_at)>at+i*1800000)).length;
 return <span key={day} className={"rounded py-2 "+["bg-ink-500/10","bg-gold-500/20","bg-gold-500/40","bg-gold-500/70 text-black","bg-gold-400 text-black"][count]}>{count||"–"}</span>
 })}</div>)}</div>}
 <p className="mt-3 text-xs opacity-75">Intervalos de 30 minutos com sessões. Os bloqueios não entram na grelha.</p></section>
 <section className="card space-y-3 p-4"><h2 className="font-bold">Renovações a rever</h2><p className="text-sm">Uma sessão restante e treino nos próximos sete dias. Confirma o saldo partilhado antes de contactar.</p>
 {renewals.error||next.error?"Consulta indisponível":!review.length?"Sem renovações a rever.":review.map((r:any)=><Link className="block text-sm underline" key={r.id} href={"/admin/clientes/"+r.client_id}>{r.client?.full_name??"Ver cliente"} · Próxima sessão · {new Date(next.data.find((b:any)=>b.client_id===r.client_id).starts_at).toLocaleDateString("pt-PT",{timeZone:"Europe/Lisbon"})}</Link>)}</section>
 <div className="flex flex-wrap gap-2"><Link className="btn-outline" href="/admin/leaderboard?tab=atividades&atab=pendentes">Validações</Link><Link className="btn-outline" href="/admin/pagamentos?tab=pendentes">Pagamentos</Link><Link className="btn-outline" href="/admin/clientes?tab=pendentes">Aprovações</Link><Link className="btn-outline" href="/admin/relatorios">Relatórios</Link></div></div>
}
