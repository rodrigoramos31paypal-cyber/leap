const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
function load(file, deps = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, "lib", file + ".ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  const result = {};
  new Function("exports", "require", outputText)(result, name => {
    if(name==="./foco/recipes.json")return {default:require("../lib/nutrition/foco/recipes.json")};
    if(name.startsWith("./foco/"))return require("../lib/nutrition/"+name);
    if(name === "server-only") return {};
    assert.ok(Object.hasOwn(deps, name), "Unexpected dependency " + name);
    return deps[name];
  });
  return result;
}
const catalog = load("nutrition/catalog", { "./recipes":load("nutrition/recipes") });
const planner = load("nutrition/planner");
const reference = load("nutrition/reference");
const recipes = catalog.getNutritionCatalog(true);
const dates = { ...load("my-day-model"), lisbonToday:() => "2026-12-18" };
const monday = "2026-12-14";
const inputs = {age:34,height:175,weight:73,activity:"moderate",sex:"male",goal:"manter",eligible:true};
function client() {
  const state = {
    user:{id:"test-owner",role:"client",approval_status:"approved",access_blocked:false},
    status:"active", row:null, calls:0
  };
  const db = { from(table) {
    assert.equal(table, "client_nutrition_plans");
    state.calls++;
    const filters = {};
    let change, inserting;
    return {
      insert(data){ change=data;inserting=true;return this; },
      update(data){ change=data;return this; },
      eq(key, value){ filters[key]=value;return this; },
      select(){return this;},
      async maybeSingle(){
        if(inserting){
          assert.equal(change.client_id,state.user.id);
          if(state.row)return {error:{code:"23505"}};
        }else{
          assert.equal(filters.client_id,state.user.id);
          if(change)assert.ok(filters.revision);
          if(!state.row||Object.keys(filters).some(k=>state.row[k]!==filters[k]))return {data:null};
        }
        if(change)state.row=structuredClone({...state.row,...change});
        return {data:structuredClone(state.row)};
      }
    };
  }};
  const layer=load("nutrition/saved-plan", {
    zod:require("zod"), "@/lib/supabase/server":{createClient:async()=>db,getCurrentProfile:async()=>state.user},
    "@/lib/my-day-model":dates, "./coach-store":{catalog:async()=>({recipes})},"./catalog":catalog, "./planner":planner,
    "./access":{getNutritionAccess:async()=>({status:state.status})}
  });
  return {...layer,state};
}

test("weekly plan survives insert, reload, swap, grocery checks, favourites and concurrent device revisions",async()=>{
  const {state,readPlan,persistPlan}=client();
  const first=await readPlan(recipes,monday);
  assert.equal(first.revision,null);
  first.plan.reference={...reference.estimate(inputs),...inputs};
  first.plan.favorites=[recipes[0].id];
  const saved=await persistPlan(first);
  assert.ok(saved.revision);
  assert.deepEqual(state.row.plan.reference,reference.estimate(inputs));
  assert.deepEqual(await persistPlan(first),{error:"conflict"});
  const one=await readPlan(recipes,monday);
  const two=await readPlan(recipes,monday);
  const next=planner.alternatives(recipes,one.plan,0,1)[0].id;
  one.plan=planner.swap(recipes,one.plan,0,1,next);
  one.plan.checks[7]=[planner.shopping(recipes,one.plan,7)[0].key];
  const update=await persistPlan(one);
  assert.ok(update.revision&&update.revision!==saved.revision);
  assert.deepEqual(await persistPlan(two),{error:"conflict"});
  const reload=await readPlan(recipes,monday);
  assert.deepEqual(reload.plan,one.plan);
  const future=await readPlan(recipes,"2026-12-21");
  assert.deepEqual(future.plan.favorites,one.plan.favorites);
  assert.deepEqual(future.plan.reference,one.plan.reference);
  assert.equal(future.plan.checks.flat().length,0);
  assert.deepEqual(await persistPlan(future),{error:"conflict"});
});

