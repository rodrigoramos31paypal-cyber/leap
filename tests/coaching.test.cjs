const test=require("node:test"),assert=require("node:assert/strict"),ts=require("typescript"),fs=require("fs");
const workouts=require("../lib/nutrition/leap-workouts.json");
function load(path,mocks={}){
 const code=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={};new Function("exports","require",code)(mod,k=>mocks[k]??(k==="./foco/recipes.json"?{default:require("../lib/nutrition/foco/recipes.json")}:null)??(k==="./foco/catalog.json"?{default:require("../lib/nutrition/foco/catalog.json")}:null)??(k==="@/lib/nutrition/foco/movements.json"?{default:require("../lib/nutrition/foco/movements.json")}:null)??(k==="@/lib/nutrition/program"?load("lib/nutrition/program.ts"):null)??(k.startsWith("./foco/")?require("../lib/nutrition/"+k):require(k)));return mod;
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
test("Experiência, rotação e prioridade do objetivo",()=>{
 const custom=[{id:"inicio:A",minutes:15,place:"home",equipment:"Sem material"},{id:"x",minutes:20,place:"home",equipment:"Sem material"}];
 const plan=experience=>schedule({...c,prefs:{payload:{...initial,experience}}},week,custom).filter(Boolean).map(a=>a.workout.id);
 assert.deepEqual(plan("Iniciante"),["inicio:A","x"]);
 assert.deepEqual(plan("Avançado"),["x","inicio:A"]);
 assert.deepEqual(schedule(c,week,workouts).filter(Boolean).map(a=>a.workout.id),["common:core","common:core"]);
});
test("Parcial · mantém a privacidade e só conclui a versão indicada",async()=>{
 const revision="10000000-0000-4000-8000-000000000001";
 const payload={id:"x",full:false,share:false,shareNote:false,note:"privado"};
 const writes=[];
 const {saveCoach}=load("app/app/o-meu-dia/coach-actions.ts",{
 "@/lib/nutrition/access":{getNutritionAccess:async()=>({status:"active"})},
 "@/lib/nutrition/saved-plan":{planOwner:async()=>"self"},
 "@/lib/my-day-model":{lisbonToday:()=>today},
 "@/lib/nutrition/coach-store":{coaching:async()=>({logs:[{slot:today,revision,payload}]}),store:async(...a)=>{writes.push(a);return "ok"}}
 });
 const request={id:"x",day:today,resume:revision};
 assert.equal(await saveCoach({...request,id:"y"}),null);
 assert.equal(await saveCoach({...request,resume:revision.slice(0,-1)+"2"}),null);
 assert.equal(await saveCoach(request),"ok");
 assert.deepEqual(writes,[["self","session",today,{...payload,full:true},revision]]);
});

test("Foco · quatro percursos, três fases, equipamento e histórico",()=>{
 const {phase,personalize}=load("lib/nutrition/program.ts");
 const engine=require("../lib/nutrition/foco/engine.cjs"),{program,alternatives}=require("../lib/nutrition/foco/catalog.json");
 for(const track of ["geral","gluteos","inicio","casa"])for(const level of ["base","intermedio","avancado"])for(const n of [1,2,3]){
 const place=track==="casa"?"casa":"ginasio",gear=engine.equipmentOptions[place].map(x=>x[0]);
 const p={track,level,gear,goal:"ganhar",focus:"corpo",start:""};
 p.start=["2026-12-22","2026-12-15","2026-12-08"][n-1];
 const prefs={...initial,place:place==="casa"?"home":"gym",program:p,minutes:25};
 const coach={...c,prefs:{payload:prefs}};
 const pool=personalize(workouts,coach,today).filter(w=>w.program);
 assert.equal(phase(p.start,today),n);
 assert.equal(pool.length,track==="inicio"?1:3);
 for(const w of pool){
 const expected=engine.exercises(program,{place,derived:{level},trainingExperience:"",goal:p.goal,trainingFocus:p.focus,trainingEquipment:{[place]:gear}},track,w.id.split(":")[1],n*7,{},alternatives);
 assert.deepEqual(w.exercises.map(x=>x.name),expected.map(x=>x.name));
 }
 const result=schedule(coach,week,pool).filter(Boolean);
 assert.equal(new Set(result.map(x=>x.workout.id)).size,result.length);
 const w=pool[0],dose=w.exercises[0].dose;
 if(!dose.target)continue;
 const target=dose.target,sets=Array.from({length:target.sets},()=>({reps:target.maxReps,rir:target.minRir}));
 const payload={id:w.id,full:true,share:true,shareSets:true,performance:[{key:dose.key,target,sets}]};
 coach.previous=[{slot:"2026-12-20",payload}];
 const hint=()=>personalize(workouts,coach,today).find(x=>x.id===w.id).exercises[0].dose.hint;
 assert.ok(hint());sets.pop();assert.equal(hint(),"");
 assert.equal(shared({...prefs,history:true},coach.previous)[0].performance,undefined);
 assert.ok(shared({...prefs,history:true,performance:true},coach.previous)[0].performance);
 payload.shareSets=false;assert.equal(shared({...prefs,history:true,performance:true},coach.previous)[0].performance,undefined);
 }
});

test("Séries · escrita, acesso e limites",async()=>{
 const writes=[],program={track:"geral",level:"intermedio",goal:"manter",focus:"corpo",start:today,paused:false,older:false,gear:require("../lib/nutrition/foco/engine.cjs").equipmentOptions.ginasio.map(x=>x[0])};
 const prefs={...initial,place:"gym",program,performance:true,history:true};
 let status="active";
 const {saveCoach}=load("app/app/o-meu-dia/coach-actions.ts",{
 "@/lib/nutrition/access":{getNutritionAccess:async()=>({status})},
 "@/lib/nutrition/saved-plan":{planOwner:async()=>"self"},
 "@/lib/my-day-model":{lisbonToday:()=>today},
 "@/lib/nutrition/coach-store":{catalog:async()=>({workouts}),coaching:async()=>({...c,prefs:{payload:prefs}}),store:async(...a)=>{writes.push(a);return "ok"}}
 });
 assert.equal(await saveCoach({prefs}),"ok");
 const input={day:today,id:"geral:A",full:true,effort:"Leve",note:"",entries:[[{kg:12,reps:9,rir:2}]]};
 assert.equal(await saveCoach(input),"ok");
 assert.equal(writes[1][3].performance[0].sets[0].kg,12);
 assert.equal(writes[1][3].shareSets,true);
 assert.equal(await saveCoach({...input,entries:[[{kg:-1}]]}),null);
 status="pending";assert.equal(await saveCoach(input),null);assert.equal(writes.length,2);
});

test("LEAP+ · duração estruturada e recuperação opcional sem aumentar as séries",()=>{
 const {personalize}=load("lib/nutrition/program.ts");
 const gear=require("../lib/nutrition/foco/engine.cjs").equipmentOptions.ginasio.map(x=>x[0]);
 const program={track:"geral",level:"intermedio",goal:"manter",focus:"corpo",start:today,paused:false,older:false,gear};
 for(const minutes of [20,30,45,60]){
 const prefs={...initial,timedPlan:true,minutes,place:"gym",program};
 const pool=personalize(workouts,{...c,prefs:{payload:prefs}},today).filter(w=>w.program);
 assert.equal(pool.length,3);
 for(const w of pool){
 assert.ok(w.minutes<=minutes&&w.minutes>0);
 assert.ok(w.exercises[0].dose);
 assert.ok(w.exercises.filter(x=>x.dose).length>=3);assert.ok(w.exercises.filter(x=>!x.dose).length<=3);assert.ok(!w.exercises.some(x=>x.name==="Caminhada confortável"));
 }
 }
});
test("288 cenários · séries distribuídas, equipamento, tempo e sugestões em dias livres",()=>{
 const {personalize}=load("lib/nutrition/program.ts"),engine=require("../lib/nutrition/foco/engine.cjs");
 let cases=0;
 for(const track of ["geral","casa","gluteos","inicio"])for(const all of [true,false])for(const level of ["base","intermedio","avancado"])for(const minutes of [20,30,45,60])for(const start of ["2026-12-22","2026-12-15","2026-12-08"]){
 const home=track==="casa",gear=all?engine.equipmentOptions[home?"casa":"ginasio"].map(x=>x[0]):[],program={track,level,gear,start,goal:"ganhar",focus:"corpo"},prefs={...initial,program,timedPlan:true,minutes,place:home?"home":"gym"};
 const coach={...c,prefs:{payload:prefs}};
 const pool=personalize(workouts,coach,today).filter(w=>w.program);
 assert.ok(pool.length);cases++;
 for(const w of pool){
 assert.ok(w.minutes<=minutes);
 assert.ok(w.exercises.filter(x=>x.dose).length>=3,w.id);
 assert.ok(w.exercises.filter(x=>!x.dose).length<=3);
 assert.ok(!w.exercises.some(x=>x.name==="Caminhada confortável"));
 }
 const result=schedule(coach,{...week,byDay:days.map(d=>d===today?[{kind:"pt"}]:[])},pool);
 assert.equal(result[1],undefined);
 }
 assert.equal(cases,288);
});
test("Mixed training respects separate equipment, PT dates and suspended plans",async()=>{
 const {personalize}=load("lib/nutrition/program.ts");
 const program={track:"geral",level:"avancado",goal:"manter",focus:"corpo",start:today,paused:false,older:false,homeGear:["dumbbells"],gear:require("../lib/nutrition/foco/engine.cjs").equipmentOptions.ginasio.map(x=>x[0])};
 const prefs={...initial,place:"both",program,timedPlan:true,minutes:30};
 const state={...c,prefs:{payload:prefs}};
 const actual={...week,byDay:days.map((_,i)=>i===1?[{kind:"pt"}]:[])};
 let stored;
 const {saveCoach}=load("app/app/o-meu-dia/coach-actions.ts",{
 "@/lib/nutrition/access":{getNutritionAccess:async()=>({status:"active"})},
 "@/lib/nutrition/saved-plan":{planOwner:async()=>"self"},
 "@/lib/my-day-model":{lisbonToday:()=>today},
 "@/lib/nutrition/coach-store":{coaching:async()=>c,store:async(...a)=>{stored=a[3];return "ok"}}
 });
 assert.equal(await saveCoach({prefs}),"ok");
 assert.deepEqual(stored.program,program);
 for(const track of ["geral","inicio","gluteos"]){
 program.track=track;
 const pool=personalize(workouts,state,today);
 assert.equal(new Set(pool.map(w=>w.id)).size,pool.length);
 const s=schedule(state,actual,pool);
 assert.deepEqual(s.flatMap((a,i)=>a?[[i,a.workout.place]]:[]),[[2,"home"],[4,"gym"]]);
 }
 program.track=null;
 assert.deepEqual(personalize(workouts,state,today),[]);
});
