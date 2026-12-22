import type {Workout} from "@/app/app/o-meu-dia/training";
import type {ClientWeekActivity} from "./activity";
export const initial={goal:"Força",place:"home",equipment:"Sem material",minutes:20,count:2,history:false,feedback:false,food:false,reference:false};
export type Prefs=typeof initial & {experience?:string};
export type Routine=Workout & {goal?:string;equipment?:string};
export type Row<T>={slot:string;payload:T;revision:string};
export type Assignment={workout:Routine;note:string;mode?:"manual"|"auto"|"free"};
export type Log={share?:boolean;shareNote?:boolean;id:string;title:string;full:boolean;effort:string;note:string};
export type Coach={prefs?:Row<Prefs>;assignments:Row<Assignment>[];logs:Row<Log>[];highlight?:string};
export const places:Record<string,string>={home:"Em casa",gym:"No ginásio",both:"Casa ou ginásio"};
export function requirements(w:Routine){
 return w.equipment??(w.id==="common:functional"?"Halteres":w.id.startsWith("casa:")||w.id==="inicio:A"?"Material doméstico":w.place==="gym"?"Ginásio":"Sem material");
}
export function schedule(c:Coach,week:ClientWeekActivity,workouts:Routine[]){
 const p=c.prefs?.payload;
 const pool=workouts.filter(w=>p&&w.minutes<=p.minutes&&(p.place==="both"||w.place==="both"||p.place===w.place)
 &&(requirements(w)==="Sem material"||(requirements(w)===p.equipment||w.id==="common:functional"&&p.equipment==="Elástico")||(requirements(w)==="Ginásio"&&p.place!=="home")))
 .sort((a,b)=>score(b)-score(a));
 function score(w:Routine){return ((w.goal??(w.id==="common:recovery"?"Mobilidade":w.id==="common:functional"?"Resistência":"Força"))===p?.goal?100:0)+w.minutes}
 const result=week.days.map((d,i)=>week.unavailable||week.byDay[i].some(e=>e.kind==="pt")?undefined:c.assignments.find(a=>a.slot===d&&(!a.payload.mode||a.payload.mode==="manual"))?.payload);
 const busy=new Set([...c.logs.map(l=>l.slot),...week.days.filter((_,i)=>result[i])]);
 let next=0;
 if(p&&!week.unavailable&&pool.length)week.days.forEach((d,i)=>{
 if(c.assignments.some(a=>a.slot===d&&a.payload.mode==="free")||d<week.today||busy.size>=p.count||busy.has(d)||week.byDay[i].length||busy.has(week.days[i-1])||busy.has(week.days[i+1]))return;
 result[i]={workout:pool[next++%pool.length],note:""};busy.add(d);
 });
 return result;
}
export function shared(p:Prefs|undefined,logs:Row<Log>[]){
 return p?.history?logs.filter(l=>l.payload.share===true).map(({slot,payload:l})=>({day:slot,title:l.title,full:l.full,...(p.feedback&&l.shareNote===true?{effort:l.effort,note:l.note}:{})})):null;
}
