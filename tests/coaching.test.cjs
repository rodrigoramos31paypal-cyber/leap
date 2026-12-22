const test=require("node:test"),assert=require("node:assert/strict"),ts=require("typescript"),fs=require("fs");
const workouts=require("../lib/nutrition/leap-workouts.json");
function load(path,mocks={}){
 const code=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={};new Function("exports","require",code)(mod,k=>mocks[k]??require(k));return mod;
}
const {initial,schedule,shared}=load("lib/nutrition/coaching.ts");
const {weekDays}=load("lib/my-day-model.ts");
const today="2026-12-22",days=weekDays(today),week={today,days,byDay:days.map(()=>[])};
const c={prefs:{payload:initial},assignments:[],logs:[]};
test("Manual, livre, automático e indisponibilidade",()=>{
 const a={slot:today,payload:{mode:"manual",workout:workouts[1]}};
 const p={...c,assignments:[a]};
 assert.equal(schedule(p,week,workouts)[1],a.payload);
 assert.equal(schedule(p,{...week,unavailable:true},workouts).filter(Boolean).length,0);
 assert.equal(schedule(p,{...week,byDay:days.map(d=>d===today?[{kind:"pt"}]:[])},workouts)[1],undefined);
 a.payload.mode="free";assert.equal(schedule(p,week,workouts)[1],undefined);
 a.payload.mode="auto";assert.equal(schedule(p,week,workouts)[1].workout.id,"common:core");
});
test("Limite semanal, dias passados e duração",()=>{
 const plan=schedule(c,week,workouts);
 assert.equal(plan[0],undefined);assert.equal(plan.filter(Boolean).length,2);
 assert.ok(plan.filter(Boolean).every(w=>w.workout.minutes<=20));
 assert.equal(schedule({...c,logs:[{slot:today}]},week,workouts).filter(Boolean).length,1);
 assert.equal(schedule({...c,prefs:undefined},week,workouts).filter(Boolean).length,0);
});
test("Privacidade de histórico e comentários",()=>{
 const l=[{slot:today,payload:{share:true,shareNote:true,full:true,note:"privado",title:"A",effort:"Leve"}}];
 assert.equal(shared(initial,l),null);assert.deepEqual(shared({...initial,history:true},[{slot:today,payload:{share:false}}]),[]);
 assert.deepEqual(shared({...initial,history:true},l),[{day:today,full:true,title:"A"}]);
 assert.equal(shared({...initial,history:true,feedback:true},l)[0].note,"privado");
});
test("Ações do cliente ignoram IDs externos e recusam acesso inativo ou data diferente",async()=>{
 const writes=[];let status="pending";
 const {saveCoach}=load("app/app/o-meu-dia/coach-actions.ts",{
 "@/lib/nutrition/access":{getNutritionAccess:async()=>({status})},
 "@/lib/nutrition/saved-plan":{planOwner:async()=>"self"},
 "@/lib/my-day-model":{lisbonToday:()=>today},
 "@/lib/nutrition/coach-store":{catalog:async()=>({workouts}),coaching:async()=>c,store:async(...a)=>{writes.push(a);return "ok"}}
 });
 const input={id:workouts[0].id,client:"other",day:today,note:"",full:false,effort:""};
 assert.equal(await saveCoach(input),null);status="active";
 assert.equal(await saveCoach({...input,day:days[0]}),null);
 assert.equal(await saveCoach({...input,id:"missing"}),null);
 assert.equal(await saveCoach(input),"ok");assert.equal(writes.length,1);assert.equal(writes[0][0],"self");assert.equal(writes[0][3].full,false);
});
test("PostgreSQL privado, isolamento e rejeição de duplicados",async()=>{
 const {PGlite}=require(process.env.PGLITE_PATH||"/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite");
 const sql=new PGlite();
 try{
 await sql.exec("create role anon;create role authenticated;create role service_role bypassrls;create table profiles(id uuid primary key);insert into profiles values(gen_random_uuid()),(gen_random_uuid());");
 await sql.exec(fs.readFileSync("supabase/migrations/20261222120000_leap_coaching.sql","utf8"));
 for(const role of ["anon","authenticated"]){
 await sql.exec("set role "+role);await assert.rejects(sql.exec("select * from leap_coaching"),/permission denied/);await sql.exec("reset role");
 }
 await sql.exec("insert into leap_coaching(client_id,kind,slot,payload) select id,'session','2026-12-22','{}' from profiles;set role service_role");
 const q="insert into leap_coaching(kind,slot,payload) values('highlight','2026-12-21','{}')";
 await sql.exec(q);await assert.rejects(sql.exec(q),/duplicate/);
 await assert.rejects(sql.exec("insert into leap_coaching select gen_random_uuid(),client_id,kind,slot,payload,gen_random_uuid() from leap_coaching where kind='session'"),/duplicate/);
 assert.equal((await sql.query("select * from leap_coaching")).rows.length,3);
 }finally{await sql.close()}
});
test("Editor · acesso do titular, catálogo existente, treino e colisões com PT",async()=>{
 const recipes=load("lib/nutrition/recipes.ts",{"server-only":{}}).bookRecipes;
 const planner=load("lib/nutrition/planner.ts"),writes=[];
 let can=false,clash=true;
 const query=new Proxy({data:[{expires_at:"2027-01-01"}],error:null},{get:(t,k)=>k==="then"||k in t?t[k]:()=>query});
 const {publishItem}=load("app/admin/leap-mais/actions.ts",{
 "@/lib/authz":{requireOwner:async()=>{if(!can)throw Error("denied")}},
 "next/cache":{revalidatePath:()=>{}},
 "@/lib/nutrition/coach-store":{requireCoach:async()=>{if(!can)throw Error("denied")},catalog:async()=>({workouts,recipes}),store:async(...a)=>writes.push(a),db:()=>query,pt:async()=>clash?[today]:[]},
 "@/lib/my-day-model":{...load("lib/my-day-model.ts"),lisbonToday:d=>d?d.toISOString().slice(0,10):today},
 "@/lib/nutrition/planner":planner,"@/lib/nutrition/leap-workouts.json":{default:workouts}
 });
 await assert.rejects(publishItem({}),/denied/);can=true;
 for(const r of recipes)assert.equal(await publishItem({kind:"recipe",key:r.id,value:r}),"",r.id);
 assert.notEqual(await publishItem({kind:"recipe",key:"",value:{...recipes[0],video:"javascript:bad"}}),"");
 assert.equal(await publishItem({kind:"workout",key:"",value:{...workouts[0],goal:"Força",equipment:"Material doméstico"}}),"");
 const a={kind:"assignment",key:"",value:{client:"10000000-0000-4000-8000-000000000001",day:today,id:workouts[0].id,note:"",mode:"manual"}};
 assert.match(await publishItem(a),/sessão/);clash=false;
 assert.equal(await publishItem(a),"");assert.equal(writes.length,recipes.length+2);
});
