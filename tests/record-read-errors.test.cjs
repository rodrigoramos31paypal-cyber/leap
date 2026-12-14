const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
const Link={default:({children,prefetch,...props})=>React.createElement('a',props,children)};
const categories=load('lib/record-categories.ts'),board=load('lib/record-board.ts',{'./record-categories':categories});
test('record board distinguishes a failed read from a genuinely empty category',async()=>{
 for(const fail of [false,true]){
  const {RecordBoard}=load('components/record-board.tsx',{'next/link':Link,'@/lib/records':{visibleRecords:async()=>{if(fail)throw Error('load failed');return []}},'@/lib/record-definitions':{recordDefinitions:async()=>[]},'@/lib/record-board':board,'@/lib/record-categories':categories,'@/lib/streak':{displayName:name=>name}});
  const html=renderToStaticMarkup(await RecordBoard({}));if(fail){assert.match(html,/role="alert"/);assert.match(html,/Atualiza a página/);assert.doesNotMatch(html,/Ainda não há/)}else{assert.match(html,/Ainda não há recordes/);assert.doesNotMatch(html,/role="alert"/)}
 }
});
test('badge source returns an explicit unavailable state on failure, distinct from no holders',async()=>{
 const logged=[];
 for(const fail of [false,true]){
  const {visibleRecordHolderIds}=load('lib/record-holders-data.ts',{'server-only':{},'./records':{visibleRecords:async()=>{if(fail)throw Error('load failed');return []}},'./record-definitions':{recordDefinitions:async()=>[]},'./record-holders':{recordHolderIds:()=>new Set()},'./errors':{logError:(...args)=>logged.push(args)}});
  const result=await visibleRecordHolderIds();if(fail)assert.equal(result,null);else assert.equal(result.size,0);
 }
 assert.equal(logged.length,1);
});
test('client and admin rankings keep the ranking visible and explain unavailable record badges',async()=>{
 const row={client_id:'self',full_name:'Cliente Teste',pack_pct:100,pt_done_month:3,extra_month:0,activities_total:3,current_streak:2,rank:1};
 const db={rpc:async name=>({data:name==='get_leaderboard_month'?[row]:[]}),from(){const query={select(){return query},in(){return query},eq(){return query},then(resolve,reject){return Promise.resolve({count:0}).then(resolve,reject)}};return query}};
 const common={'next/link':Link,'next/navigation':{redirect:()=>{throw Error('redirect')}},'@/lib/record-holders-data':{visibleRecordHolderIds:async()=>null},'@/components/record-holder-badge':{RecordHolderBadge:()=>null},'@/components/ranking-records-nav':{RankingRecordsNav:()=>null},'@/lib/supabase/server':{getSessionUser:async()=>({id:'self'}),createClient:async()=>db},'@/lib/trainer':{getTrainerForClient:async()=> 'trainer',getActiveTrainersPublic:async()=>[{id:'trainer'}],getAccessibleTrainerIds:async()=>['trainer']},'@/lib/streak':{displayName:name=>name},'@/components/medal-badges':{MedalBadges:()=>null},'./month-select':{MonthSelect:()=>null},'@/app/app/leaderboard/month-select':{MonthSelect:()=>null},'@/lib/ranking-periods':{currentPeriodLisbon:()=> '2026-12',periodLabel:period=>period,periodsDownTo:()=>['2026-12']},'@/lib/record-admin':{pendingRecordCount:async()=>0},'@/components/record-queue':{RecordQueue:()=>null},'./activities-admin':{ActivitiesAdmin:()=>null}};
 for(const file of ['app/app/leaderboard/page.tsx','app/admin/leaderboard/page.tsx']){
  const {default:Page}=load(file,common);const html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));assert.match(html,/Cliente Teste/);assert.match(html,/role="status"/);assert.match(html,/distintivos de recordista/);assert.match(html,/Atualiza a página/);
 }
});
