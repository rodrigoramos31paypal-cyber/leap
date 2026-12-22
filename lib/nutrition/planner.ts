import {compatible} from "./foco/compatible.cjs";
import type { MealSlot, Recipe, ShopItem } from "./catalog-types";

export const slots: MealSlot[] = ["pequeno","almoco","lanche","jantar"];
export const labels = ["Pequeno-almoço","Almoço","Lanche da tarde","Jantar","Meio da manhã","Ceia"];
export const avoid = ["Carne de vaca","Peixe","Frango","Ovos","Leite","Glúten","Amendoim","Abacate","Banana"];
export const pantry = ["Banana","Ovos","Iogurte","Frango","Salmão","Batata-doce","Abacate","Queijo","Carne de vaca","Tomate","Granola","Pão"];
export const WEEK = 7;
export const nutritionKeys = ["kcal","protein","carbs","fat"] as const;
export type Reference = Record<typeof nutritionKeys[number], number> & { goal: "ganhar"|"manter"|"perder" };
export const extraFoods={"soja":"Soja","sesamo":"Sésamo","mostarda":"Mostarda","frutos-casca":"Frutos de casca rija","aipo":"Aipo","sulfitos":"Sulfitos"};
export type Preferences = { vegetarian?:boolean;excludeTags?:string[];count:number; style?:string; meals?:number[]; times?:Record<string,string>; omit: string[] };
export type Plan = {
  eaten?:Record<string,string>;
  portions?:Record<string,{id:string;factor:number}>;
  monday: string;
  prefs: Preferences;
  reference: Reference|null;
  favorites: string[];
  days: string[][];
  // A source day points to the original lunch of the following day, for undo.
  carry: Record<string,{original:string; from:number}>;
  checks: string[][];
  seed: number;
};
export const mealOrder=[0,4,1,2,3,5];
export function activeSlots(value:number|Preferences){
 const count=typeof value==="number"?value:value.count;
 if(typeof value!=="number"&&value.meals)return mealOrder.filter(k=>value.meals!.includes(k));
 return count===3?[0,1,3]:[0,1,2,3];
}
export function mealLabel(p:Preferences,k:number){
 return labels[k]+(p.times?.[k]?" · "+p.times[k]:"");
}
export function toggle<T>(values:T[], item:T) {
  return values.includes(item) ? values.filter(v=>v!==item) : [...values,item];
}
export function fits(r:Recipe,prefs:Preferences) {
  if(prefs.vegetarian||prefs.excludeTags?.length){
    if(!r.diet||!r.allergens||!compatible(r,{diet:prefs.vegetarian?"vegetariano":"todos",allergies:prefs.excludeTags},undefined))return false;
  }
  return !prefs.omit.some(k=>r.exclusions.includes(k));
}
export function canPlan(r:Recipe,slot:number,prefs:Preferences) {
  return r.autoPlan && r.slots.includes(slots[slot>=4&&slot<=5?2:slot]) && fits(r,prefs);
}
export function buildPlan(recipes:Recipe[], monday:string, old?:Plan, options?:{prefs?:Preferences; regenerate?:boolean; demo?:boolean}): Plan|null {
  const prefs=options?.prefs??old?.prefs??{count:4,omit:[]};
  const keep=old?.monday===monday&&!options?.regenerate;
  const seed=((old?.seed??0)+(options?.regenerate?1:0))%100000;
  const first=new Date(monday+"T12:00Z").getTime();
  const offset=options?.demo?0:Math.floor(first/604800000)+seed*13;
  const days:string[][]=[];
  const bySlot=labels.map((_,k)=>recipes.filter(r=>canPlan(r,k,prefs)));
  const active=activeSlots(prefs);
  if(!active.length||prefs.count!==active.length||options?.demo&&active.some(k=>k>=4))return null;
  if(active.some(k=>!bySlot[k].length)||new Set(active.flatMap(k=>bySlot[k].map(r=>r.id))).size<active.length)return null;
  if(active.filter(k=>[2,4,5].includes(k)).length>bySlot[2].length)return null;
  const uses=new Map<string,number>();
  for(let day=0;day<7;day++) {
    const row:string[]=Array(active.some(k=>k>=4)?6:4).fill("");
    // Keep compatible selections first, including deliberate swaps.
    if(old?.monday===monday)for(const k of active){
      if(!keep&&!old.eaten?.[day+"-"+k])continue;
      const id=old.days[day]?.[k];
      if(bySlot[k].some(r=>r.id===id)&&!row.includes(id))row[k]=id;
    }
    const missing=active.filter(k=>!row[k]).sort((a,b)=>bySlot[a].length-bySlot[b].length);
    // Backtrack for restrictive preferences, rather than reintroducing an excluded food.
    function fill(i:number):boolean {
      if(i===missing.length)return true;
      const k=missing[i],pool=bySlot[k];
      const ix=(offset+day*5+k*3)%pool.length;
      const options=[...pool.slice(ix),...pool.slice(0,ix)]
        .filter(r=>!row.includes(r.id))
        .sort((a,b)=>(uses.get(a.id)??0)-(uses.get(b.id)??0));
      if(prefs.style==="Preparação rápida")options.sort((a,b)=>Number((a.minutes??999)>20)-Number((b.minutes??999)>20));
      if(prefs.style==="Cozinhar para vários dias")options.sort((a,b)=>Number(b.servings>=2)-Number(a.servings>=2));
      for(const r of options){
        row[k]=r.id;
        if(fill(i+1))return true;
        row[k]="";
      }
      return false;
    }
    if(!fill(0))return null;
    if(options?.demo)for(const k of active)row[k]=recipes[k].id;
    days.push(row);
    for(const id of row)uses.set(id,(uses.get(id)??0)+1);
  }
  const plan:Plan={
    ...(old?.monday===monday&&old.eaten?{eaten:{...old.eaten}}:{}),
    ...(old?.monday===monday&&old.portions?{portions:keep?{...old.portions}:Object.fromEntries(Object.entries(old.portions).filter(([key])=>old.eaten?.[key]))}:{}),monday,prefs,days,seed,reference:old?.reference??null,
    favorites:old?.favorites.filter(id=>recipes.some(r=>r.id===id))??[],
    checks:old?.monday===monday?old.checks:Array.from({length:8},()=>[]),
    carry:keep?{...old.carry}:{},
  };
  if(old?.monday===monday&&Object.entries(old.eaten??{}).some(([key,id])=>days[Number(key[0])]?.[Number(key[2])]!==id))return null;
  return reconcile(recipes,plan);
}
export function portion(plan:Plan,day:number,slot:number){
  const value=plan.portions?.[day+"-"+slot];
  return value&&value.id===plan.days[day]?.[slot]?value.factor:1;
}
export function resizeMeal(recipes:Recipe[],plan:Plan,day:number,slot:number,factor:number){
  const id=plan.days[day]?.[slot];
  if(plan.eaten?.[day+"-"+slot]||!id||![0.5,1,1.5,2].includes(factor)||plan.carry[day]?.from===slot||(slot===1&&plan.carry[day-1]))return plan;
  const portions={...plan.portions,[day+"-"+slot]:{id,factor}};
  return reconcile(recipes,{...plan,portions,carry:{...plan.carry}});
}
export function getMeals(recipes:Recipe[],plan:Plan,day:number) {
  // Shared views deliberately receive only the count and selected recipe IDs.
  const selected=plan.prefs.meals?activeSlots(plan.prefs):mealOrder.filter(k=>plan.days[day][k]);
  return selected.map(slot=>({
    slot,factor:portion(plan,day,slot),recipe:recipes.find(r=>r.id===plan.days[day][slot])!,
    reused:slot===1&&!!plan.carry[day-1],
  }));
}
export function totals(menu:ReturnType<typeof getMeals>) {
  const sum={kcal:0,carbs:0,protein:0,fat:0};
  for(const key of nutritionKeys)sum[key]=Math.round(menu.reduce((n,{recipe,factor})=>n+recipe[key]*(factor??1),0)*10)/10;
  return sum;
}
export function alternatives(recipes:Recipe[],plan:Plan,day:number,slot:number) {
  const current=recipes.find(r=>r.id===plan.days[day][slot]);
  const distance=(r:Recipe)=>current?nutritionKeys.reduce((n,k)=>n+Math.abs(current[k]-r[k])/Math.max(1,current[k],r[k]),0):0;
  return recipes.filter(r=>canPlan(r,slot,plan.prefs)&&!plan.days[day].includes(r.id)).sort((a,b)=>distance(a)-distance(b));
}
export function swap(recipes:Recipe[],plan:Plan,day:number,slot:number,id:string) {
  if(plan.eaten?.[day+"-"+slot]||!activeSlots(plan.prefs).includes(slot)||!alternatives(recipes,plan,day,slot).some(r=>r.id===id))return plan;
  const days=plan.days.map((row,d)=>d===day?row.map((v,k)=>k===slot?id:v):row);
  return reconcile(recipes,{...plan,days,carry:{...plan.carry}});
}
export function spare(recipes:Recipe[],plan:Plan,d:number) {
  if(plan.eaten?.[(d+1)+"-1"]||!activeSlots(plan.prefs).includes(1)||d>=6||plan.carry[d]||plan.carry[d+1]?.from===1)return;
  return getMeals(recipes,plan,d).find(({slot,recipe,reused})=>
    [1,3].includes(slot)&&portion(plan,d,slot)===1&&!reused&&recipe.servings>=2&&recipe.slots.includes("almoco")&&!plan.days[d+1].includes(recipe.id));
}
export function applySecondPortion(recipes:Recipe[],plan:Plan,d:number) {
  const extra=spare(recipes,plan,d);
  if(!extra)return plan;
  const days=plan.days.map((row,i)=>i===d+1?row.map((id,k)=>k===1?extra.recipe.id:id):row);
  const carry={...plan.carry,[d]:{original:plan.days[d+1][1],from:extra.slot}};
  return reconcile(recipes,{...plan,days,carry});
}
export function undoExtra(recipes:Recipe[],plan:Plan,d:number) {
  const original=plan.carry[d]?.original;
  if(!original)return plan;
  const choices=alternatives(recipes,plan,d+1,1);
  const id=choices.find(r=>r.id===original)?.id??choices[0]?.id;
  if(id)return swap(recipes,plan,d+1,1,id);
  const carry={...plan.carry};
  delete carry[d];
  return reconcile(recipes,{...plan,carry});
}
export const sections=["Fruta e legumes","Carne, peixe e ovos","Laticínios","Pão e cereais","Despensa e temperos","Opcionais"];
export const normalize=(text:string)=>text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
export const contains=(r:Recipe,word:string)=>normalize([r.name,r.title,...r.items,...r.shop.map(it=>it.name)].join(" ")).includes(normalize(word).replace(/^ovos$/,"ovo"));
function section(name:string,optional:boolean) {
  if(optional)return 5;
  const n=normalize(name);
  if(/^(banana|amoras|framboesas|mirtilos|beterraba|couve|feijao-verde|manjericao|hortela|mistura de legumes|pimentos|espargos|espinafres|manga|batata|frutos vermelhos|alho$|abacate|pepino|tomate|lima|cebola|alface|brocolos|cenoura|ma[cç]a|alho-frances|morango|pera|curgete|cogumelo|abobora|laranja|ananas|coentros|pimento |legumes|rucula|salsa|uva|kiwi|fruta|limao)/.test(n))return 0;
  if(/^(carne|hamburguer|gemas|presunto|guanciale|lombo|ovos?|claras?|peito|frango|atum|salmao|bacalhau|peru|bife|camarao|pescada|fiambre|filete|porco|vaca|pescad)/.test(n))return 1;
  if(/^(leite|burrata|parmesao|pecorino|quark|iogurte|queijo|skyr|requeijao|mozzarella|ricota|natas|manteiga$)/.test(n))return 2;
  if(/^(tortilha|penne|pappardelle|rigatoni|corn flakes|granola|farinha|pao|wrap|aveia|flocos|massa |arroz|quinoa|cuscuz|bolacha|esparguete|cereais)/.test(n))return 3;
  return 4;
}
export const fmt=(n:number)=>n.toLocaleString("pt-PT",{maximumFractionDigits:3}).replace(/^(\d)(\d{3})$/,"$1 $2");
function numberOf(n:number){
  const f=["","¼","½","¾"][(n%1)*4];
  return f?(n>=1?Math.floor(n):"")+f:fmt(n);
}
function quantity(item:ShopItem) {
  if(item.qty==null)return item.optional?"Opcional":"q.b.";
  const plural:Record<string,string>={"colher de chá":"colheres de chá","colher de sopa":"colheres de sopa","mão-cheia":"mãos-cheias",dente:"dentes",fatia:"fatias",folha:"folhas",dose:"doses"};
  const unit=item.qty>1?(plural[item.unit]||item.unit):item.unit;
  return (numberOf(item.qty)+(item.maximum!=null&&item.maximum!==item.qty?"–"+numberOf(item.maximum):"")+" "+unit).trim();
}
export function shopping(recipes:Recipe[],plan:Plan,range:number) {
  const map=new Map<string,{name:string;group:number;parts:Map<string,ShopItem>}>();
  for(const d of range===WEEK?[0,1,2,3,4,5,6]:[range]){
    for(const {recipe,reused,factor} of getMeals(recipes,plan,d)){
      if(reused)continue;
      const batches=Math.ceil(factor/recipe.servings);
      for(const source of recipe.shop){
        const ing={...source};
        if(ing.qty!=null)ing.qty*=batches;
        if(ing.maximum!=null)ing.maximum*=batches;
        const id=normalize(ing.name)+"|"+ing.optional;
        const entry=map.get(id)??{name:ing.name,group:section(ing.name,ing.optional),parts:new Map<string,ShopItem>()};
        map.set(id,entry);
        const unit=ing.unit+"|"+(ing.qty==null);
        const old=entry.parts.get(unit);
        if(!old)entry.parts.set(unit,{...ing});
        else if(ing.qty!=null&&old.qty!=null){
          old.maximum=(old.maximum??old.qty)+(ing.maximum??ing.qty);
          old.qty+=ing.qty;
        }
      }
    }
  }
  return [...map.entries()].map(([id,entry])=>{
    const amount=[...entry.parts.values()].map(quantity).join(" + ");
    return {key:id+"|"+amount,amount,name:entry.name,group:entry.group};
  }).sort((a,b)=>a.group-b.group||a.name.localeCompare(b.name,"pt-PT"));
}
function reconcile(recipes:Recipe[],plan:Plan) {
  for(const [key,c] of Object.entries(plan.carry)){
    const d=Number(key),id=plan.days[d]?.[c.from];
    const r=recipes.find(r=>r.id===id);
    if(!r||r.servings<2||![1,3].includes(c.from)||plan.days[d+1]?.[1]!==id||c.from===1&&plan.carry[d-1])delete plan.carry[key];
  }
  if(plan.eaten)plan.eaten=Object.fromEntries(Object.entries(plan.eaten).filter(([key,id])=>{
    const [day,slot]=key.split("-").map(Number);
    return plan.days[day]?.[slot]===id;
  }));
  if(plan.portions){
    plan.portions=Object.fromEntries(Object.entries(plan.portions).filter(([key,v])=>{
      const [d,k]=key.split("-").map(Number);
      return v.factor!==1&&plan.days[d]?.[k]===v.id&&plan.carry[d]?.from!==k&&!(k===1&&plan.carry[d-1]);
    }));
  }
  plan.checks=plan.checks.map((checks,d)=>{
    if(!checks.length)return checks;
    const valid=new Set(shopping(recipes,plan,d).map(x=>x.key));
    return checks.filter(k=>valid.has(k));
  });
  return plan;
}

