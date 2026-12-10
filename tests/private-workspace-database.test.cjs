const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const {PGlite}=require(process.env.MY_DAY_PGLITE||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',client='00000000-0000-4000-8000-000000000003',trainer='00000000-0000-4000-8000-000000000004';
const {setup}=require('./helpers/private-workspace-fixture.cjs');
test('phase 1: private calendar, targeted exceptions, no merged records and transaction rollback',async()=>{const {db,actor,call,today}=await setup();try{
const cat=await call('private_calendar_mutate','category',{name:'Privado',color:'#abcdef'});const common={trainer_id:trainer,date:today,from:'10:00',to:'11:00',kind:'personal',title:'Private appointment',notes:'secret',category_id:cat};
const single=await call('private_calendar_mutate','save',common);assert.ok(single);
const dow=new Date(today+'T12:00Z').getUTCDay();const r1=await call('private_calendar_mutate','save',{...common,source_kind:'recurring',weekdays:[dow]});const r2=await call('private_calendar_mutate','save',{...common,source_kind:'recurring',weekdays:[dow],from:'12:00',to:'13:00'});
await call('private_calendar_mutate','save',{...common,id:r1,source_kind:'recurring',scope:'single',from:'09:00',to:'09:45'});
await db.exec('reset role');const skip=(await db.query('select * from trainer_recurring_block_skips')).rows;assert.equal(skip.length,1);assert.equal(skip[0].recurring_id,r1);assert.equal((await db.query('select count(*)::int n from trainer_recurring_blocks')).rows[0].n,2);assert.equal((await db.query('select public.create_booking($1,$2) as blocked',[trainer,today+' 10:00'])).rows[0].blocked,true);
assert.equal((await db.query('select reason from trainer_blocked_times where id=$1',[single])).rows[0].reason,null);
await actor(client);await assert.rejects(call('private_calendar_mutate','save',common),/Acesso privado/);await assert.rejects(db.query('select public.private_calendar_read()'),/Acesso privado/);await assert.rejects(db.query('select * from leap_private.calendar_details'),/permission denied/);
await actor(other);await assert.rejects(call('private_calendar_mutate','save',{...common,id:single}),/Compromisso privado/);await actor(owner);
const before=(await db.query('select public.private_calendar_read() as d')).rows[0].d.details.length;await assert.rejects(call('private_calendar_mutate','save',{...common,source_kind:'recurring',weekdays:[dow,8]}),/Dia inválido/);assert.equal((await db.query('select public.private_calendar_read() as d')).rows[0].d.details.length,before);
}finally{await db.close()}});
test('phases 2–5: goals, owned task links, version conflicts, schedules, logs and reviews',async()=>{const {db,actor,call,today}=await setup();try{
const area=await call('workspace_mutate','save',{kind:'area',title:'Área pessoal'});const project=await call('workspace_mutate','save',{kind:'project',title:'Projeto',area_id:area});const goal=await call('workspace_mutate','save',{kind:'goal',title:'Meta',parent_id:project,data:{period:'month',target:12,current:0,unit:'publicações',deadline:today}});
await call('workspace_mutate','log',{id:goal,on_date:today,value:3});const task=await call('my_day_mutate','create',{title:'Original',planned_on:today,is_priority:true,frequency:'daily'});await call('workspace_mutate','link_task',{task_id:task,project_id:project,series:true});
const habit=await call('workspace_mutate','save',{kind:'habit',title:'Stories',data:{frequency:'specific',weekdays:[new Date(today+'T12:00Z').getUTCDay()],target:4,unit:'stories',effective_on:today}});await call('workspace_mutate','log',{id:habit,on_date:today,value:2});
let read=(await db.query('select workspace_read($1,$2)as d',[today,today])).rows[0].d;assert.equal(read.links[0].task_id,task);assert.equal(read.logs.length,2);assert.equal(read.schedules.length,1);
await assert.rejects(call('workspace_mutate','save',{id:project,kind:'project',title:'stale',version:'2000-01-01'}),/alterado/);
const d=new Date(today+'T12:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));const monday=d.toISOString().slice(0,10);await call('workspace_mutate','review',{week_on:monday,positives:'Bom',improvements:'Melhorar',next_steps:'Continuar'});
await actor(other);await assert.rejects(call('workspace_mutate','link_task',{task_id:task,project_id:project}),/não encontrada/);await assert.rejects(call('workspace_mutate','log',{id:habit,on_date:today,value:4}),/Não encontrado/);read=(await db.query('select workspace_read($1,$2)as d',[today,today])).rows[0].d;assert.equal(read.logs.length,0);
await actor(client);await assert.rejects(db.query('select workspace_read($1,$2)',[today,today]),/Acesso privado/);await db.exec('reset role;set role anon');await assert.rejects(db.query('select workspace_read($1,$2)',[today,today]),/permission denied/);
}finally{await db.close()}});
test('calendar edits preserve unrelated rules, legacy skips and private notes across splits',async()=>{
 const {db,call,today}=await setup();try{
 const dow=new Date(today+'T12:00Z').getUTCDay(),base={trainer_id:trainer,date:today,from:'10:00',to:'14:00',kind:'personal',title:'Privado',notes:'Preservar'};
 const id=await call('private_calendar_mutate','save',base);await call('private_calendar_mutate','save',{...base,id,freeFrom:'11:00',freeTo:'12:00'});
 let details=(await db.query('select private_calendar_read()as d')).rows[0].d.details;assert.equal(details.length,2);assert.ok(details.every(d=>d.notes==='Preservar'));
 const a=await call('private_calendar_mutate','save',{...base,source_kind:'recurring',weekdays:[dow]});
 const b=await call('private_calendar_mutate','save',{...base,source_kind:'recurring',weekdays:[dow]});
 await call('private_calendar_mutate','delete',{id:a,source_kind:'recurring',scope:'single',date:today});
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from trainer_recurring_blocks')).rows[0].n,2);assert.equal((await db.query('select public.create_booking($1,$2)as busy',[trainer,today+' 10:00'])).rows[0].busy,true);
 await db.query('insert into trainer_recurring_block_skips(trainer_id,skip_date)values($1,$2)',[trainer,today]);assert.equal((await db.query('select public.create_booking($1,$2)as busy',[trainer,today+' 10:00'])).rows[0].busy,false);
 assert.equal((await db.query('select count(*)::int n from trainer_recurring_block_skips')).rows[0].n,2);
 }finally{await db.close()}
});
test('recurring tasks inherit project and goal links; bad links roll back the original task mutation',async()=>{
 const {db,call,today}=await setup();try{
 const project=await call('workspace_mutate','save',{kind:'project',title:'Projeto'}),goal=await call('workspace_mutate','save',{kind:'goal',title:'Objetivo',parent_id:project,data:{target:10,current:0,period:'month',deadline:today}});
 const id=await call('my_day_project_mutate','create',{title:'Original recorrente',planned_on:today,frequency:'daily',project_id:project,goal_id:goal});
 const end=new Date(today+'T12:00Z');end.setUTCDate(end.getUTCDate()+3);
 const data=(await db.query('select workspace_read($1,$2)as d',[today,end.toISOString().slice(0,10)])).rows[0].d;
 assert.equal(data.tasks.tasks.length,4);assert.equal(data.links.length,4);assert.equal(data.goalLinks.length,4);
 await assert.rejects(call('my_day_project_mutate','create',{title:'Não deve existir',planned_on:today,project_id:other}),/Projeto inválido/);
 assert.equal((await db.query('select workspace_read($1,$2)as d',[today,today])).rows[0].d.tasks.tasks.some(t=>t.title==='Não deve existir'),false);
 const task=data.tasks.tasks.find(t=>t.id===id);await call('my_day_project_mutate','update',{id,version:task.updated_at,title:'Reagendada',planned_on:today,project_id:project,goal_id:goal});
 }finally{await db.close()}
});
test('habit changes preserve older schedules and archived items; weekly review snapshots survive later changes',async()=>{
 const {db,call,today}=await setup();try{
 const previous=new Date(today+'T12:00Z');previous.setUTCDate(previous.getUTCDate()-7);const past=previous.toISOString().slice(0,10);
 const id=await call('workspace_mutate','save',{kind:'habit',title:'Hábito',data:{frequency:'daily',target:4,unit:'stories',effective_on:past}});
 let data=(await db.query('select workspace_read($1,$2)as d',[past,today])).rows[0].d;let habit=data.items.find(i=>i.id===id);
 await call('workspace_mutate','save',{...habit,version:habit.updated_at,data:{frequency:'weekly',target:3,unit:'treinos',effective_on:today}});
 data=(await db.query('select workspace_read($1,$2)as d',[past,today])).rows[0].d;assert.equal(data.schedules.length,2);assert.equal(Number(data.schedules.find(s=>s.effective_on===past).target),4);
 await call('workspace_mutate','archive',{id});await call('workspace_mutate','restore',{id});assert.equal((await db.query('select workspace_read($1,$2)as d',[past,today])).rows[0].d.schedules.length,2);
 const monday=new Date(today+'T12:00Z');monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));const week=monday.toISOString().slice(0,10);
 const task=await call('my_day_mutate','create',{title:'A rever',planned_on:today});await call('workspace_mutate','review',{week_on:week,positives:'Estado inicial'});
 let row=(await db.query('select workspace_read($1,$2)as d',[week,today])).rows[0].d;const before=row.reviews[0].snapshot.tasks.find(t=>t.id===task);await call('my_day_mutate','toggle',{id:task,version:before.updated_at,done:true});
 row=(await db.query('select workspace_read($1,$2)as d',[week,today])).rows[0].d;assert.equal(row.reviews[0].snapshot.tasks.find(t=>t.id===task).completed_at,null);
 }finally{await db.close()}
});
test('new private data persist after closing and reopening the local database',async()=>{
 const os=require('node:os'),path=require('node:path'),{PGlite}=require(process.env.MY_DAY_PGLITE||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'leap-private-persistence-'));let state=await setup(folder),db=state.db;
 try{const item=await state.call('workspace_mutate','save',{kind:'project',title:'Durável'});const block=await state.call('private_calendar_mutate','save',{trainer_id:trainer,date:state.today,from:'09:00',to:'10:00',kind:'personal',title:'Privado durável',notes:'Preservadas'});
 await db.close();db=new PGlite(folder);await db.exec("set role authenticated;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false)");
 const data=(await db.query('select workspace_read($1,$2)as d',[state.today,state.today])).rows[0].d;assert.ok(data.items.some(i=>i.id===item&&i.title==='Durável'));assert.equal((await db.query('select private_calendar_read()as d')).rows[0].d.details.find(d=>d.source_id===block).notes,'Preservadas');
 }finally{await db.close();fs.rmSync(folder,{recursive:true,force:true})}
});
test('every new private table has RLS and no direct API grants; public availability remains interval-only and read-only',async()=>{
 const {db}=await setup();try{
 await db.exec('reset role');const tables=(await db.query("select c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='leap_private' and c.relkind='r'")).rows;assert.ok(tables.every(t=>t.relrowsecurity));
 const grants=(await db.query("select table_name,privilege_type from information_schema.role_table_grants where table_schema='leap_private' and grantee in('anon','authenticated','PUBLIC')")).rows;assert.equal(grants.length,0);
 const cols=(await db.query("select column_name from information_schema.columns where table_name='public_recurring_block_skips'")).rows.map(r=>r.column_name);assert.deepEqual(cols,['trainer_id','skip_date','recurring_id']);
 assert.equal((await db.query("select has_table_privilege('authenticated','public.public_recurring_block_skips','INSERT') as write")).rows[0].write,false);
 }finally{await db.close()}
});
test('editing selected weekdays never touches an independent rule at the same time; one occurrence can move date',async()=>{
 const {db,actor,call,today}=await setup();try{
 const dow=new Date(today+'T12:00Z').getUTCDay(),base={trainer_id:trainer,date:today,from:'10:00',to:'11:00',kind:'personal',title:'Série'};
 const group=await call('private_calendar_mutate','save',{...base,source_kind:'recurring',weekdays:[dow,(dow+1)%7]});
 const unrelated=await call('private_calendar_mutate','save',{...base,source_kind:'recurring',weekdays:[dow]});
 await call('private_calendar_mutate','save',{...base,id:group,source_kind:'recurring',scope:'weekdays',weekdays:[dow],from:'11:00',to:'12:00'});
 await db.exec('reset role');let rules=(await db.query('select * from trainer_recurring_blocks')).rows;assert.equal(rules.find(r=>r.id===unrelated).start_time,'10:00:00');assert.equal(rules.filter(r=>r.start_time==='11:00:00').length,1);const target=rules.find(r=>r.start_time==='11:00:00');
 await actor(owner);const d=new Date(today+'T12:00Z');d.setUTCDate(d.getUTCDate()+1);const moved=d.toISOString().slice(0,10);
 await call('private_calendar_mutate','save',{...base,id:target.id,source_kind:'recurring',scope:'single',occurrence_date:today,date:moved});
 await db.exec('reset role');assert.equal((await db.query('select skip_date::text d from trainer_recurring_block_skips where recurring_id=$1',[target.id])).rows[0].d,today);assert.equal((await db.query("select (starts_at at time zone 'Europe/Lisbon')::date::text d from trainer_blocked_times")).rows[0].d,moved);
 }finally{await db.close()}
});
test('trainer, viewer and blocked owner cannot read or mutate the new private APIs',async()=>{
 const {db,actor,call,today}=await setup();try{
 const viewer='00000000-0000-4000-8000-000000000005';await db.exec('reset role');await db.query("insert into profiles(id,role)values($1,'trainer'),($2,'viewer')",[trainer,viewer]);
 for(const id of [trainer,viewer]){await actor(id);await assert.rejects(db.query('select private_calendar_read()'),/Acesso privado/);await assert.rejects(db.query('select workspace_read($1,$2)',[today,today]),/Acesso privado/);await assert.rejects(call('workspace_mutate','save',{kind:'project',title:'Denied'}),/Acesso privado/);}
 await db.exec('reset role');await db.query('update profiles set access_blocked=true where id=$1',[owner]);await actor(owner);await assert.rejects(db.query('select private_calendar_read()'),/Acesso privado/);
 }finally{await db.close()}
});
test('a calendar migration with an incompatible booking function rolls back all DDL and preserves existing tasks',async()=>{
 const {db,call,today}=await setup(undefined,1);try{
 const id=await call('my_day_mutate','create',{title:'Preservar a tarefa original',planned_on:today});await db.exec('reset role');
 await db.exec("create or replace function public.create_booking(p_trainer_id uuid,v_local_start timestamp)returns boolean language sql as $$select false$$;");
 await assert.rejects(db.exec(fs.readFileSync('supabase/migrations/20261210105008_private_calendar_details.sql','utf8')),/Rever a função de marcação/);
 await db.exec('rollback');assert.equal((await db.query("select to_regclass('leap_private.calendar_details')as tbl")).rows[0].tbl,null);
 assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_name='trainer_recurring_block_skips' and column_name='recurring_id'")).rows[0].n,0);
 assert.equal((await db.query('select title from leap_private.day_tasks where id=$1',[id])).rows[0].title,'Preservar a tarefa original');
 }finally{await db.close()}
});
