// Isolated synthetic browser data. Never connects to LEAP or a remote database.
const fs=require('node:fs'),ts=require('typescript');
const {setup,owner}=require('./private-workspace-fixture.cjs');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
function shift(day,amount){const date=new Date(day+'T12:00Z');date.setUTCDate(date.getUTCDate()+amount);return date.toISOString().slice(0,10)}
async function setupTaskDetailsFixture(){
 const fixture=await setup();const {db,actor,call,today}=fixture;
 await db.exec('reset role');await db.exec(fs.readFileSync('supabase/migrations/20261214161538_private_task_details.sql','utf8'));await db.exec(fs.readFileSync('supabase/migrations/20261214183111_task_execution_planning_metadata.sql','utf8'));await actor(owner);
 let allowed=true,rpcCalls=0;
 const boundary={'server-only':{},'@/lib/private-organization':{privateOrganizationEnabled:()=>true},'@/lib/authz':{requireOwner:async()=>{if(!allowed)throw Error('Acesso privado.');return{id:owner,role:'owner'}}},'@/lib/supabase/server':{createClient:async()=>({rpc:async(name,args)=>{rpcCalls++;try{return{data:name==='my_day_task_read'?(await db.query('select public.my_day_task_read($1) as data',[args.p_id])).rows[0].data:await call(name,args.p_action,args.p_payload),error:null}}catch(error){return{data:null,error}}}})},'next/cache':{revalidatePath(){}},'@/lib/task-details-model':load('lib/task-details-model.ts',{'./my-day-model':load('lib/my-day-model.ts')})};
 const actions=load('app/admin/o-meu-dia/actions.ts',boundary),detailData=load('lib/task-details.ts',boundary),detailActions=load('app/admin/o-meu-dia/tarefas/[id]/actions.ts',{...boundary,'@/lib/task-details':detailData});
 let taskId,projectId;
 async function seed(baseUrl){
  projectId=await call('workspace_mutate','save',{kind:'project',title:'Conteúdos LEAP · FICTÍCIO'});
  const details={planned_start:'14:30',duration_min:40,emoji:'🎬',category:'Criação de conteúdos',category_id:null,objective:'Terminar um guião de apresentação com abertura, mensagem principal e convite final.',instructions:'1. Ler os três tópicos da referência.\n2. Escrever uma abertura curta.\n3. Ensaiar a leitura em voz alta e ajustar frases longas.',location:'Estúdio LEAP · cenário sintético de teste',assistant_notes:'Exemplo inteiramente fictício para testar a interface. Nenhum material foi produzido ou enviado a clientes.',checklist:[{id:'topics',text:'Confirmar os três tópicos do vídeo',checked:false},{id:'draft',text:'Escrever a primeira versão do guião',checked:false},{id:'read',text:'Ensaiar a leitura e rever o texto',checked:false}],resources:[{id:'script',kind:'reference',label:'Guião sintético de referência',url:baseUrl+'/material/guiao.txt',description:'Ficheiro de teste servido apenas neste browser local.'},{id:'photos',kind:'material',label:'Fotografias ainda por preparar',description:'Material ausente nesta fixture; não existe ficheiro nem ligação.'}],provenance:{kind:'assistant',source:'Fixture sintética local',reference:'Teste de interface, sem dados reais.'}};
  taskId=await call('my_day_project_mutate','create',{title:'Preparar guião do vídeo de apresentação',planned_on:today,is_priority:true,project_id:projectId,details});
  await call('my_day_project_mutate','create',{title:'Rever a agenda de amanhã',planned_on:today,is_priority:true,details:{emoji:'🗓️',category:'Organização',planned_start:'16:00',duration_min:15}});
  await call('my_day_project_mutate','create',{title:'Organizar referências de conteúdos',planned_on:today,is_priority:true,details:{emoji:'📚',category:'Criação de conteúdos',planned_start:'16:30',duration_min:20}});
  await call('my_day_project_mutate','create',{title:'Preparar a mala de treino',planned_on:today,is_priority:false,details:{emoji:'🎒',category:'Pessoal'}});
  // Simulate old/untrusted stored data to exercise the defensive display adapter.
  await db.exec('reset role');await db.query("update leap_private.day_tasks set details=jsonb_set(details,'{resources}',(details->'resources')||$1::jsonb) where id=$2",[JSON.stringify([{id:'unsafe',kind:'link',label:'Endereço inválido sintético',url:'javascript:alert(1)'}]),taskId]);await actor(owner);
  return {taskId,projectId};
 }
 async function readTask(id=taskId){return detailData.loadTaskDetails(id);}
 async function readDay(day=today){const dow=new Date(day+'T12:00Z').getUTCDay(),from=shift(day,-((dow+6)%7)),to=shift(from,6);const data=(await db.query('select public.workspace_read($1,$2)as data',[from,to])).rows[0].data;return{name:'João Pedro · teste local',day,tasks:data.tasks.tasks,pending:data.tasks.pending,pendingCount:data.tasks.pending_count,projects:data.items.filter(i=>i.kind==='project'),goals:data.items.filter(i=>i.kind==='goal'),links:data.links,goalLinks:data.goalLinks,events:[{id:'fixture-session',title:'Cliente fictício A',kind:'session',starts_at:day+'T09:00:00Z',ends_at:day+'T09:45:00Z',href:'/admin/agenda?d='+day}],initialNow:today+'T10:00:00Z'};}
 async function mutate(action,payload,canWrite=true){allowed=canWrite;const before=rpcCalls;try{return await actions.mutateMyDay(action,payload)}catch(error){return{error:error.message,guarded:rpcCalls===before}}finally{allowed=true}}
 async function saveDetails(input,canWrite=true){allowed=canWrite;const before=rpcCalls;try{return await detailActions.saveTaskDetails(input)}catch(error){return{error:error.message,guarded:rpcCalls===before}}finally{allowed=true}}
 return {...fixture,seed,readTask,readDay,mutate,saveDetails,shift,get taskId(){return taskId},get projectId(){return projectId}};
}
module.exports={setupTaskDetailsFixture,shift};
