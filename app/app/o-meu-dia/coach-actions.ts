"use server";
import {z} from "zod";
import {planOwner} from "@/lib/nutrition/saved-plan";
import {getNutritionAccess} from "@/lib/nutrition/access";
import {catalog,coaching,store} from "@/lib/nutrition/coach-store";
import {lisbonToday} from "@/lib/my-day-model";
const options=z.object({experience:z.enum(["Iniciante","Intermédio","Avançado"]).optional(),goal:z.enum(["Força","Mobilidade","Resistência"]),place:z.enum(["home","gym","both"]),equipment:z.enum(["Sem material","Material doméstico","Halteres","Elástico"]),minutes:z.number().int().min(10).max(25),count:z.number().int().min(1).max(3),history:z.boolean(),feedback:z.boolean(),reference:z.boolean(),food:z.boolean()});
export async function saveCoach(input:unknown){
 try{
 const id=await planOwner();
 if(!id||(await getNutritionAccess()).status!=="active")return null;
 const pref=z.object({prefs:options,revision:z.string().uuid().optional()}).safeParse(input);
 if(pref.success){
 const {prefs,revision}=pref.data;
 return await store(id,"prefs","settings",{...prefs,feedback:prefs.history&&prefs.feedback},revision);
 }
 const log=z.object({day:z.literal(lisbonToday()),id:z.string().max(100),share:z.boolean().default(true),full:z.boolean(),effort:z.enum(["","Leve","Moderado","Exigente"]),note:z.string().trim().max(500)}).parse(input);
 const [lib,week]=await Promise.all([catalog(),coaching(id)]);
 const w=week.assignments.find(a=>a.slot===log.day&&a.payload.mode==="manual"&&a.payload.workout.id===log.id)?.payload.workout??lib.workouts.find(w=>w.id===log.id);
 if(!w)return null;
 return await store(id,"session",log.day,{...log,share:log.share&&!!week.prefs?.payload.history,shareNote:log.share&&!!week.prefs?.payload.feedback,title:w.title});
 }catch{return null}
}
