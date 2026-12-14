const {test}=require('node:test'),assert=require('node:assert/strict');
const {setup,owner,client,trainer}=require('./helpers/private-workspace-fixture.cjs');

test('calendar recurrence scopes preserve other occurrences, rules, private metadata and client sentinel records',{timeout:30000},async()=>{
 const fixture=await setup();const {db,call,actor}=fixture;
 async function inspect(){await db.exec('reset role');try{return {rules:(await db.query('select * from trainer_recurring_blocks order by day_of_week,id')).rows,blocks:(await db.query('select * from trainer_blocked_times order by starts_at,id')).rows,skips:(await db.query('select trainer_id,skip_date::text,recurring_id from trainer_recurring_block_skips order by skip_date,recurring_id')).rows,details:(await db.query('select * from leap_private.calendar_details order by source_id')).rows,clients:(await db.query('select * from fixture_client_sessions order by id')).rows}}finally{await actor(owner)}}
 try{
  await db.exec('reset role');await db.exec("create table fixture_client_sessions(id text primary key,starts_at timestamptz,ends_at timestamptz);insert into fixture_client_sessions values('unchanged','2026-12-15 09:00Z','2026-12-15 09:45Z')");await actor(owner);
  const category=await call('private_calendar_mutate','category',{name:'Categoria FICTÍCIA',color:'#c7aa45'});
  const base={trainer_id:trainer,source_kind:'recurring',scope:'single',date:'2026-12-15',from:'11:00',to:'17:00',kind:'personal',title:'Compromisso FICTÍCIO',notes:'Notas originais',category_id:category,weekdays:[1,2]};
  await call('private_calendar_mutate','save',base);const original=await inspect();assert.equal(original.rules.length,2);const monday=original.rules.find(row=>row.day_of_week===1),tuesday=original.rules.find(row=>row.day_of_week===2);
  await assert.rejects(call('private_calendar_mutate','save',{...base,id:tuesday.id,scope:'single',occurrence_date:'2026-12-15',from:'18:00',to:'17:00'}),/Horas inválidas/);
  const failed=await inspect();assert.deepEqual(failed,original,'invalid occurrence edit rolls back both targeted skip and replacement');
  await call('private_calendar_mutate','save',{...base,id:tuesday.id,scope:'single',occurrence_date:'2026-12-15',from:'12:00',to:'16:00',title:'Ocorrência FICTÍCIA',notes:'Notas só desta ocorrência'});
  const single=await inspect();assert.deepEqual(single.rules,original.rules);assert.deepEqual(single.clients,original.clients);assert.equal(single.blocks.length,1);assert.deepEqual(single.skips,[{trainer_id:trainer,skip_date:'2026-12-15',recurring_id:tuesday.id}]);assert.equal(single.details.find(row=>row.source_id===single.blocks[0].id).notes,'Notas só desta ocorrência');assert.equal(single.details.find(row=>row.source_id===tuesday.id).notes,'Notas originais');
  await call('private_calendar_mutate','save',{...base,id:tuesday.id,scope:'series',from:'10:00',to:'17:00'});
  const series=await inspect();assert.equal(series.rules.length,2);assert(series.rules.every(row=>row.start_time==='10:00:00'));assert.deepEqual(series.blocks,single.blocks);assert.deepEqual(series.skips,single.skips);assert.deepEqual(series.clients,original.clients);
  await call('private_calendar_mutate','save',{...base,id:tuesday.id,scope:'weekdays',weekdays:[1],from:'09:00',to:'17:00'});
  const weekdays=await inspect();assert.equal(weekdays.rules.find(row=>row.id===monday.id).start_time,'09:00:00');assert.equal(weekdays.rules.find(row=>row.id===tuesday.id).start_time,'10:00:00');assert.deepEqual(weekdays.blocks,single.blocks);assert.deepEqual(weekdays.clients,original.clients);
  const beforeDenied=await inspect();await actor(client);await assert.rejects(call('private_calendar_mutate','save',{...base,id:tuesday.id,scope:'single',occurrence_date:'2026-12-15'}));await actor(owner);assert.deepEqual(await inspect(),beforeDenied);
 }finally{await db.close()}
});
