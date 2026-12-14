const {test}=require('node:test'),assert=require('node:assert/strict');
const {setupTaskDetailsFixture}=require('./helpers/task-details-browser-fixture.cjs');
const {other}=require('./helpers/private-workspace-fixture.cjs');
test('execution metadata validates end derivation and merged patches without erasing task content, links or completion',async()=>{
 const f=await setupTaskDetailsFixture();try{
  const project=await f.call('workspace_mutate','save',{kind:'project',title:'Projeto sintético'});
  const id=await f.call('my_day_project_mutate','create',{title:'Original',planned_on:f.today,project_id:project,details:{planned_start:'14:30',duration_min:40,instructions:'Preservar instruções',checklist:[{id:'one',text:'Passo',checked:true}],resources:[{id:'one',label:'Fonte',kind:'reference',url:'https://example.test/real-fixture'}]}});
  let saved=await f.readTask(id),task=saved.task;assert.equal(saved.project_id,project);assert.equal(task.details.planned_end,'15:10');assert.equal(task.details.execution_mode,'manual');
  const patch={id,version:task.updated_at,title:task.title,planned_on:task.planned_on,is_priority:false,details_patch:{planned_start:'15:00',duration_min:45}};
  await f.call('my_day_project_mutate','update',patch);saved=await f.readTask(id);task=saved.task;assert.equal(task.details.planned_end,'15:45');assert.equal(task.details.instructions,'Preservar instruções');assert.equal(task.details.checklist[0].checked,true);assert.equal(saved.project_id,project);assert.equal(task.completed_at,null);
  await assert.rejects(f.call('my_day_project_mutate','update',patch),error=>error.code==='40001');
  const before=await f.readTask(id);for(const details_patch of [{planned_end:'16:00'},{instructions:'Forbidden in timing patch'},{execution_mode:'scheduled'},{scheduled_times:['09:00','10:00']}])await assert.rejects(f.call('my_day_project_mutate','update',{...patch,version:task.updated_at,details_patch}));assert.deepEqual(await f.readTask(id),before);
  await f.actor(other);assert.equal(await f.readTask(id),null);await assert.rejects(f.call('my_day_project_mutate','update',{...patch,version:task.updated_at}),/não encontrada/);
 }finally{await f.db.close()}
});
test('one task stores sorted unique manual story points, scheduled publication is not completed, and deadlines invent no start',async()=>{
 const f=await setupTaskDetailsFixture();try{
  const id=await f.call('my_day_project_mutate','create',{title:'Stories',planned_on:f.today,details:{execution_mode:'manual',scheduled_times:['17:30','10:45','11:40','10:45','16:30']}});const task=(await f.readTask(id)).task;
  assert.deepEqual(task.details.scheduled_times,['10:45','11:40','16:30','17:30']);assert.equal(task.details.planned_start,'10:45');assert.equal(task.details.duration_min,null);assert.equal(task.details.planned_end,null);assert.equal(task.completed_at,null);
  const scheduled=await f.call('my_day_project_mutate','create',{title:'Agendada',planned_on:f.today,details:{execution_mode:'scheduled',planned_start:'18:00'}});assert.equal((await f.readTask(scheduled)).task.completed_at,null);
  const deadline=await f.call('my_day_project_mutate','create',{title:'Antes das 09:30',planned_on:f.today,details:{deadline_time:'09:30'}});assert.equal((await f.readTask(deadline)).task.details.planned_start,null);
  for(const details of [{planned_start:'10:00',duration_min:30,planned_end:'11:00'},{execution_mode:'scheduled',duration_min:30},{execution_mode:'invalid'},{scheduled_times:['25:00']},{scheduled_times:Array(13).fill('10:00')}])await assert.rejects(f.call('my_day_project_mutate','create',{title:'Não guardar',planned_on:f.today,details}));
 }finally{await f.db.close()}
});
