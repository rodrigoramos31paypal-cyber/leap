"use client";
import {recommendation,tracks} from "@/lib/nutrition/foco/engine.cjs";
import {estimate} from "@/lib/nutrition/reference";

import type {Prefs} from "@/lib/nutrition/coaching";

export function recommend(prefs:Prefs,answers:Record<string,string>,gear:string[],homeGear:string[]=[]){
 const read=(k:string)=>answers[k]??"",num=(k:string)=>Number(read(k).replace(",",".")),place=read("place");
 const age=num("age"),height=num("height"),weight=num("weight"),trainingExperience=read("experience"),trainingLimitation=read("limits"),trainingFocus=read("focus")==="gluteos"?"gluteos":"corpo",activityLevel=read("activity"),nutritionEligible=read("eligible")==="yes";
 const goal=read("goal")==="perder"?"perder":read("goal")==="ganhar"?"ganhar":"manter";
 const r=recommendation({age,height,weight,trainingExperience,trainingLimitation,trainingFocus,activityLevel,nutritionEligible,place:place==="both"?"ginasio":place,goal});
 if(r.pending||!r.level)return;
 const profile={...prefs,experience:r.level==="base"?"Iniciante":r.level==="intermedio"?"Intermédio":"Avançado",goal:"Força",place:place==="both"?"both":place==="casa"?"home":"gym",equipment:gear.includes("dumbbells")?"Halteres":gear.includes("band")?"Elástico":"Material doméstico",
 program:{track:r.track,level:r.level,goal,focus:trainingFocus,gear,...(place==="both"?{homeGear}:{}),paused:trainingExperience==="parado",older:age>=50,start:prefs.program?.start??""}} as Prefs;
 const ref=read("sex")?estimate({age,height,weight,activity:activityLevel,goal,eligible:nutritionEligible,sex:read("sex")}):undefined;
 return {profile,ref};
}
export function ProfileSummary({prefs}:{prefs:Prefs}){
 const p=prefs.program;
 if(!p)return null;
 return <div className="nl-highlight mb-3">{p.track?<><strong>{prefs.place==="both"?"Casa e ginásio":tracks[p.track]}</strong><p>{prefs.experience}{prefs.place==="both"?"":prefs.place==="home"?" · Casa":" · Ginásio"}</p><small>Se sentires dor, interrompe o exercício e fala com o João.</small></>:<>Fala com o João antes de treinares. As sugestões automáticas ficam suspensas.</>}</div>
}
