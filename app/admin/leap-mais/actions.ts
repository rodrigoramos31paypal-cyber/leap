"use server";
import {requireCoach} from "@/lib/nutrition/coach-store";
import {revalidatePath} from "next/cache";
import {z} from "zod";
import {catalog,store,db,pt} from "@/lib/nutrition/coach-store";
import {lisbonToday,shiftDay,validDay,weekDays} from "@/lib/my-day-model";
import {slots,avoid,buildPlan} from "@/lib/nutrition/planner";
import catalogMoves from "@/lib/nutrition/foco/movements.json";
import exercises from "@/lib/nutrition/leap-workouts.json";
import type {Recipe} from "@/lib/nutrition/catalog-types";
const text=z.string().trim().min(1).max(500);
const count=z.coerce.number().int().positive().max(999);
export async function publishItem(raw:unknown){
 await requireCoach();
 try{
 const {kind,key,revision,value}=z.object({kind:z.enum(["assignment","recipe","workout","highlight"]),key:z.string().max(100),revision:z.string().uuid().optional(),value:z.unknown()}).parse(raw);
 const lib=await catalog(),today=lisbonToday(),monday=weekDays(today)[0];
 if(kind==="assignment"){
 const {client,day,id,note,mode}=z.object({mode:z.enum(["manual","free","auto"]),client:z.string().uuid(),day:z.string().refine(validDay),id:text,note:z.string().trim().max(500)}).parse(value);
 const workout=lib.workouts.find(x=>x.id===id);
 if(!workout||day<today||day>shiftDay(today,84))return "Escolhe um treino e uma data nas próximas 12 semanas.";
 const {data,error}=await db().from("nutrition_orders").select("id,expires_at,profiles!client_id!inner(id)").eq("client_id",client).eq("status","confirmed").or("stripe_mode.is.null,stripe_mode.eq.live").gt("expires_at",new Date().toISOString()).eq("profiles.role","client").eq("profiles.approval_status","approved").not("profiles.access_blocked","is",true).not("profiles.banned","is",true);
 if(error||!data?.some(o=>day<lisbonToday(new Date(o.expires_at))))return "Confirma o acesso ativo para esta data.";
 if(mode==="manual"&&(await pt(client,day,day)).length)return "Já existe uma sessão de PT nesse dia.";
 
 await store(client,kind,day,{workout,note:mode==="manual"?note:"",mode},revision);
 }else if(kind==="highlight"){
 if(!lib.recipes.some(r=>r.id===key))return "Receita indisponível.";
 await store(null,kind,monday,{id:key},revision);
 }else if(kind==="workout"){
 const w=z.object({title:text,minutes:count,place:z.enum(["home","gym","both"]),goal:z.enum(["Força","Resistência","Mobilidade"]),equipment:z.enum(["Sem material","Material doméstico","Halteres","Elástico","Ginásio"]),exercises:z.array(z.object({name:text,motion:text,reps:text,note:z.string().max(500).optional()})).min(1).max(40)}).parse(value);
 if(w.exercises.some(e=>!catalogMoves.some(a=>a.motion===e.motion&&a.name===e.name)&&!exercises.some(t=>t.exercises.some(a=>a.name===e.name&&a.motion===e.motion))))return "Seleciona exercícios da biblioteca.";
 const id=key||crypto.randomUUID();
 await store(null,kind,id,{...w,id},revision);
 }else{
 const num=z.number().finite().min(0).max(9999);
 const r=z.object({name:text,photo:text,video:z.string().regex(/^https:\/\/www\.instagram\.com\/reel\/[\w-]+\/?$/).optional(),minutes:count.optional(),servings:count,portion:text,kcal:num.positive(),protein:num,carbs:num,fat:num,slots:z.array(z.enum(["pequeno","almoco","lanche","jantar"])).min(1).max(slots.length),exclusions:z.array(z.string().refine(v=>avoid.includes(v))).max(avoid.length),autoPlan:z.boolean(),items:z.array(text).min(1).max(80),steps:z.array(text).min(1).max(80),alert:z.string().max(1000),shop:z.array(z.object({name:text,qty:num.nullable(),maximum:num.nullable(),unit:z.string().max(40),optional:z.boolean()})).min(1).max(80)}).parse(value);
 if(!lib.recipes.some(x=>x.photo===r.photo))return "Escolhe uma fotografia da biblioteca.";
 const id=key||crypto.randomUUID(),old=lib.recipes.find(x=>x.id===id);
 const recipe:Recipe={volume:0,page:0,...old,...r,id,title:r.name,illustrative:old?.photo!==r.photo||old.illustrative};
 if(old&&(JSON.stringify(old.items)!==JSON.stringify(r.items)||JSON.stringify(old.exclusions)!==JSON.stringify(r.exclusions))){
 delete recipe.diet;delete recipe.allergens;
 }
 if(!buildPlan([...lib.recipes.filter(x=>x.id!==id),recipe],monday))return "Ficariam refeições sem opções.";
 await store(null,kind,id,recipe,revision);
 }
 revalidatePath("/app/o-meu-dia");revalidatePath("/admin/leap-mais");return "";
 }catch(e){return e instanceof z.ZodError?"Revê os campos obrigatórios, quantidades e links.":"Não foi possível guardar. Atualiza antes de tentar novamente."}
}
