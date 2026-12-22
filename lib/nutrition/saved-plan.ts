import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { lisbonToday, weekDays, validDay } from "@/lib/my-day-model";
import { buildPlan, avoid, extraFoods, type Plan } from "./planner";
import type { Recipe } from "./catalog-types";

import {catalog} from "./coach-store";
import { getNutritionAccess } from "./access";

const id=z.string().min(1).max(100);
const planSchema=z.object({
  monday:z.string().refine(validDay),
  eaten:z.record(z.string().regex(/^[0-6]-[0-5]$/),id).optional(),
  portions:z.record(z.string().regex(/^[0-6]-[0-5]$/),z.object({id,factor:z.union([z.literal(0.5),z.literal(1),z.literal(1.5),z.literal(2)])})).optional(),
  seed:z.number().int().min(0).max(99999),
  prefs:z.object({style:z.enum(["Preparação rápida","Variedade","Cozinhar para vários dias"]).optional(),vegetarian:z.boolean().optional(),excludeTags:z.array(z.string().refine(k=>Object.hasOwn(extraFoods,k))).max(6).optional(),count:z.number().int().min(1).max(6),
    meals:z.array(z.number().int().min(0).max(5)).min(1).max(6).optional(),
    times:z.record(z.string().regex(/^[0-5]$/),z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).optional(),omit:z.array(z.string().refine(v=>avoid.includes(v))).max(avoid.length)}).refine(p=>p.meals?p.meals.length===p.count&&new Set(p.meals).size===p.count:[3,4].includes(p.count)),
  days:z.array(z.array(z.string().max(100)).refine(row=>row.length===4||row.length===6)).length(7),
  favorites:z.array(id).max(500),
  reference:z.object({kcal:z.number().int().min(1200).max(5000),protein:z.number().int().positive().max(600),carbs:z.number().int().positive().max(1250),fat:z.number().int().positive().max(200),goal:z.enum(["manter","perder","ganhar"])}).nullable(),
  carry:z.record(z.string().regex(/^[0-5]$/),z.object({original:id,from:z.union([z.literal(1),z.literal(3)])})),
  checks:z.array(z.array(z.string().max(600)).max(600)).length(8),
});
export type SavedPlan={plan:Plan;revision:string|null};
export type SaveResult={revision:string}|{error:"session"|"invalid"|"conflict"|"network"};
export async function planOwner(){
  const p=await getCurrentProfile();
  return p?.role==="client"&&!p.access_blocked&&p.approval_status==="approved"?p.id:null;
}
// Restricted to the authenticated connection and guarded again by RLS.
async function plans(){
  const client=await createClient();
  return (client as unknown as SupabaseClient).from("client_nutrition_plans");
}
export async function readPlan(recipes:Recipe[],monday:string):Promise<SavedPlan|null>{
  const owner=await planOwner();
  if(!owner)return null;
  const {data,error}=await (await plans()).select("plan,revision").eq("client_id",owner).maybeSingle();
  if(error)return null;
  const previous=data?planSchema.safeParse(data.plan):null;
  if(previous&&!previous.success)return null;
  const plan=buildPlan(recipes,monday,previous?.data);
  return plan?{plan,revision:data?.revision??null}:null;
}
export async function persistPlan(input:unknown):Promise<SaveResult>{
  const parsed=z.object({revision:z.string().uuid().nullable(),plan:planSchema}).safeParse(input);
  if(!parsed.success)return {error:"invalid"};
  const {revision,plan}=parsed.data;
  if(Object.keys(plan.eaten??{}).some(key=>Number(key[0])>weekDays(lisbonToday()).indexOf(lisbonToday())))return {error:"invalid"};
  if(plan.monday!==weekDays(lisbonToday())[0])return {error:"conflict"};
  const owner=await planOwner();
  if(!owner||(await getNutritionAccess()).status!=="active")return {error:"session"};
  const clean=buildPlan((await catalog()).recipes,plan.monday,plan);
  if(!clean||JSON.stringify(clean.days)!==JSON.stringify(plan.days))return {error:"invalid"};
  const table=await plans();
  // Compare-and-swap keeps a stale tab from overwriting the current week.
  const next=crypto.randomUUID();
  const write=revision
    ?table.update({plan:clean,revision:next}).eq("client_id",owner).eq("revision",revision)
    :table.insert({client_id:owner,plan:clean,revision:next});
  const {error,data}=await write.select("revision").maybeSingle();
  if(error)return {error:error.code==="23505"?"conflict":error.code==="42501"?"session":"network"};
  return data?.revision===next?{revision:next}:{error:"conflict"};
}

export async function profileAge(owner:string,today:string){
  try{
    const client=await createClient();
    const {data}=await (client as unknown as SupabaseClient).from("profiles").select("date_of_birth").eq("id",owner).maybeSingle();
    const dob=data?.date_of_birth;
    if(typeof dob!=="string"||!validDay(dob))return;
    const age=Number(today.slice(0,4))-Number(dob.slice(0,4))-Number(today.slice(5)<dob.slice(5));
    return age>0&&age<=110?age:undefined;
  }catch{return}
}
