const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {setup,owner,other}=require('./helpers/private-workspace-fixture.cjs');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
const days=load('lib/my-day-model.ts');
const model=load('lib/workspace-model.ts',{'./my-day-model':days});
const versions=load('lib/task-version.ts');
const details=load('lib/task-details-model.ts',{'./my-day-model':days});
function workspace({rpc,calendar=async()=>[],guard=async()=>{},enabled=true,today='2026-12-14',client=()=>{}}){return load('lib/workspace.ts',{
 'server-only':{},'@/lib/private-organization':{privateOrganizationEnabled:()=>enabled},
 './authz':{requireOwner:guard},'./supabase/server':{createClient:async()=>{client();return {rpc};}},
 './my-day':{loadCalendarEvents:calendar},'./workspace-model':model,
 './task-details-model':details,'./task-version':versions,'./my-day-model':{...days,lisbonToday:()=>today},
}).loadWorkspace;}

test('workspace reads complete adjacent weeks with the real bounded RPC and counts each pending task once',{timeout:60000},async()=>{
 const fixture=await setup();const calls=[],calendar=[];
 try{
  const month=model.monthDays(fixture.today),first=days.weekDays(month.start)[0],last=days.weekDays(month.end)[6];
  const dates=[days.shiftDay(first,-1),first,month.start,last];const ids=[];
  for(const date of dates)ids.push(await fixture.call('my_day_mutate','create',{title:'Teste privado em '+date,planned_on:date}));
  const initial=(await fixture.db.query('select my_day_read($1,$2)as d',[first,first])).rows[0].d.tasks.find(t=>t.id===ids[1]);
  await fixture.call('my_day_mutate','toggle',{id:initial.id,version:initial.updated_at,done:true});
  await fixture.actor(other);const foreign=await fixture.call('my_day_mutate','create',{title:'Privado de outro titular',planned_on:last});await fixture.actor(owner);
  const read=workspace({today:fixture.today,calendar:async(...range)=>{calendar.push(range);return [];},rpc:async(name,args)=>{calls.push(args);assert.equal(name,'workspace_read');return {data:(await fixture.db.query('select workspace_read($1,$2)as d',[args.p_from,args.p_to])).rows[0].d};}});
  const result=await read(fixture.today,'planeamento');
  assert.deepEqual(new Set(result.tasks.map(t=>t.id)),new Set(ids.slice(1)));
  assert(result.tasks.find(t=>t.id===ids[1]).completed_at,'completed spill-day state is preserved');
  assert.deepEqual(result.pending.map(t=>t.id),[ids[0]]);assert.equal(result.pendingCount,1);
  assert(!result.tasks.some(t=>t.id===foreign));assert.equal(result.day,fixture.today);
  assert.equal(calls.length,2);assert.equal(calls[0].p_from,first);assert.equal(calls.at(-1).p_to,last);
  assert(calls.every(r=>(Date.parse(r.p_to)-Date.parse(r.p_from))/86400000<=30));
  assert.deepEqual(calendar,[[first,days.shiftDay(last,1)]]);
  for(const day of days.weekDays(month.start).concat(days.weekDays(month.end))){if(dates.includes(day))assert(result.tasks.some(t=>t.planned_on===day),'the actual rendered spill day is not empty');}
 }finally{await fixture.db.close();}
});

test('workspace merge keeps newest microseconds and lean metadata without repeated progress, associations or backlog',async()=>{
 const old='2026-12-14T20:00:00.123001Z',newer='2026-12-14T20:00:00.123999Z';let call=0;
 const make=(second)=>({items:[{id:'goal',updated_at:second?newer:old,title:second?'Atualizado':'Original'}],logs:[{item_id:'goal',on_date:'2026-12-14',value:second?5:3,updated_at:second?newer:old}],schedules:[{id:'schedule'}],links:[{task_id:'task',project_id:'project'}],goalLinks:[{task_id:'task',goal_id:'goal'}],reviews:[{week_on:'2026-12-07',updated_at:second?newer:old,snapshot:{tasks:[{id:'task',completed_at:null,details:{instructions:'HISTORICAL_PRIVATE'}}]}}],tasks:{tasks:[{id:'task',planned_on:second?'2027-01-02':'2026-12-01',updated_at:second?newer:old,details:{planned_start:'14:00',instructions:'PRIVATE_LONG_DETAILS',resources:[{label:'PRIVATE_REFERENCE'}]}}],pending:second?[{id:'wrong-second-backlog'}]:[{id:'previous',updated_at:old},{id:'task',updated_at:old}],pending_count:second?99:2}});
 const read=workspace({rpc:async()=>({data:make(Boolean(call++))})});const result=await read('2026-12-14');
 assert.equal(call,2);assert.equal(result.tasks.length,1);assert.equal(result.tasks[0].updated_at,newer);assert.equal(result.tasks[0].planned_on,'2027-01-02');
 assert.equal(result.items.length,1);assert.equal(result.items[0].title,'Atualizado');assert.equal(result.logs.length,1);assert.equal(result.logs[0].value,5);
 assert.equal(result.schedules.length,1);assert.equal(result.links.length,1);assert.equal(result.goalLinks.length,1);assert.equal(result.reviews.length,1);
 assert.deepEqual(result.pending.map(t=>t.id),['previous']);assert.equal(result.pendingCount,1);assert(!JSON.stringify(result).includes('PRIVATE_'));
 assert.equal(result.tasks[0].details.planned_start,'14:00');
});

