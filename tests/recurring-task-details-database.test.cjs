const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {setup,owner,other,client}=require('./helpers/private-workspace-fixture.cjs');
const {setupTaskDetailsFixture,shift}=require('./helpers/task-details-browser-fixture.cjs');
const migration='supabase/migrations/20261214214628_recurring_task_detail_defaults.sql';
const prior=['20261214161538_private_task_details.sql','20261214183111_task_execution_planning_metadata.sql','20261214212956_task_dependency_suggestions.sql'];
async function task(f,id){return(await f.db.query('select public.my_day_task_read($1) as data',[id])).rows[0].data.task;}
async function read(f,from,to){return(await f.db.query('select public.my_day_read($1,$2)as data',[from,to])).rows[0].data;}
async function update(f,id,patch={}){const t=await task(f,id);return f.call('my_day_project_mutate','update',{id,version:t.updated_at,title:t.title,planned_on:t.planned_on,is_priority:t.is_priority,...patch});}
async function inspect(f){await f.db.exec('reset role');try{return(await f.db.query(`select
 (select jsonb_agg(to_jsonb(t) order by id)from leap_private.day_tasks t)tasks,
 (select jsonb_agg(to_jsonb(s)-'details_defaults' order by id)from leap_private.day_task_series s)series,
 (select jsonb_agg(to_jsonb(t) order by id)from public.trainer_blocked_times t)blocks,
 (select jsonb_agg(to_jsonb(t) order by id)from public.trainer_recurring_blocks t)calendar_series,
 (select jsonb_agg(jsonb_build_object('oid',oid,'owner',proowner,'acl',proacl,'definer',prosecdef,'config',proconfig) order by oid)from pg_proc where oid in ('leap_private.read_my_day(date,date)'::regprocedure,'leap_private.mutate_my_day(text,jsonb)'::regprocedure,'public.my_day_read(date,date)'::regprocedure,'public.my_day_mutate(text,jsonb)'::regprocedure,'leap_private.validate_task_details(jsonb,uuid)'::regprocedure))functions,
 (select jsonb_agg(jsonb_build_object('oid',oid,'owner',relowner,'acl',relacl,'rls',relrowsecurity)order by oid)from pg_class where oid in ('leap_private.day_tasks'::regclass,'leap_private.day_task_series'::regclass))tables,
 (select jsonb_agg(to_jsonb(p) order by oid)from pg_policy p where polrelid in ('leap_private.day_tasks'::regclass,'leap_private.day_task_series'::regclass))policies
 `)).rows[0]}finally{await f.actor(owner)}}

test('recurring defaults migration preserves every existing occurrence, old series field, ACL, policy and function identity',{timeout:30000},async()=>{
 const f=await setup();try{
  await f.db.exec('reset role');for(const file of prior)await f.db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));await f.actor(owner);
  const first=await f.call('my_day_project_mutate','create',{title:'Série ANTERIOR fictícia',planned_on:f.today,frequency:'daily',details:{planned_start:'09:15',duration_min:25,instructions:'Instrução original'}});
  await read(f,f.today,shift(f.today,2));await update(f,first,{details:{planned_start:'10:00',duration_min:15,instructions:'Edição individual a preservar'}});const original=await task(f,first);await f.call('my_day_project_mutate','toggle',{id:first,version:original.updated_at,done:true});
  const before=await inspect(f);await f.db.exec('reset role');await f.db.exec(fs.readFileSync(migration,'utf8'));await f.actor(owner);assert.deepEqual(await inspect(f),before);
  await f.db.exec('reset role');const templates=(await f.db.query('select details_defaults from leap_private.day_task_series')).rows;assert(templates.every(row=>row.details_defaults===null));await f.actor(owner);
  const materialized=await read(f,shift(f.today,3),shift(f.today,3));assert.deepEqual(materialized.tasks[0].details,{},'old series is not backfilled from a manually edited occurrence');
  const saved=await task(f,first);assert(saved.completed_at);assert.equal(saved.details.instructions,'Edição individual a preservar');
 }finally{await f.db.close()}
});

