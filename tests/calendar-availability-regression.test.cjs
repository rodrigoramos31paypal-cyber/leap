const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(exports,n=>mocks[n]??require(n));return exports}
test('client slots and available days agree on targeted and legacy skips, bookings and blocked periods',async()=>{
 const day='2090-01-02',date=new Date(day+'T00:00Z'),dow=date.getUTCDay(),trainer='t',calls=[];
 const rows={trainer_availability:[{trainer_id:trainer,day_of_week:dow,start_time:'09:00',end_time:'12:00',active:true}],trainer_settings:[{trainer_id:trainer,buffer_between_sessions_min:0,min_booking_notice_hours:0}],public_busy_times:[],public_blocked_times:[],public_recurring_blocks:[{id:'a',trainer_id:trainer,day_of_week:dow,start_time:'09:00',end_time:'10:00'},{id:'b',trainer_id:trainer,day_of_week:dow,start_time:'10:00',end_time:'11:00'}],public_recurring_block_skips:[{trainer_id:trainer,skip_date:day,recurring_id:'a'}]};
 const db={from(table){const filters=[];const q={select(cols){calls.push([table,cols]);return q},eq(k,v){filters.push(r=>r[k]===v);return q},gte(k,v){filters.push(r=>r[k]>=v);return q},lte(k,v){filters.push(r=>r[k]<=v);return q},gt(k,v){filters.push(r=>r[k]>v);return q},lt(k,v){filters.push(r=>r[k]<v);return q},single(){return Promise.resolve({data:rows[table][0]})},then(resolve,reject){return Promise.resolve({data:rows[table].filter(r=>filters.every(f=>f(r)))}).then(resolve,reject)}};return q}};
 const mod=load('lib/availability.ts',{'@/lib/supabase/server':{createClient:async()=>db},'./calendar-model':load('lib/calendar-model.ts')});
 const slots=()=>mod.getAvailableSlots({trainerId:trainer,date,durationMin:60}),days=()=>mod.getAvailableDays({trainerId:trainer,from:date,to:date,durationMin:60});
 assert.deepEqual((await slots()).map(s=>s.startsAt.toISOString().slice(11,16)),['09:00','11:00']);assert.deepEqual(await days(),[day]);
 rows.public_recurring_block_skips[0].recurring_id=null;assert.equal((await slots()).length,3);
 rows.public_recurring_block_skips[0].recurring_id='a';rows.public_blocked_times.push({trainer_id:trainer,starts_at:day+'T11:00:00Z',ends_at:day+'T12:00:00Z'});assert.equal((await slots()).length,1);
 rows.public_busy_times.push({trainer_id:trainer,starts_at:day+'T09:00:00Z',ends_at:day+'T10:00:00Z'});assert.equal((await slots()).length,0);assert.deepEqual(await days(),[]);
 assert.ok(!calls.some(([table])=>table==='bookings'||table==='trainer_blocked_times'));assert.ok(!calls.some(([,cols])=>/title|notes|reason/.test(cols)));
});
