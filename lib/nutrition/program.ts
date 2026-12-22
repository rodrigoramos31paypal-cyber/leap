import {exercises,progressTarget,progressHint,tracks} from "./foco/engine.cjs";
import catalog from "./foco/catalog.json";
const {program,alternatives,titles}=catalog;
import type {Coach,Routine} from "./coaching";

export type Profile={
 track:"casa"|"geral"|"gluteos"|"inicio"|null;
 level:"base"|"intermedio"|"avancado";
 paused:boolean;older:boolean;focus:"gluteos"|"corpo";
 goal:"perder"|"ganhar"|"manter";gear:string[];homeGear?:string[];start:string;
};
export type SetEntry={kg?:number;reps?:number;seconds?:number;rir?:number};
export type Result={key:string;name:string;sets:SetEntry[];target?:{sets:number;maxReps:number;minRir:number}|null};
export type Dose={key:string;sets:string;rir:string;timed:boolean;hint:string;target:Result["target"];last?:SetEntry[]};
export function phase(start:string,date:string){
 return Math.max(1,Math.min(3,1+Math.floor((Date.parse(date)-Date.parse(start))/604800000)));
}
type Exercise={name:string;sets:string|number;reps:string;rir:string;equipmentNote:string;key:string;slot:string};
export function personalize(base:Routine[],coach:Coach,date:string):Routine[]{
 const prefs=coach.prefs?.payload,p=prefs?.program;
 if(!p||!prefs)return base;
 if(!p.track)return [];
 if(prefs.place==="both"){
  const variant=(place:"home"|"gym")=>personalize(base,{...coach,prefs:{...coach.prefs!,payload:{...prefs,place,program:{...p,
    track:place==="home"&&p.track!=="inicio"?"casa":p.track,gear:place==="home"?p.homeGear??[]:p.gear}}}},date);
  return [...variant("home").filter(w=>w.program),...variant("gym")];
 }
 const week=phase(p.start,date),day=week*7;
 const place=prefs.place==="home"?"casa":"ginasio";
 const profile={place,derived:{level:p.level},older:p.older,goal:p.goal,trainingExperience:p.paused?"parado":"",trainingFocus:p.focus,trainingEquipment:{[place]:p.gear}};
 const history=[...coach.logs,...(coach.previous??[])].filter(l=>l.slot<date&&l.payload.full).sort((a,b)=>b.slot.localeCompare(a.slot));
 const output:Routine[]=[];
 for(const item of base){
  const [track,kind]=item.id.split(":");
  if(!(item.id in program)||item.custom){output.push(item);continue}
  if(track!==p.track)continue;
  const id=track==="inicio"?item.id+":"+place:item.id;
  const moves:Exercise[]=exercises(program,profile,track,kind,day,{},alternatives);
  if(!moves.length||moves.some(m=>m.equipmentNote.startsWith("Este exercício usa ")))continue;
  // Reserve the warm-up and spread the available time across the main movements
  // before spending the rest on extra sets. Never exceed a prescribed set count.
  let minutes=item.minutes;
  const finish:Routine["exercises"]=[];
  if(prefs.timedPlan){
   const budget=prefs.minutes;
   const max=moves.map(m=>Number(String(m.sets).split("–").at(-1)));
   const count=max.map(()=>0);
   let used=3;
   const add=(i:number)=>{
    const cost=count[i]===0?2:i===0?2.5:2;
    if(count[i]>=max[i]||used+cost>budget)return false;
    used+=cost;count[i]++;return true;
   };
   const core=Math.min(budget<=20?4:5,moves.length);
   for(let round=0;round<2;round++)for(let i=0;i<core;i++)add(i);
   for(let i=core;i<moves.length;i++)if(used+2*Math.min(max[i],2)<=budget){add(i);add(i)}
   for(let round=2;round<Math.max(...max);round++)
    for(let i=0;i<moves.length;i++)if(count[i]===round)add(i);
   for(let i=moves.length-1;i>=0;i--){
    if(!count[i])moves.splice(i,1);
    else if(count[i]<max[i])moves[i]={...moves[i],sets:count[i]};
   }
   if(!moves.length)continue;
   minutes=Math.ceil(used);
   const recovery=base.find(w=>w.id==="common:recovery"&&!w.custom);
   const mobility=recovery?.exercises.filter(x=>x.reps==="Cerca de 1 min"&&!moves.some(m=>m.name===x.name))
    .slice(0,Math.min(3,budget-minutes))??[];
   for(const x of mobility)finish.push({...x,note:"Mobilidade opcional · "+(x.note??"")});
   minutes+=finish.length;
  }
  output.push({...item,id:p.homeGear&&track==="inicio"?id:item.id,minutes,program:true,title:titles[item.id as keyof typeof titles],place:prefs.place,
   exercises:[...moves.map(m=>{
    const key=m.slot+"|"+m.key;
    const prev=history.find(l=>l.payload.id===(p.homeGear&&track==="inicio"?id:item.id))?.payload.performance?.find(e=>e.key===key);
    const hint=prev?progressHint({1:prev},2,m):"";
    const dose:Dose={key,sets:String(m.sets),rir:m.rir,timed:/\d\s*s\b/.test(m.reps),target:progressTarget(m),hint,last:prev?.sets};
    return {name:m.name,motion:m.name,note:m.equipmentNote,reps:m.sets+" × "+m.reps+" · RIR "+m.rir,dose}
   }),...finish]
  });
 }
 return output;
}
export {tracks};
