import type {Profile,Result} from "./program";
import type {Workout} from "@/app/app/o-meu-dia/training";
import type {ClientWeekActivity} from "./activity";
export const initial={goal:"Força",place:"home",equipment:"Sem material",minutes:20,count:2,history:false,feedback:false,food:false,reference:false};
export type Prefs=typeof initial & {mealDetails?:boolean;timedPlan?:boolean;experience?:string;program?:Profile;performance?:boolean};
export type Routine=Workout & {custom?:boolean;program?:boolean;goal?:string;equipment?:string};
export type Row<T>={slot:string;payload:T;revision:string};
export type Assignment={workout:Routine;note:string;mode?:"manual"|"auto"|"free"};
export type Log={performance?:Result[];shareSets?:boolean;share?:boolean;shareNote?:boolean;id:string;title:string;full:boolean;effort:string;note:string};
export type Coach={age?:number;draftKey?:string;previous?:Row<Log>[];prefs?:Row<Prefs>;assignments:Row<Assignment>[];logs:Row<Log>[];highlight?:string};
export const places:Record<string,string>={home:"Em casa",gym:"No ginásio",both:"Casa e ginásio"};
export function requirements(w:Routine){
 return w.equipment??(w.id==="common:functional"?"Halteres":w.id.startsWith("casa:")||w.id==="inicio:A"?"Material doméstico":w.place==="gym"?"Ginásio":"Sem material");
}
export function schedule(c:Coach,week:ClientWeekActivity,workouts:Routine[]){
 const p=c.prefs?.payload;
 const pool=p?.program?workouts.filter(w=>w.program&&w.minutes<=p.minutes):workouts.filter(w=>p&&w.minutes<=p.minutes&&(p.place==="both"||w.place==="both"||p.place===w.place)
 &&(requirements(w)==="Sem material"||(requirements(w)===p.equipment||w.id==="common:functional"&&p.equipment==="Elástico")||(requirements(w)==="Ginásio"&&p.place!=="home")));
 const recent=new Map<string,string>();
 for(const l of [...c.logs,...(c.previous??[])]) if(l.payload?.id && (!recent.has(l.payload.id)||recent.get(l.payload.id)!<l.slot))recent.set(l.payload.id,l.slot);
 function goal(w:Routine){
 return w.goal??(w.id==="common:recovery"?"Mobilidade":w.id==="common:functional"?"Resistência":"Força");
 }
 function score(w:Routine){
 const starter=w.id==="inicio:A"?2:w.id==="common:core"?1:0;
 const level=p?.experience==="Iniciante"?starter*30-w.minutes:p?.experience==="Avançado"?w.minutes*2:w.minutes;
 return level;
 }
 const matches=pool.filter(w=>goal(w)===p?.goal);
 const choices=p?.program?pool:(matches.length?matches:pool).sort((a,b)=>score(b)-score(a));
 const result=week.days.map((d,i)=>week.unavailable||week.byDay[i].some(e=>e.kind==="pt")?undefined:c.assignments.find(a=>a.slot===d&&(!a.payload.mode||a.payload.mode==="manual"))?.payload);
 const busy=new Set([...c.logs.map(l=>l.slot),...week.days.filter((_,i)=>result[i])]);

 if(p&&!week.unavailable&&pool.length)week.days.forEach((d,i)=>{
 if(c.assignments.some(a=>a.slot===d&&a.payload.mode==="free")||d<week.today||busy.size>=p.count||busy.has(d)||week.byDay[i].length||busy.has(week.days[i-1])||busy.has(week.days[i+1]))return;
 const available=choices.filter(w=>!p.program||(recent.get(w.id)??"")<week.days[0]).sort((a,b)=>(recent.get(a.id)??"").localeCompare(recent.get(b.id)??""));
 const lastWorkout=choices.filter(w=>recent.has(w.id)).sort((a,b)=>recent.get(b.id)!.localeCompare(recent.get(a.id)!))[0];
 const alternate=p.place==="both"?available.filter(w=>w.place===(lastWorkout?.place==="home"?"gym":"home")):[];
 const workout=alternate.find(w=>w.title!==lastWorkout?.title)??alternate[0]??available[0];
 if(!workout)return;
 result[i]={workout,note:p.program||matches.length?"":"Alternativa disponível com o teu material e tempo. Não há correspondência exata para o objetivo."};
 recent.set(workout.id,d);busy.add(d);
 });
 return result;
}
export function shared(p:Prefs|undefined,logs:Row<Log>[]){
 return p?.history?logs.filter(l=>l.payload.share===true).map(({slot,payload:l})=>({day:slot,title:l.title,full:l.full,...(p.performance&&l.shareSets&&l.performance?{performance:l.performance}:{}),...(p.feedback&&l.shareNote===true?{effort:l.effort,note:l.note}:{})})):null;
}
