import {renewalChoice} from "./coach-actions";
import {personalize} from "@/lib/nutrition/program";
import {catalog,coaching} from "@/lib/nutrition/coach-store";
import { redirect } from "next/navigation";
import { getNutritionAccess } from "@/lib/nutrition/access";
import { loadClientWeekActivity } from "@/lib/nutrition/activity";
import { getNutritionCatalog } from "@/lib/nutrition/catalog";
import { buildPlan } from "@/lib/nutrition/planner";
import { planOwner, profileAge, readPlan } from "@/lib/nutrition/saved-plan";
import { lisbonToday, weekDays } from "@/lib/my-day-model";
import { ClientDay } from "./client-day";
import workouts from "@/lib/nutrition/leap-workouts.json";
import "./nutrition.css";

export const dynamic = "force-dynamic";
export default async function ClientDayPage({searchParams}:{searchParams?:Promise<{partilha?:string}>}){
  const today=lisbonToday();
  const days=weekDays(today);
  const owner=await planOwner();
  if(!owner)redirect("/app/dashboard");
  const [activity,workspace]=await Promise.all([
    loadClientWeekActivity(today).catch(()=>({today,days,byDay:days.map(()=>[]),unavailable:true})),
    loadNutrition(days[0],owner),
  ]);
  return <ClientDay privacy={(await searchParams)?.partilha==="1"} key={[owner,today,workspace.access.status].join(":")} activity={activity} workouts={workspace.access.status==="active"?workspace.library??workouts:workouts.filter(w=>w.id==="geral:A")} {...workspace}/>;
}
async function loadNutrition(monday:string,owner:string){
  const access=await getNutritionAccess();
  if(access.status==="unavailable")return {access,recipes:[],saved:null};
  const paid=access.status==="active";
  const recipes=getNutritionCatalog(paid);
  if(paid){
    try{
      const [renewal,lib,week,age]=await Promise.all([renewalChoice(),catalog(),coaching(owner),profileAge(owner,lisbonToday())]);
      const saved=await readPlan(lib.recipes,monday);
      return {renewal,access,recipes:lib.recipes,saved,library:personalize(lib.workouts,week,lisbonToday()),coach:{...week,age,draftKey:"leap-plus:v1:"+owner,previous:week.previous?.map(l=>({...l,payload:{...l.payload,performance:l.payload.performance,note:"",effort:""}})),highlight:lib.highlight}};
    }catch{return {access,recipes:[],saved:null}}
  }
  const plan=buildPlan(recipes,monday,undefined,{demo:true});
  return {draftKey:"leap-plus:v1:"+owner,access,recipes,saved:plan?{plan,revision:null}:null};
}
