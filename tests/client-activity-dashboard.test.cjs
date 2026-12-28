const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const {renderToStaticMarkup}=require("react-dom/server");

function load(file, name, mocks) {
  const src=fs.readFileSync(file,"utf8")+(name?"\nexport {"+name+"};":"");
  const js=ts.transpileModule(src,{compilerOptions:{module:1,target:9,jsx:4,esModuleInterop:true}}).outputText;
  const exports={};
  new Function("exports","require",js)(exports,key=>key in mocks ? mocks[key] :
    key.startsWith("@/") || key.startsWith("./") ? {} : require(key));
  return exports;
}

test("client progress keeps both rings without querying weekly sessions or extra activities",async()=>{
  const counts=[];
  const db={
    from(name){
      assert.equal(name,"bookings");
      return {select(col){assert.equal(col,"id");return this},or(){return this},lt(){return this},
        eq(key,status){counts.push(status);return {count:status==="confirmed"?3:1}}};
    },
    rpc:()=>({data:[]})
  };
  const mocks={"next/link":"a","@/lib/supabase/server":{createClient:()=>db},
    "@/lib/trainer":{getTrainerForClient:()=>"trainer"},
    "@/lib/ranking-periods":{currentPeriodLisbon:()=>"2026-12"},
    "@/lib/streak":{levelForStreak:()=>0,LEVEL_LABEL:["Bronze"]}};
  mocks["@/components/leap-charts"]=load("components/leap-charts.tsx","",mocks);
  const {BelowFold}=load("app/app/dashboard/page.tsx","BelowFold",mocks);
  const html=renderToStaticMarkup(await BelowFold({userId:"me",nowIso:"2026-12-27T14:00:00Z",packTotal:5,packRemaining:5}));
  assert.deepEqual(counts,["confirmed","no_show"]);
  assert.match(html,/5\/5/);
  assert.match(html,/75%/);
  assert.match(html,/Ranking/);
  assert.doesNotMatch(html,/Esta semana|client-week|Sem atividade|Semana anterior/);
});

test("calendar loads only the signed-in client's validated activities this month, once per type",async()=>{
  const {fetchMyActivityDays}=load("app/app/agenda/page.tsx","fetchMyActivityDays",{
    "@/lib/my-day-model":{lisbonToday:()=>"2026-12-27"}});
  const filters=[];
  const query={
    from(t){assert.equal(t,"activities");return this},
    select(cols){assert.equal(cols,"activity_date,type");return this},
    eq(k,v){filters.push([k,v]);return this},
    gte(k,v){assert.deepEqual([k,v],["activity_date","2026-12-01"]);return this},
    lte(k,v){assert.deepEqual([k,v],["activity_date","2026-12-27"]);return this},
    returns(){return {data:["cardio","cardio","autonomous","unrelated"].map(type=>({type,activity_date:"2026-12-25"}))}}
  };
  assert.deepEqual(await fetchMyActivityDays(query,"me"),{"2026-12-25":["cardio","autonomous"]});
  assert.deepEqual(filters,[["client_id","me"],["status","validated"]]);
  query.returns=()=>Promise.reject(new Error("offline"));
  assert.deepEqual(await fetchMyActivityDays(query,"me"),{});
});