test("access is checked on each write, even if an old screen still holds the plan",async()=>{
  const {state,persistPlan}=client();
  const request={revision:null,plan:planner.buildPlan(recipes,monday)};
  for(const status of ["pending","none","unavailable"]){
    state.status=status;
    assert.deepEqual(await persistPlan(request),{error:"session"});
  }
  state.status="active";
  for(const change of [{role:"owner"},{approval_status:"pending"},{access_blocked:true}]){
    state.user={...state.user,...change};
    assert.deepEqual(await persistPlan(request),{error:"session"});
    state.user={...state.user,role:"client",approval_status:"approved",access_blocked:false};
  }
  state.user=null;
  assert.deepEqual(await persistPlan(request),{error:"session"});
  assert.equal(state.calls,0);
});

test("unknown dishes, incompatible days and invalid preference values never reach the plan table",async()=>{
  const {state,persistPlan}=client();
  const plan=planner.buildPlan(recipes,monday);
  for(const mutate of [p=>p.days[4][1]="unknown",p=>p.days.pop(),p=>p.prefs.omit=["unknown"],p=>p.days[4][0]=p.days[4][1]]){
    const altered=structuredClone(plan);
    mutate(altered);
    assert.deepEqual(await persistPlan({plan:altered,revision:null}),{error:"invalid"});
  }
  assert.equal(state.calls,0);
});

test("daily reference is optional, refuses unsupported profiles and only returns the calculated figures and goal",()=>{
  assert.deepEqual(Object.keys(reference.estimate(inputs)).sort(),["carbs","fat","goal","kcal","protein"]);
  for(const c of [{eligible:false},{age:17},{age:79},{sex:""},{weight:20},{weight:180},{height:NaN},{goal:"unknown"},{activity:""}]){
    assert.equal(reference.estimate({...inputs,...c}),null);
  }
  assert.ok(reference.estimate({...inputs,goal:"ganhar"}).kcal>reference.estimate(inputs).kcal);
});

test("the shop directs nutrition to the in-app plan and keeps packs and gifts",()=>{
  const text=fs.readFileSync(path.join(root,"app/app/loja/page.tsx"),"utf8");
  assert.match(text,/href: "\/app\/o-meu-dia"/);
  assert.match(text,/LEAP\+/);
  assert.match(text,/href: "\/app\/comprar"/);
  assert.match(text,/href: "\/app\/oferecer"/);
  assert.doesNotMatch(text,/leap-extra|21 Dias/i);
});
test("Porções · conservar na semana, recalcular totais, validar e repor ao trocar",async()=>{
 const {readPlan,persistPlan}=client(),{plan}=await readPlan(recipes,monday);
 const initial=planner.getMeals(recipes,plan,0),one=initial[0].recipe;
 const resized=planner.resizeMeal(recipes,plan,0,0,2);
 assert.equal(planner.totals(planner.getMeals(recipes,resized,0)).kcal,planner.totals(initial).kcal+one.kcal);
 assert.ok((await persistPlan({plan:resized,revision:null})).revision);
 const saved=await readPlan(recipes,monday);assert.equal(planner.portion(saved.plan,0,0),2);
 const changed=planner.swap(recipes,saved.plan,0,0,planner.alternatives(recipes,saved.plan,0,0)[0].id);
 assert.equal(planner.portion(changed,0,0),1);
 saved.plan.portions["0-0"].factor=-1;
 assert.deepEqual(await persistPlan(saved),{error:"invalid"});
});

test("Six meals survive save, reload, consumption and week rollover",async()=>{
 const {readPlan,persistPlan}=client();
 const first=await readPlan(recipes,monday);
 first.plan=planner.buildPlan(recipes,monday,first.plan,{prefs:{meals:[0,4,1,2,3,5],count:6,omit:[],times:{5:"22:30"},style:"Variedade"}});
 first.plan=planner.resizeMeal(recipes,first.plan,0,5,1.5);
 first.plan.eaten={"0-5":first.plan.days[0][5]};
 assert.ok((await persistPlan(first)).revision);
 const reload=await readPlan(recipes,monday);
 assert.deepEqual(reload.plan,first.plan);
 reload.plan.eaten["6-0"]=reload.plan.days[6][0];
 assert.equal((await persistPlan(reload)).error,"invalid");
 const week=await readPlan(recipes,"2026-12-21");
 assert.equal(week.plan.prefs.times[5],"22:30");
 assert.ok(!week.plan.eaten);
});
