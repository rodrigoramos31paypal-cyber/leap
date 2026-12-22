const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const ts=require("typescript");
const path=require("node:path");
const workouts=require("../lib/nutrition/leap-workouts.json");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
test("LEAP+ · exercícios com demonstrações locais e prescrições",()=>{
 const window={};
 vm.runInNewContext(read("public/leap-plus-motion.js"),{window});
 assert.equal(new Set(workouts.map(w=>w.id)).size,13);
 for(const w of workouts){
  assert.ok(w.exercises.length && w.minutes>0);
  for(const x of w.exercises){
   assert.ok(x.reps && x.name && window.FocoWorkoutMotion.has(x.motion),x.name);
  }
 }
});
for(const status of ["active","none","pending","unavailable"])test("LEAP+ · catálogo entregue pelo servidor · "+status,async()=>{
 const code=ts.transpileModule(read("app/app/o-meu-dia/page.tsx"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mocks={
   "./coach-actions":{renewalChoice:async()=>null},
   "@/lib/nutrition/program":{personalize:base=>base},
   "@/lib/nutrition/coach-store":{catalog:async()=>({recipes:[],workouts}),coaching:async()=>({})},
   "./client-day":{ClientDay:()=>null},"./nutrition.css":{},"@/lib/nutrition/leap-workouts.json":workouts,
   "@/lib/nutrition/access":{getNutritionAccess:async()=>({status})},
   "@/lib/nutrition/activity":{loadClientWeekActivity:async()=>({})},
   "@/lib/nutrition/catalog":{getNutritionCatalog:()=>[]},
   "@/lib/nutrition/planner":{buildPlan:()=>({})},
   "@/lib/nutrition/saved-plan":{profileAge:async()=>32,planOwner:async()=>"fixture",readPlan:async()=>({})},
   "@/lib/my-day-model":{lisbonToday:()=>"2026-12-18",weekDays:()=>["2026-12-14"]}
 };
 const mod={};new Function("exports","require",code)(mod,id=>mocks[id]??require(id));
 const view=await mod.default({});
 assert.deepEqual(view.props.workouts.map(w=>w.id),status==="active"?workouts.map(w=>w.id):["geral:A"]);
 if(status!=="active"){
   assert.deepEqual(view.props.workouts,workouts.filter(w=>w.id==="geral:A"));
   assert.ok(!JSON.stringify(view.props).includes("Remada com mochila"));
   assert.equal(view.props.workouts[0].exercises[0].name,"Supino com halteres");
 }
});
