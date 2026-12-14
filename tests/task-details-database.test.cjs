const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const {setup,owner,other,client}=require('./helpers/private-workspace-fixture.cjs');
const sql=fs.readFileSync('supabase/migrations/20261214161538_private_task_details.sql','utf8');
async function fixture(){const f=await setup();await f.db.exec('reset role');await f.db.exec(sql);await f.actor(owner);return f;}
async function read(db,id){return(await db.query('select my_day_task_read($1) data',[id])).rows[0].data;}
function details(extra={}){return{planned_start:'18:00',duration_min:45,emoji:'📝',category:'Conteúdos',objective:'Preparar a publicação',instructions:'Abrir o editor e rever o texto.',location:'Canva',assistant_notes:'Referência privada',checklist:[{id:'review',text:'Rever texto',checked:false}],resources:[{id:'brief',label:'Brief',url:'https://example.test/brief',kind:'reference',description:'Material de apoio'}],provenance:{kind:'assistant',source:'Conversa autorizada'},...extra};}
function update(task,d){return{id:task.id,version:task.updated_at,title:task.title,planned_on:task.planned_on,is_priority:task.is_priority,details:d};}

test('task details are additive; existing IDs, titles, series and completed history remain intact on installation',async()=>{
 const f=await setup();const {db,call,today,actor}=f;try{
  const id=await call('my_day_project_mutate','create',{title:'18:00 📝 Manter título exato',planned_on:today,is_priority:true,frequency:'daily'});
  const before=(await db.query('select my_day_read($1,$2) data',[today,today])).rows[0].data.tasks[0];
  await call('my_day_mutate','toggle',{id,version:before.updated_at,done:true});
  const completed=(await db.query('select my_day_read($1,$2) data',[today,today])).rows[0].data.tasks[0];
  await db.exec('reset role');await db.exec(sql);await actor(owner);
  const after=(await read(db,id)).task;
  assert.deepEqual(after,{...completed,details:{}});assert.equal(after.series_id,completed.series_id);
 }finally{await db.close();}
});

test('create/update metadata uses existing task mutations atomically and checklist completion stays independent',async()=>{
 const {db,call,today}=await fixture();try{
  const category=await call('private_calendar_mutate','category',{name:'Categoria existente',color:'#abcdef'});
  const project=await call('workspace_mutate','save',{kind:'project',title:'Projeto existente'});
  const id=await call('my_day_project_mutate','create',{title:'Tarefa privada',planned_on:today,is_priority:true,project_id:project,details:details({category_id:category})});
  const original=await read(db,id);assert.equal(original.project_id,project);assert(original.categories.some(c=>c.id===category));assert.deepEqual(original.task.details,details({category_id:category}));
  await call('my_day_project_mutate','update',update(original.task,details({category_id:category,checklist:[{id:'review',text:'Rever texto',checked:true}]})));
  let task=(await read(db,id)).task;assert.equal(task.completed_at,null);assert.equal(task.details.checklist[0].checked,true);
  assert.equal((await read(db,id)).project_id,project);assert.notEqual(task.updated_at,original.task.updated_at);
  await assert.rejects(call('my_day_project_mutate','update',update(original.task,details())),e=>e.code==='40001');
  await call('my_day_mutate','toggle',{id,version:task.updated_at,done:true});task=(await read(db,id)).task;assert(task.completed_at);assert.equal(task.details.checklist[0].checked,true);
  await call('my_day_mutate','update',{id,version:task.updated_at,title:'Reagendada',planned_on:today,is_priority:true});
  assert.deepEqual((await read(db,id)).task.details,task.details,'old task editors do not erase metadata when the field is omitted');
 }finally{await db.close();}
});

test('metadata stays on one recurring occurrence without duplicating tasks or applying times to its series',async()=>{
 const {db,call,today}=await fixture();try{
  const id=await call('my_day_mutate','create',{title:'Tarefa diária',planned_on:today,frequency:'daily',details:details()});
  const end=new Date(today+'T12:00Z');end.setUTCDate(end.getUTCDate()+2);
  const data=(await db.query('select my_day_read($1,$2) data',[today,end.toISOString().slice(0,10)])).rows[0].data;
  assert.equal(data.tasks.length,3);assert.deepEqual(data.tasks.find(t=>t.id===id).details,details());
  assert(data.tasks.filter(t=>t.id!==id).every(t=>JSON.stringify(t.details)==='{}'));
  const again=(await db.query('select my_day_read($1,$2) data',[today,end.toISOString().slice(0,10)])).rows[0].data;assert.equal(again.tasks.length,3);
 }finally{await db.close();}
});

test('basic timing patches merge atomically without deleting detailed materials, checklist or provenance',async()=>{
 const {db,call,today}=await fixture();try{
  const full=details({instructions:'Private material '.repeat(400),assistant_notes:'Preserve assistant notes'});
  const id=await call('my_day_project_mutate','create',{title:'Original',planned_on:today,details:full});let task=(await read(db,id)).task;
  const payload={id,version:task.updated_at,title:'Basic title edit',planned_on:today,is_priority:false,details_patch:{planned_start:'19:15',duration_min:null}};
  await call('my_day_project_mutate','update',payload);const changed=(await read(db,id)).task;
  assert.deepEqual(changed.details,{...full,planned_start:'19:15',duration_min:null});assert.equal(changed.title,'Basic title edit');
  await assert.rejects(call('my_day_project_mutate','update',payload),e=>e.code==='40001');
  task=changed;
  for(const patch of [{instructions:'Cannot replace via patch'},{resources:[]},{duration_min:0}])await assert.rejects(call('my_day_project_mutate','update',{...payload,version:task.updated_at,details_patch:patch}));
  await assert.rejects(call('my_day_project_mutate','update',{...payload,version:task.updated_at,details:{}}));
  assert.deepEqual((await read(db,id)).task,changed);
  const fresh=await call('my_day_mutate','create',{title:'New with time',planned_on:today,details_patch:{planned_start:'08:30',duration_min:20}});
  assert.deepEqual((await read(db,fresh)).task.details,{planned_start:'08:30',duration_min:20});
 }finally{await db.close();}
});