test('new daily occurrences preserve validated content and timing but reset checkbox state, dependencies and completion',{timeout:30000},async()=>{
 const f=await setupTaskDetailsFixture();try{
  const predecessor=await f.call('my_day_project_mutate','create',{title:'Predecessora FICTÍCIA',planned_on:f.today});
  const details={planned_start:'10:45',duration_min:40,emoji:'💼',category:'Negócios',objective:'Resultado fictício concreto',instructions:'Passos fictícios de teste',location:'Aplicação de teste',assistant_notes:'Nota inicial',checklist:[{id:'one',text:'Passo inicial',checked:true},{id:'two',text:'Passo seguinte',checked:false}],resources:[{id:'reference',kind:'reference',label:'Referência sintética',url:'https://example.invalid/referencia',description:'Não é uma referência real da conta'}],depends_on:[predecessor],provenance:{kind:'assistant',source:'Teste sintético'}};
  const first=await f.call('my_day_project_mutate','create',{title:'Série NOVA fictícia',planned_on:f.today,frequency:'daily',details});const initial=await task(f,first);assert.equal(initial.details.checklist[0].checked,true);assert.deepEqual(initial.details.depends_on,[predecessor]);
  const data=await read(f,f.today,shift(f.today,2));const generated=data.tasks.filter(row=>row.series_id===initial.series_id&&row.id!==first);assert.equal(generated.length,2);
  for(const next of generated){for(const key of ['planned_start','planned_end','duration_min','emoji','category','objective','instructions','location','assistant_notes','resources','provenance'])assert.deepEqual(next.details[key],initial.details[key],key);assert.equal(next.details.planned_end,'11:25');assert(next.details.checklist.every(step=>step.checked===false));assert.deepEqual(next.details.depends_on,[]);assert.equal(next.completed_at,null);assert.equal(next.cancelled_at,null);assert.equal(next.is_priority,false);}
  await f.db.exec('reset role');const defaults=(await f.db.query('select details_defaults from leap_private.day_task_series where id=$1',[initial.series_id])).rows[0].details_defaults;await f.actor(owner);
  await update(f,first,{planned_on:shift(f.today,1),details:{...initial.details,planned_start:'12:00',planned_end:'12:40',instructions:'Só esta ocorrência',checklist:[{id:'one',text:'Passo editado',checked:true}]}});const edited=await task(f,first);await f.call('my_day_project_mutate','toggle',{id:first,version:edited.updated_at,done:true});
  const future=(await read(f,shift(f.today,3),shift(f.today,3))).tasks.find(row=>row.series_id===initial.series_id);assert.equal(future.details.instructions,'Passos fictícios de teste');assert.equal(future.details.planned_start,'10:45');assert.equal(future.completed_at,null);assert(future.details.checklist.every(step=>!step.checked));assert.deepEqual((await task(f,generated[0].id)).details,generated[0].details,'existing future occurrence remains untouched');
  await f.db.exec('reset role');assert.deepEqual((await f.db.query('select details_defaults from leap_private.day_task_series where id=$1',[initial.series_id])).rows[0].details_defaults,defaults);await f.actor(owner);assert((await task(f,first)).completed_at);
 }finally{await f.db.close()}
});

test('new weekly details_patch retains exact hour and duration on later selected weekdays with no duplicate generation',{timeout:30000},async()=>{
 const f=await setupTaskDetailsFixture();try{
  const dow=new Date(f.today+'T12:00Z').getUTCDay(),weekdays=[dow,(dow+2)%7];
  const first=await f.call('my_day_project_mutate','create',{title:'Recorrência de hora FICTÍCIA',planned_on:f.today,frequency:'weekly',weekdays,details_patch:{planned_start:'17:15',duration_min:30,planned_end:'17:45',execution_mode:'manual'}});
  const initial=await task(f,first);const a=await read(f,f.today,shift(f.today,9));const b=await read(f,f.today,shift(f.today,9));const occurrences=b.tasks.filter(row=>row.series_id===initial.series_id);assert.equal(occurrences.length,4);assert.equal(new Set(occurrences.map(row=>row.id)).size,4);assert.deepEqual(a.tasks,b.tasks);
  for(const row of occurrences){assert(weekdays.includes(new Date(row.occurrence_on+'T12:00Z').getUTCDay()));assert.equal(row.details.planned_start,'17:15');assert.equal(row.details.planned_end,'17:45');assert.equal(row.details.duration_min,30);assert.equal(row.completed_at,null);}
 }finally{await f.db.close()}
});

test('new recurrence defaults cannot bypass invalid metadata, foreign category/dependency or private access',{timeout:30000},async()=>{
 const f=await setupTaskDetailsFixture();try{
  await f.actor(other);const foreignCategory=await f.call('private_calendar_mutate','category',{name:'Categoria de outra conta',color:'#c7aa45'});const foreignTask=await f.call('my_day_project_mutate','create',{title:'Tarefa privada de outra conta',planned_on:f.today});await f.actor(owner);
  const before=await inspect(f),payload={title:'Série inválida',planned_on:f.today,frequency:'daily'};
  for(const details of [{planned_start:'25:00'},{planned_start:'10:00',duration_min:40,planned_end:'10:50'},{category_id:foreignCategory},{depends_on:[foreignTask]},{resources:[{id:'unsafe',kind:'link',label:'Inválido',url:'javascript:alert(1)'}]}])await assert.rejects(f.call('my_day_project_mutate','create',{...payload,details}));
  assert.deepEqual(await inspect(f),before);
  await f.actor(client);await assert.rejects(f.call('my_day_project_mutate','create',{...payload,details_patch:{planned_start:'10:00',duration_min:15}}));await assert.rejects(read(f,f.today,shift(f.today,1)));
  await f.db.exec('set role anon');await assert.rejects(read(f,f.today,shift(f.today,1)),/permission denied/);await assert.rejects(f.db.query('select details_defaults from leap_private.day_task_series'),/permission denied/);await f.actor(owner);assert.deepEqual(await inspect(f),before);
 }finally{await f.db.close()}
});