export function suggestPortions(recipes:Recipe[],plan:Plan,d:number){
 const ref=plan.reference,menu=getMeals(recipes,plan,d);
 if(!ref||menu.length<3||!nutritionKeys.every(k=>Number.isFinite(ref[k])&&ref[k]>0))return null;
 const sum=totals(menu);
 const distance=(t:typeof sum)=>nutritionKeys.reduce((n,k)=>n+Math.abs(t[k]-ref[k])/ref[k],0);
 let score=distance(sum);
 let best=menu.map(m=>m.factor);
 const current=[...best];
 function visit(i:number){
  if(i===menu.length){
   const t=totals(menu.map((m,j)=>({...m,factor:current[j]})));
   const s=distance(t);
   if(s<score&&Math.abs(t.kcal-ref!.kcal)<Math.abs(sum.kcal-ref!.kcal)){
    score=s;best=[...current];
   }
   return;
  }
  const m=menu[i];
  const locked=m.reused||plan.carry[d]?.from===m.slot||plan.eaten?.[d+"-"+m.slot]||m.factor!==1;
  for(const n of locked?[m.factor]:[1,0.5,1.5]){
    current[i]=n;visit(i+1);
  }
 }
 visit(0);
 let next=plan;
 const changes:string[]=[];
 menu.forEach((m,i)=>{
  if(best[i]===m.factor)return;
  next=resizeMeal(recipes,next,d,m.slot,best[i]);
  changes.push(labels[m.slot]+" · "+fmt(best[i])+(best[i]>1?" doses":" dose"));
 });
 return changes.length?{changes,plan:next,sum:totals(getMeals(recipes,next,d))}:null;
}