test('three-priority cap and transaction rollback survive metadata validation',async()=>{
 const {db,call,today}=await fixture();try{
  for(let n=0;n<3;n++)await call('my_day_mutate','create',{title:'Prioridade '+n,planned_on:today,is_priority:true,details:details()});
  await assert.rejects(call('my_day_project_mutate','create',{title:'Quarta não existe',planned_on:today,is_priority:true,details:details()}),/três prioridades/);
  const invalidCases=[{planned_start:'25:00'},{duration_min:0},{duration_min:1.5},{checklist:[{id:'x',text:'A',checked:false},{id:'x',text:'B',checked:true}]},{checklist:[{id:'x',text:'A',checked:'yes'}]},{resources:[{id:'x',label:'Link',kind:'link',url:'javascript:alert(1)'}]},{provenance:{kind:'unknown'}},{instructions:'a'.repeat(12001)},{unknown:'extra'}];
  for(const d of invalidCases)await assert.rejects(call('my_day_project_mutate','create',{title:'Inválida',planned_on:today,details:d}));
  const data=(await db.query('select my_day_read($1,$2) data',[today,today])).rows[0].data;assert.equal(data.tasks.length,3);
 }finally{await db.close();}
});

test('project and goal link changes invalidate stale editors while preserving the new context and task materials',async()=>{
 const {db,call,today,actor}=await fixture();try{
  const projectA=await call('workspace_mutate','save',{kind:'project',title:'Projeto A'}),projectB=await call('workspace_mutate','save',{kind:'project',title:'Projeto B'});
  const makeGoal=(title,parent)=>call('workspace_mutate','save',{kind:'goal',title,parent_id:parent,data:{period:'month',target:2,current:0,unit:'tarefas',deadline:today}});
  const goalA=await makeGoal('Objetivo A',projectA),goalB=await makeGoal('Objetivo B',projectB);
  const id=await call('my_day_project_mutate','create',{title:'Original',planned_on:today,project_id:projectA,goal_id:goalA,details:details()});
  const before=await read(db,id);
  await call('workspace_mutate','link_task',{task_id:id,project_id:projectB,goal_id:goalB});
  const linked=await read(db,id);assert.notEqual(linked.task.updated_at,before.task.updated_at);assert.equal(linked.project_id,projectB);assert.equal(linked.goal_id,goalB);
  await assert.rejects(call('my_day_project_mutate','update',{...update(before.task,details()),project_id:projectA,goal_id:goalA}),e=>e.code==='40001');
  assert.deepEqual(await read(db,id),linked);assert.deepEqual(linked.task.details,before.task.details);assert.equal(linked.task.completed_at,null);
  await db.exec('reset role');await db.query('update leap_private.task_projects set project_id=project_id where task_id=$1',[id]);await actor(owner);
  assert.equal((await read(db,id)).task.updated_at,linked.task.updated_at,'a no-op row update does not invalidate a form');
  await db.exec('reset role');await db.query('delete from leap_private.task_goals where task_id=$1',[id]);await actor(owner);
  const unlinked=await read(db,id);assert.notEqual(unlinked.task.updated_at,linked.task.updated_at);assert.equal(unlinked.goal_id,null);assert.deepEqual(unlinked.task.details,linked.task.details);
 }finally{await db.close();}
});

test('owner isolation, private category references and API grants cannot be bypassed',async()=>{
 const {db,actor,call,today}=await fixture();try{
  const id=await call('my_day_mutate','create',{title:'Privado',planned_on:today,details:details()});const task=(await read(db,id)).task;
  await actor(other);assert.equal(await read(db,id),null);await assert.rejects(call('my_day_mutate','update',update(task,details())),/não encontrada/);
  const foreignCategory=await call('private_calendar_mutate','category',{name:'Outro owner',color:'#abcdef'});
  await actor(owner);await assert.rejects(call('my_day_mutate','update',update(task,details({category_id:foreignCategory}))),/Categoria inválida/);assert.deepEqual((await read(db,id)).task,task);
  await actor(client);await assert.rejects(read(db,id),/Acesso privado/);await assert.rejects(call('my_day_mutate','update',update(task,details())),/Acesso privado/);
  await db.exec('reset role');await db.query('update profiles set role=$1 where id=$2',['trainer',client]);await actor(client);await assert.rejects(read(db,id),/Acesso privado/);
  await db.exec('reset role');await db.query('update profiles set access_blocked=true where id=$1',[owner]);await actor(owner);await assert.rejects(read(db,id),/Acesso privado/);
  await db.exec('reset role;set role anon');await assert.rejects(read(db,id),/permission denied/);
  await db.exec('reset role');assert.equal((await db.query("select has_function_privilege('authenticated','leap_private.validate_task_details(jsonb,uuid)','execute') allowed")).rows[0].allowed,false);
  assert.equal((await db.query("select has_table_privilege('authenticated','leap_private.day_tasks','select') allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});
