const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {setupTaskDetailsFixture}=require('./helpers/task-details-browser-fixture.cjs');
const {setup,owner,other,client}=require('./helpers/private-workspace-fixture.cjs');
const migration='supabase/migrations/20261214212956_task_dependency_suggestions.sql';
async function update(f,id,change={}){const task=(await f.readTask(id)).task;return f.call('my_day_project_mutate','update',{id,version:task.updated_at,title:task.title,planned_on:task.planned_on,is_priority:task.is_priority,...change});}
test('dependency migration changes no existing row, function identity/ACL or calendar record',async()=>{
 const f=await setup();try{
  await f.db.exec('reset role');for(const file of ['20261214161538_private_task_details.sql','20261214183111_task_execution_planning_metadata.sql'])await f.db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));await f.actor(owner);
  await f.call('my_day_project_mutate','create',{title:'Original',planned_on:f.today,details:{instructions:'Preservar'}});
  const rows=async()=>{await f.db.exec('reset role');return(await f.db.query("select (select jsonb_agg(t) from leap_private.day_tasks t)tasks,(select jsonb_agg(b) from trainer_blocked_times b)blocks,(select jsonb_agg(b) from trainer_recurring_blocks b)series,(select jsonb_agg(jsonb_build_object('oid',oid,'owner',proowner,'acl',proacl,'definer',prosecdef) order by oid)from pg_proc where oid in ('leap_private.validate_task_details(jsonb,uuid)'::regprocedure,'leap_private.read_task_details(uuid)'::regprocedure,'public.my_day_task_read(uuid)'::regprocedure))functions")).rows[0]};
  const before=await rows();await f.db.exec(fs.readFileSync(migration,'utf8'));assert.deepEqual(await rows(),before);
  const grants=(await f.db.query("select has_function_privilege('anon','leap_private.check_task_dependency_links()','execute')anon,has_function_privilege('authenticated','leap_private.check_task_dependency_links()','execute')authenticated")).rows[0];assert.deepEqual(grants,{anon:false,authenticated:false});
 }finally{await f.db.close()}
});
test('relations reuse IDs and preserve downstream date/status when predecessor is moved or completed',async()=>{
 const f=await setupTaskDetailsFixture();try{
  const recording=await f.call('my_day_project_mutate','create',{title:'Gravar receita',planned_on:f.today,details:{instructions:'Manual original'}});
  const files=await f.call('my_day_project_mutate','create',{title:'Organizar ficheiros',planned_on:f.today,details:{depends_on:[recording],checklist:[{id:'one',text:'Passo',checked:false}]}});
  const before=(await f.readTask(files)).task;
  await update(f,recording,{planned_on:f.shift(f.today,2)});
  assert.deepEqual((await f.readTask(files)).task,before);
  const first=(await f.readTask(recording)).task;await f.call('my_day_project_mutate','toggle',{id:recording,version:first.updated_at,done:true});
  const saved=await f.readTask(files);assert.deepEqual(saved.task,before);assert.equal(saved.related_tasks.find(t=>t.id===recording).completed_at!==null,true);
  assert.equal(saved.related_tasks.some(t=>'owner_id'in t||'email'in t||'resources'in t.details),false);
 }finally{await f.db.close()}
});
test('database rejects self/cycles/missing/foreign references and keeps three-priority and stale-version protection',async()=>{
 const f=await setupTaskDetailsFixture();try{
  const a=await f.call('my_day_project_mutate','create',{title:'A',planned_on:f.today});
  const b=await f.call('my_day_project_mutate','create',{title:'B',planned_on:f.today,details:{depends_on:[a]}});
  const c=await f.call('my_day_project_mutate','create',{title:'C',planned_on:f.today,details:{depends_on:[b]}});
  const before=await f.readTask(a);
  for(const depends_on of [[a],[c],['00000000-0000-4000-8000-000000000099'],[b,b]])await assert.rejects(update(f,a,{details:{depends_on}}));
  assert.deepEqual(await f.readTask(a),before);
  await f.actor(other);const foreign=await f.call('my_day_project_mutate','create',{title:'Other owner private',planned_on:f.today});await f.actor(owner);
  await assert.rejects(update(f,a,{details:{depends_on:[foreign]}}),/indisponível/);
  assert.equal((await f.readTask(a)).related_tasks.some(t=>t.id===foreign),false);
  await f.actor(other);assert.equal(await f.readTask(a),null);await assert.rejects(f.call('my_day_project_mutate','update',{id:a,version:before.task.updated_at,title:'x',planned_on:f.today,details:{depends_on:[foreign]}}));
  await f.actor(client);await assert.rejects(f.readTask(a));
  await f.db.exec('set role anon');await assert.rejects(f.db.query('select public.my_day_task_read($1)',[a]),/permission denied/);
  await f.actor(owner);await update(f,a,{details:{instructions:'Current'}});await assert.rejects(f.call('my_day_project_mutate','update',{id:a,version:before.task.updated_at,title:'stale',planned_on:f.today}),e=>e.code==='40001');
  for(const id of [a,b,c])await update(f,id,{is_priority:true});await assert.rejects(f.call('my_day_project_mutate','create',{title:'Fourth',planned_on:f.today,is_priority:true,details:{depends_on:[a]}}),/três prioridades/);
 }finally{await f.db.close()}
});
test('cancelled predecessor remains visible for review without removing links or allowing new links to withdrawn tasks',async()=>{
 const f=await setupTaskDetailsFixture();try{
  const a=await f.call('my_day_project_mutate','create',{title:'Anterior',planned_on:f.today});
  const b=await f.call('my_day_project_mutate','create',{title:'Seguinte',planned_on:f.today,details:{depends_on:[a]}});
  const before=(await f.readTask(a)).task;await f.call('my_day_project_mutate','delete',{id:a,version:before.updated_at});
  const saved=await f.readTask(b);assert(saved.related_tasks.find(t=>t.id===a).cancelled_at);assert.deepEqual(saved.details.depends_on,[a]);
  await update(f,b,{details:{...saved.details,instructions:'Preservar ligação e rever'}});
  await assert.rejects(f.call('my_day_project_mutate','create',{title:'Nova',planned_on:f.today,details:{depends_on:[a]}}),/indisponível/);
 }finally{await f.db.close()}
});
