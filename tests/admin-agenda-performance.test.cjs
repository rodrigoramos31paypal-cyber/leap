const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const ts=require('typescript');
test('admin agenda starts configuration and private commitments together without changing permissions',async()=>{
 for(const role of ['owner','trainer','viewer']){
  const started=[];const pending=[];
  const wait=name=>{started.push(name);return new Promise(resolve=>pending.push(()=>resolve({data:name==='packs'?[]:null})))};
  const db={from(table){const q={select(){return q},eq(){return q},order(){return wait(table)},maybeSingle(){return wait(table)}};return q}};
  const noop=()=>null;let resolvePrivate;
  const modules={
   '@/lib/private-organization':{privateOrganizationEnabled:()=>true},
   '@/lib/agenda-tasks':{loadAgendaTasks:async()=>{started.push('tasks');return{tasks:[],error:false}}},
   '@/lib/private-calendar':{loadPrivateCalendar:()=>{started.push('private');return new Promise(r=>resolvePrivate=()=>r({categories:[],details:[]}))}},
   '@/lib/supabase/server':{createClient:async()=>db,getCurrentProfile:async()=>({role})},
   '@/lib/trainer':{getCurrentTrainerId:async()=> 'trainer-test'},
   'next/navigation':{redirect:()=>{throw Error('unexpected redirect')}},
   'next/link':{default:noop},
  };
  const output=ts.transpileModule(fs.readFileSync('app/admin/agenda/page.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const module={exports:{}};new Function('module','exports','require',output)(module,module.exports,name=>modules[name]??(name==='react'||name==='react/jsx-runtime'?require(name):new Proxy({},{get:()=>noop})));
  const page=module.exports.default({searchParams:Promise.resolve({d:'2026-12-10',view:'week'})});
  await new Promise(setImmediate);
  assert.ok(started.includes('trainer_settings'));assert.ok(started.includes('packs'));
  assert.equal(started.includes('private'),role==='owner','Only the owner can load private commitments');
  pending.forEach(resolve=>resolve());resolvePrivate?.();await page;assert.equal(started.includes('tasks'),role==='owner','Only the owner starts private task reads');
 }
});
