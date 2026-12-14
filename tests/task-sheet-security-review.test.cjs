const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const load=(file,mocks={})=>{const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports};
test('sheet read exposes no owner guard failure or foreign task data',async()=>{
 for(const loader of [async()=>{throw Error('owner only internal guard')},async()=>null]){
  const {readAgendaTask}=load('app/admin/agenda/task-sheet-actions.ts',{'@/lib/task-details':{loadTaskDetails:loader}});
  const result=await readAgendaTask('00000000-0000-4000-8000-000000000033');assert.equal('data'in result,false);assert(result.error);assert(!result.error.includes('internal'));
 }
});
test('deferred agenda invalidation neither bypasses the owner guard nor suppresses MyDay invalidation',async()=>{
 const paths=[],calls=[],mocks={'@/lib/private-organization':{privateOrganizationEnabled:()=>true},'@/lib/authz':{requireOwner:async()=>{}},'@/lib/supabase/server':{createClient:async()=>({rpc:async(...args)=>{calls.push(args);return {error:null}}})},'next/cache':{revalidatePath:(...args)=>paths.push(args)}};
 const {mutateMyDay}=load('app/admin/o-meu-dia/actions.ts',mocks);const payload={id:'00000000-0000-4000-8000-000000000033',version:'2026-12-14T21:00:00Z',done:true};
 await mutateMyDay('toggle',payload,{deferAgendaRefresh:true});assert.equal(calls.length,1);assert.deepEqual(calls[0],['my_day_project_mutate',{p_action:'toggle',p_payload:payload}]);assert(paths.some(args=>args[0]==='/admin/o-meu-dia'));assert(!paths.some(args=>args[0]==='/admin/agenda'));
 const denied=load('app/admin/o-meu-dia/actions.ts',{...mocks,'@/lib/authz':{requireOwner:async()=>{throw Error('denied')}}});await assert.rejects(denied.mutateMyDay('toggle',payload,{deferAgendaRefresh:true}),/denied/);assert.equal(calls.length,1);
});