test('workspace authorization, database limits and partial failures stay enforced; objectives and habits never query client events',async()=>{
 let clients=0,events=0,rpcs=0;const empty={items:[],tasks:{tasks:[],pending:[],pending_count:0}};
 const config={client:()=>clients++,calendar:async()=>{events++;return [];},rpc:async()=>{rpcs++;return {data:empty};}};
 await assert.rejects(workspace({...config,guard:async()=>{throw Error('denied');}})('2026-12-14'),/denied/);
 await assert.rejects(workspace({...config,enabled:false})('2026-12-14'),/desativada/);
 await assert.rejects(workspace(config)('2026-02-31'),/inválido/);assert.equal(clients,0);assert.equal(rpcs,0);assert.equal(events,0);
 for(const section of ['objetivos','habitos'])await workspace(config)('2026-12-14',section);
 assert.equal(events,0);assert.equal(clients,2);assert.equal(rpcs,4);
 const maximum=days.shiftDay('2026-12-14',366),ranges=[];
 const read=workspace({rpc:async(_,r)=>{ranges.push(r);return {data:empty};}});
 await read('2000-01-01','habitos');await read(maximum,'objetivos');
 assert.equal(ranges[0].p_from,'2000-01-01');assert.equal(ranges.at(-1).p_to,maximum);assert(ranges.every(r=>r.p_from>='2000-01-01'&&r.p_to<=maximum));
 await assert.rejects(read('2028-01-01'),/intervalo/);
 let count=0;await assert.rejects(workspace({rpc:async()=>++count===2?{error:{message:'unavailable'}}:{data:empty}})('2026-12-14'),/carregar/);
});

test('month-wide calendar event links use the real Lisbon date for sessions, personal events and recurring occurrences',async()=>{
 const rows={bookings:[{id:'booking',starts_at:'2026-07-14T23:15:00Z',ends_at:'2026-07-15T00:00:00Z',profiles:{full_name:'Cliente sintético'}}],trainer_blocked_times:[{id:'personal',starts_at:'2026-07-21T11:00:00Z',ends_at:'2026-07-21T12:00:00Z',reason:'Compromisso sintético'}],trainer_recurring_blocks:[{id:'recurring',trainer_id:'t',day_of_week:3,start_time:'14:00',end_time:'15:00',reason:'Recorrência sintética'}],trainer_recurring_block_skips:[]};
 const db={from(table){const query={};for(const name of ['select','in','lt','gt','eq','gte'])query[name]=()=>query;query.then=resolve=>Promise.resolve({data:rows[table]}).then(resolve);return query;}};
 const calendar=load('lib/my-day.ts',{'server-only':{},'./private-organization':{privateOrganizationEnabled:()=>true},'./workspace-model':model,'./private-calendar':{loadPrivateCalendar:async()=>({}),decorateCalendarBlocks:blocks=>blocks.map(block=>({...block,private_detail:{kind:'personal',title:block.reason}}))},'./calendar-model':load('lib/calendar-model.ts'),'@/lib/authz':{requireOwner:async()=>({id:'owner'})},'@/lib/supabase/server':{createClient:async()=>db},'@/lib/trainer':{getAccessibleTrainerIds:async()=>['t'],getCurrentTrainer:async()=>null},'./my-day-model':days,'./task-details-model':details}).loadCalendarEvents;
 const events=await calendar('2026-07-01','2026-08-01');
 assert.equal(events.find(e=>e.id==='booking').href,'/admin/agenda?view=week&d=2026-07-15&booking=booking','summer midnight is July 15 in Lisbon, not UTC July 14 or range July 1');
 assert.equal(events.find(e=>e.id==='personal').href,'/admin/agenda?view=week&d=2026-07-21');
 const recurring=events.filter(e=>e.id.startsWith('rb:'));assert(recurring.length>1);for(const event of recurring)assert.equal(new URL(event.href,'https://leap.invalid').searchParams.get('d'),days.lisbonToday(new Date(event.starts_at)));
});
