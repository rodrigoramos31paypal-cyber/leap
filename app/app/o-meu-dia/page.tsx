import { redirect } from "next/navigation";
import { getNutritionAccess } from "@/lib/nutrition/access";
import { loadClientWeekActivity } from "@/lib/nutrition/activity";
import { getNutritionCatalog } from "@/lib/nutrition/catalog";
import { buildPlan } from "@/lib/nutrition/planner";
import { planOwner, readPlan } from "@/lib/nutrition/saved-plan";
import { lisbonToday, weekDays } from "@/lib/my-day-model";
import { ClientDay } from "./client-day";
import workouts from "@/lib/nutrition/leap-workouts.json";
import "./nutrition.css";

export const dynamic = "force-dynamic";
export default async function ClientDayPage(){
  const today=lisbonToday();
  const days=weekDays(today);
  const owner=await planOwner();
  if(!owner)redirect("/app/dashboard");
  const [activity,workspace]=await Promise.all([
    loadClientWeekActivity(today).catch(()=>({today,days,byDay:days.map(()=>[]),unavailable:true})),
    loadNutrition(days[0]),
  ]);
  return <ClientDay key={[owner,today,workspace.access.status].join(":")} activity={activity} workouts={workspace.access.status==="active"?workouts:workouts.filter(w=>w.id==="casa:C")} {...workspace}/>;
}
async function loadNutrition(monday:string){
  const access=await getNutritionAccess();
  if(access.status==="unavailable")return {access,recipes:[],saved:null};
  const paid=access.status==="active";
  const recipes=getNutritionCatalog(paid);
  if(paid){
    const saved=await readPlan(recipes,monday).catch(()=>null);
    return {access,recipes:saved?recipes:[],saved};
  }
  const plan=buildPlan(recipes,monday,undefined,{demo:true});
  return {access,recipes,saved:plan?{plan,revision:null}:null};
}
