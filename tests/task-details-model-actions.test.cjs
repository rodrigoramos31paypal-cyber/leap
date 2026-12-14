const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const ts=require('typescript');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
const calendar=load('lib/my-day-model.ts');const model=load('lib/task-details-model.ts',{'./my-day-model':calendar});
const id='00000000-0000-4000-8000-000000000010',version='2026-12-14T16:00:00.123456+00:00';
test('empty metadata stays empty; task start without a duration is a point and titles are never rewritten',()=>{
 const task={title:'18:00 📝 Título original',planned_on:'2026-07-14'};
 assert.equal(model.taskPlannedInterval(task),null);assert.equal(model.taskDetailsSummary(task).title,task.title);
 const point=model.taskPlannedInterval({...task,details:{planned_start:'18:00'}});assert.deepEqual(point,{starts_at:'2026-07-14T17:00:00.000Z',ends_at:'2026-07-14T17:00:00.000Z',is_point:true});
 const interval=model.taskPlannedInterval({...task,details:{planned_start:'18:00',duration_min:45}});assert.equal(interval.ends_at,'2026-07-14T17:45:00.000Z');assert.equal(interval.is_point,false);
});
test('validation rejects executable resource URLs, duplicate checklist IDs and malformed values before display normalization',()=>{
 for(const details of [{planned_start:'24:00'},{duration_min:-1},{duration_min:2.5},{resources:[{id:'one',label:'Link',kind:'link',url:'javascript:alert(1)'}]},{checklist:[{id:'one',text:'A',checked:false},{id:'one',text:'B',checked:true}]},{instructions:'a'.repeat(12001)},{extra:'unknown'}])assert(model.validateTaskDetails(details));
 const good={emoji:'👩🏽‍💻',planned_start:'18:00',duration_min:null,checklist:[{id:'one',text:'Primeiro passo',checked:false}],resources:[{id:'doc',label:'Documento',kind:'material',url:'https://example.test/documento'}]};assert.equal(model.validateTaskDetails(good),null);
 assert.equal(model.normalizeTaskDetails(good).checklist[0].checked,false);assert.equal(model.validTaskResourceUrl('data:text/html,test'),false);
});
test('task summary payload omits detailed instructions, materials and large provenance references',()=>{
 const full={planned_start:'18:00',duration_min:45,emoji:'📝',category:'Conteúdos',instructions:'a'.repeat(12000),assistant_notes:'b'.repeat(12000),checklist:[{id:'one',text:'Task',checked:true}],resources:[{id:'one',label:'Private',kind:'reference',description:'c'.repeat(2000)}],provenance:{kind:'assistant',source:'Conversa',reference:'d'.repeat(2000)}};
 const summary=model.taskSummaryDetails(full);assert.equal(summary.planned_start,'18:00');assert.equal(summary.provenance.kind,'assistant');assert(!('reference'in summary.provenance));
 assert(!('instructions'in summary));assert(!('resources'in summary));assert(!('checklist'in summary));assert(JSON.stringify(summary).length<300);assert(JSON.stringify(full).length>26000);
});

function actionFixture({allowed=true,enabled=true,found=true,rpcError=null}={}){
 const reads=[],writes=[],paths=[];let task={id,title:'Título atual',planned_on:'2026-12-14',is_priority:true,completed_at:null,cancelled_at:null,series_id:null,occurrence_on:null,updated_at:version,details:model.normalizeTaskDetails({})};
 const action=load('app/admin/o-meu-dia/tarefas/[id]/actions.ts',{
  '@/lib/authz':{requireOwner:async()=>{if(!allowed)throw Error('owner only');return{id:'owner'}}},
  '@/lib/private-organization':{privateOrganizationEnabled:()=>enabled},
  '@/lib/task-details':{loadTaskDetails:async requested=>{reads.push(requested);return found?{task}:null}},
  '@/lib/task-details-model':model,
  '@/lib/supabase/server':{createClient:async()=>({rpc:async(name,args)=>{writes.push({name,args});if(rpcError)return{error:rpcError};if(args.p_payload.version!==task.updated_at)return{error:{code:'40001'}};task={...task,details:args.p_payload.details,updated_at:'2026-12-14T16:01:00+00:00'};return{data:id}}})},
  'next/cache':{revalidatePath:(...p)=>paths.push(p)},
 });return{...action,reads,writes,paths,task:()=>task};
}
test('detail save is owner-only and feature-gated before reading or writing any task',async()=>{
 const denied=actionFixture({allowed:false});await assert.rejects(denied.saveTaskDetails({id,version,details:{}}),/owner only/);assert.equal(denied.reads.length,0);assert.equal(denied.writes.length,0);
 const disabled=actionFixture({enabled:false});assert((await disabled.saveTaskDetails({id,version,details:{}})).error);assert.equal(disabled.reads.length,0);
 const invalid=actionFixture();assert((await invalid.saveTaskDetails({id,version,details:{duration_min:0}})).error);assert.equal(invalid.reads.length,0);
});
test('metadata save reuses current task fields and the caller version while leaving completion and links untouched',async()=>{
 const f=actionFixture();const result=await f.saveTaskDetails({id,version,details:{checklist:[{id:'one',text:'Executar',checked:true}]},title:'Não usar',completed_at:'forged'});
 assert.equal(result.task.updated_at,'2026-12-14T16:01:00+00:00');assert.equal(result.task.completed_at,null);
 assert.equal(f.writes[0].name,'my_day_project_mutate');const p=f.writes[0].args.p_payload;
 assert.equal(p.title,'Título atual');assert.equal(p.planned_on,'2026-12-14');assert.equal(p.is_priority,true);assert.equal(p.version,version);
 assert(!('completed_at'in p));assert(!('goal_id'in p));assert(!('project_id'in p));assert.equal(p.details.checklist[0].checked,true);
 assert(f.paths.some(p=>p[0]==='/admin/agenda'));assert(f.paths.some(p=>p[0]==='/admin/o-meu-dia'));
});
test('stale versions and unavailable foreign tasks return safe errors without replacing their contents',async()=>{
 const stale=actionFixture();const result=await stale.saveTaskDetails({id,version:'2026-12-14T15:00:00Z',details:{instructions:'stale'}});assert.match(result.error,/foi alterada/);assert.equal(stale.task().details.instructions,'');assert.equal(stale.paths.length,0);
 const missing=actionFixture({found:false});assert((await missing.saveTaskDetails({id,version,details:{}})).error);assert.equal(missing.writes.length,0);
});
test('detail loader uses authenticated owner RPC only and preserves empty optional contexts',async()=>{
 const calls=[];const {loadTaskDetails}=load('lib/task-details.ts',{'server-only':{},'@/lib/authz':{requireOwner:async()=>calls.push('owner')},'@/lib/private-organization':{privateOrganizationEnabled:()=>true},'@/lib/task-details-model':model,'@/lib/supabase/server':{createClient:async()=>({rpc:async(name,args)=>{calls.push({name,args});return{data:{task:{id,title:'Private',details:{}}}}}})}});
 assert.equal(await loadTaskDetails('invalid'),null);assert.equal(calls.length,1);
 const result=await loadTaskDetails(id);assert.equal(result.details.instructions,'');assert.deepEqual(result.categories,[]);assert.deepEqual(result.projects,[]);
 assert.deepEqual(calls.find(c=>typeof c==='object'),{name:'my_day_task_read',args:{p_id:id}});
});
