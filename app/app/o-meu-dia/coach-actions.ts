"use server";
import {z} from "zod";
import {planOwner} from "@/lib/nutrition/saved-plan";
import {getNutritionAccess} from "@/lib/nutrition/access";
import {catalog,coaching,store} from "@/lib/nutrition/coach-store";
import {lisbonToday} from "@/lib/my-day-model";
import {personalize} from "@/lib/nutrition/program";
const program=z.object({
 track:z.enum(["inicio","casa","geral","gluteos"]).nullable(),level:z.enum(["base","intermedio","avancado"]),
 paused:z.boolean(),older:z.boolean(),focus:z.enum(["corpo","gluteos"]),goal:z.enum(["manter","perder","ganhar"]),
 homeGear:z.array(z.enum(["dumbbells","barbell","cable","flat_bench","incline_bench","leg_press","leg_extension","leg_curl","band","mat","kettlebell"])).max(12).optional(),
 gear:z.array(z.enum(["dumbbells","barbell","cable","flat_bench","incline_bench","leg_press","leg_extension","leg_curl","band","mat","kettlebell"])).max(12),start:z.string().optional()
});
const setEntry=z.object({kg:z.number().min(0).max(1000).optional(),reps:z.number().int().positive().max(999).optional(),seconds:z.number().int().positive().max(7200).optional(),rir:z.number().int().min(0).max(10).optional()});
const options=z.object({mealDetails:z.boolean().optional(),timedPlan:z.boolean().optional(),performance:z.boolean().optional(),program:program.optional(),experience:z.enum(["Iniciante","Intermédio","Avançado"]).optional(),goal:z.enum(["Força","Mobilidade","Resistência"]),place:z.enum(["home","gym","both"]),equipment:z.enum(["Sem material","Material doméstico","Halteres","Elástico"]),minutes:z.number().int().refine(n=>[10,15,20,25,30,45,60].includes(n)),count:z.number().int().min(1).max(3),history:z.boolean(),feedback:z.boolean(),reference:z.boolean(),food:z.boolean()});
export async function saveCoach(input:unknown){
 try{
 const id=await planOwner();
 if(!id||(await getNutritionAccess()).status!=="active")return null;
 const pref=z.object({prefs:options,revision:z.string().uuid().optional()}).safeParse(input);
 if(pref.success){
 const {prefs,revision}=pref.data;
 if(prefs.program){
  const old=(await coaching(id)).prefs?.payload.program;
  prefs.program.start=old?.track===prefs.program.track&&old?.start?old.start:lisbonToday();
  if(prefs.program.track==="casa"&&prefs.place!=="home"||["geral","gluteos"].includes(prefs.program.track??"")&&prefs.place==="home")return null;
 }
 return await store(id,"prefs","settings",{...prefs,mealDetails:!!prefs.food&&!!prefs.mealDetails,feedback:prefs.history&&prefs.feedback},revision);
 }
 const resume=z.object({day:z.literal(lisbonToday()),resume:z.string().uuid(),id:z.string().max(100)}).safeParse(input);
 if(resume.success){
 const {day,resume:revision,id:workoutId}=resume.data;
 const current=(await coaching(id)).logs.find(l=>l.slot===day);
 if(!current||current.revision!==revision||current.payload.full!==false||current.payload.id!==workoutId)return null;
 return await store(id,"session",day,{...current.payload,full:true},revision);
 }
 const {entries,...log}=z.object({entries:z.array(z.array(setEntry).max(8)).max(40).optional(),day:z.literal(lisbonToday()),id:z.string().max(100),share:z.boolean().default(true),full:z.boolean(),effort:z.enum(["","Leve","Moderado","Exigente"]),note:z.string().trim().max(500)}).parse(input);
 const [lib,week]=await Promise.all([catalog(),coaching(id)]);
 const w=week.assignments.find(a=>a.slot===log.day&&a.payload.mode==="manual"&&a.payload.workout.id===log.id)?.payload.workout??(week.prefs?.payload.program?personalize(lib.workouts,week,log.day):lib.workouts).find(w=>w.id===log.id);
 if(!w)return null;
 const performance=[];
 for(const [index,sets] of (entries??[]).entries()){
  if(!sets.some(set=>Object.keys(set).length))continue;
  const ex=w.exercises[index],dose=ex?.dose;
  if(!dose||sets.length>Number(dose.sets.split("–").at(-1))||sets.some(set=>dose.timed?set.reps!==undefined:set.seconds!==undefined))return null;
  performance.push({key:dose.key,name:ex.name,sets,target:dose.target});
 }
 return await store(id,"session",log.day,{...log,performance,shareSets:log.share&&!!week.prefs?.payload.performance&&!!week.prefs?.payload.history,share:log.share&&!!week.prefs?.payload.history,shareNote:log.share&&!!week.prefs?.payload.feedback,title:w.title});
 }catch{return null}
}

export async function renewalChoice(reference?:string,answer?:boolean):Promise<string|null>{
 try{
  if(answer!==undefined && (typeof answer!=="boolean"||typeof reference!=="string"))return null;
  if((await getNutritionAccess()).status!=="active")return null;
  const {createClient}=await import("@/lib/supabase/server");
  const client=await createClient();
  const {data,error}=await (client as any).rpc("leap_renewal_choice",{p_reference:reference??null,p_answer:answer??null});
  return !error&&typeof data==="string"?data:null;
 }catch{return null}
}
