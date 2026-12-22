const test=require("node:test"),assert=require("node:assert/strict"),ts=require("typescript"),fs=require("fs");
const {PGlite}=require(process.env.PGLITE_PATH||"/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite");
test("Resumo e partilhas sem acesso geral aos planos",async()=>{
 const pg=new PGlite(),id="10000000-0000-4000-8000-000000000001";
 try{
 await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table profiles(id uuid primary key);insert into profiles values('${id}');
 create table client_nutrition_plans(client_id uuid,plan jsonb);
 create table nutrition_orders(client_id uuid,status text,confirmed_at timestamptz,expires_at timestamptz,stripe_mode text);
 insert into client_nutrition_plans values('${id}','{"reference":{"kcal":2000},"prefs":{"count":3,"omit":["secret"]},"favorites":["secret"],"days":[]}');
 insert into nutrition_orders values('${id}','confirmed',now(),now()+interval '1 day',null);`);
 for(const m of ["20261222120000_leap_coaching","20261222100500_leap_shared_meals"])await pg.exec(fs.readFileSync("supabase/migrations/"+m+".sql","utf8"));
 await pg.exec("set role authenticated");await assert.rejects(pg.query("select leap_shared_meals(null)"),/permission denied/);
 await pg.exec("reset role;set role service_role");await assert.rejects(pg.query("select client_id from client_nutrition_plans"),/permission denied/);
 const read=async client=>(await pg.query("select leap_shared_meals($1) as value",[client])).rows[0].value;
 assert.deepEqual(await read(null),{count:1});assert.equal(await read(id),null);
 await pg.exec(`insert into leap_coaching(client_id,kind,slot,payload) values('${id}','prefs','settings','{"food":true}')`);
 const food=await read(id);assert.equal(food.reference,null);assert.equal(food.plan.prefs.count,3);assert.ok(!JSON.stringify(food).includes("secret"));
 await pg.exec(`update leap_coaching set payload='{"reference":true}'`);
 assert.deepEqual(await read(id),{reference:{kcal:2000},plan:null});
 await pg.exec("reset role;update nutrition_orders set status='cancelled'");assert.equal(await read(id),null);
 }finally{await pg.close()}
});
test("Mais → LEAP+ · conta administrativa e PT, contagem indisponível",async()=>{
 const react=require("react"),render=require("react-dom/server").renderToStaticMarkup;
 const code=ts.transpileModule(fs.readFileSync("app/admin/leap-mais/page.tsx","utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const allowed of [false,true]){
 const mod={},mocks={"next/link":{default:"a"},"@/lib/my-day-model":{lisbonToday:()=>"2026-12-22",weekDays:()=>[],shiftDay:()=>""},"@/lib/utils":{},"@/lib/nutrition/coach-store":{coachAccess:async()=>({allowed}),collect:async()=>[],db:()=>({rpc:async()=>({error:true})})}};
 new Function("exports","require",code)(mod,x=>x==="react/jsx-runtime"?require(x):mocks[x]||{});
 const page=await mod.default({searchParams:Promise.resolve({})});
 const overview=react.Children.toArray(page.props.children).at(-1);
 const result=render(await overview.type(overview.props));
 assert.match(result,/Acessos ativos/);assert.equal(result.includes("Contagem indisponível"),allowed);
 }
});
