// Run against isolated PGlite: MY_DAY_PGLITE=/tmp/.../node_modules/@electric-sql/pglite node --test ...
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const modulePath=process.env.MY_DAY_PGLITE;const PGlite=modulePath?require(modulePath).PGlite:null;
test('private tasks: SQL permissions, priority limit, recurrence identity and history',{skip:!PGlite},async()=>{
 const db=new PGlite();await db.exec(`create role anon;create role authenticated;create schema auth;create table public.profiles(id uuid primary key,role text,access_blocked boolean default false);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`);
 await db.exec(fs.readFileSync('supabase/migrations/20261210010253_private_my_day.sql','utf8'));
 const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',client='00000000-0000-4000-8000-000000000003',trainer='00000000-0000-4000-8000-000000000004',viewer='00000000-0000-4000-8000-000000000005';
 await db.exec(`insert into profiles(id,role)values('${owner}','owner'),('${other}','owner'),('${client}','client'),('${trainer}','trainer'),('${viewer}','viewer');`);
 const today=(await db.query(`select (now() at time zone 'Europe/Lisbon')::date::text as d`)).rows[0].d;
 function shift(day,n){const d=new Date(day+'T12:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
 async function actor(id){await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false);`)}
 async function mutate(action,payload){return (await db.query('select public.my_day_mutate($1,$2) as id',[action,JSON.stringify(payload)])).rows[0].id}
 async function read(from=today,to=shift(today,6)){return (await db.query('select public.my_day_read($1,$2) as data',[from,to])).rows[0].data}
 await actor(owner);const ids=[];for(let i=0;i<3;i++)ids.push(await mutate('create',{title:'Priority '+i,planned_on:today,is_priority:true}));
 await assert.rejects(mutate('create',{title:'Fourth',planned_on:today,is_priority:true}),/três prioridades/);
 const single=await mutate('create',{title:'Task',planned_on:today});let task=(await read()).tasks.find(t=>t.id===single);
 await mutate('toggle',{id:single,version:task.updated_at,done:true});await assert.rejects(mutate('toggle',{id:single,version:task.updated_at,done:false}),/alterada/);
 const seriesTask=await mutate('create',{title:'Recurring',planned_on:today,frequency:'daily',ends_on:shift(today,3)});
 let result=await read();assert.equal(result.tasks.filter(t=>t.series_id).length,4);let initial=result.tasks.find(t=>t.id===seriesTask);
 await mutate('update',{id:seriesTask,version:initial.updated_at,title:'Moved only once',planned_on:shift(today,2),is_priority:false});
 result=await read();assert.equal(result.tasks.filter(t=>t.series_id).length,4);assert.equal(result.tasks.filter(t=>t.series_id&&t.occurrence_on===today).length,1);
 let second=result.tasks.find(t=>t.series_id&&t.occurrence_on===shift(today,1));await mutate('delete',{id:second.id,version:second.updated_at});assert.equal((await read()).tasks.filter(t=>t.series_id).length,3);
 let last=(await read()).tasks.find(t=>t.series_id&&t.occurrence_on===shift(today,3));await mutate('stop_series',{id:last.id,version:last.updated_at});assert.equal((await read()).tasks.filter(t=>t.series_id).length,2);
 // Weekly series only generates selected weekdays, including its initial date.
 const dow=new Date(today+'T12:00Z').getUTCDay();const weekly=await mutate('create',{title:'Weekly',planned_on:today,frequency:'weekly',weekdays:[dow],ends_on:shift(today,14)});let weeklyRows=(await read(today,shift(today,14))).tasks.filter(t=>t.title==='Weekly');assert.equal(weeklyRows.length,3);assert.equal(weeklyRows[1].planned_on,shift(today,7));
 await assert.rejects(mutate('create',{title:'Bad week',planned_on:today,frequency:'weekly',weekdays:[(dow+1)%7]}),/incluindo/);
 const moveMe=(await read()).tasks.find(t=>t.title==='Task');await assert.rejects(mutate('update',{id:moveMe.id,version:moveMe.updated_at,title:'Task',planned_on:today,is_priority:true}),/três prioridades/);
 const before=(await read()).tasks;await actor(other);assert.equal((await read()).tasks.length,0);await assert.rejects(mutate('update',{id:single,title:'Steal',planned_on:today}),/não encontrada/);
 await assert.rejects(db.query('select * from leap_private.day_tasks'),/permission denied/);await assert.rejects(db.query(`insert into leap_private.day_tasks(owner_id,title,planned_on) values('${other}','Bypass',current_date)`),/permission denied/);
 for(const id of [client,trainer,viewer]){await actor(id);await assert.rejects(read(),/Acesso privado/);await assert.rejects(mutate('create',{title:'Private',planned_on:today}),/Acesso privado/)}
 await db.exec('reset role;set role anon');await assert.rejects(read(),/permission denied/);await actor(owner);assert.equal((await read()).tasks.length,before.length);
 let complete=(await read()).tasks.find(t=>t.id===single);assert.ok(complete.completed_at);await mutate('delete',{id:single,version:complete.updated_at});assert.ok(!(await read()).tasks.some(t=>t.id===single));
 await db.exec(`reset role;update profiles set access_blocked=true where id='${owner}'`);await actor(owner);await assert.rejects(read(),/Acesso privado/);await db.close();
});
test('tasks and recurrence survive closing and reopening the local database',{skip:!PGlite},async()=>{
 const os=require('node:os'),path=require('node:path');const folder=fs.mkdtempSync(path.join(os.tmpdir(),'leap-day-persistence-'));let db=new PGlite(folder);
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table public.profiles(id uuid primary key,role text,access_blocked boolean default false);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`);await db.exec(fs.readFileSync('supabase/migrations/20261210010253_private_my_day.sql','utf8'));
 const owner='00000000-0000-4000-8000-000000000001';await db.exec(`insert into profiles(id,role)values('${owner}','owner');set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false)`);
 const day=(await db.query(`select (now() at time zone 'Europe/Lisbon')::date::text as d`)).rows[0].d;const shift=n=>{const d=new Date(day+'T12:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 async function mutate(a,p){return (await db.query('select public.my_day_mutate($1,$2)as id',[a,JSON.stringify(p)])).rows[0].id}
 async function read(){return (await db.query('select public.my_day_read($1,$2)as data',[day,shift(6)])).rows[0].data.tasks}
 const id=await mutate('create',{title:'Durable recurring priority',planned_on:day,frequency:'daily',ends_on:shift(2),is_priority:true});let rows=await read(),task=rows.find(t=>t.id===id);
 await mutate('toggle',{id,version:task.updated_at,done:true});task=(await read()).find(t=>t.id===id);await mutate('update',{id,version:task.updated_at,title:'Reagendada e concluída',planned_on:shift(3),is_priority:true});
 const deleted=(await read()).find(t=>t.occurrence_on===shift(1));await mutate('delete',{id:deleted.id,version:deleted.updated_at});
 await db.close();db=new PGlite(folder);await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false)`);
 rows=await read();const saved=rows.find(t=>t.id===id);assert.equal(saved.title,'Reagendada e concluída');assert.equal(saved.planned_on,shift(3));assert.equal(saved.occurrence_on,day);assert.equal(saved.is_priority,true);assert.ok(saved.completed_at);assert.equal(rows.filter(t=>t.series_id===saved.series_id).length,2);assert.ok(!rows.some(t=>t.id===deleted.id));
 }finally{await db.close();fs.rmSync(folder,{recursive:true,force:true})}
});
