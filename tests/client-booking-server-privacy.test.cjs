const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
const errors=load('lib/errors.ts');
const original={id:'old',client_id:'self',trainer_id:'trainer',starts_at:'2090-01-02T10:00:00Z',ends_at:'2090-01-02T10:30:00Z',status:'booked'};
function fixture({profile={id:'self',role:'client',approval_status:'approved'},booking=original,bookingFailure=false,rpcError=null}={}){
 const reads=[],rpcs=[],flashes=[],created=[],series=[];
 const db={auth:{getUser:async()=>({data:{user:profile}})},from(table){const filters=[];let columns='';const q={select(value){columns=value;return q},eq(key,value){filters.push([key,value]);return q},async maybeSingle(){reads.push({table,columns,filters});return {data:booking&&filters.every(([key,value])=>booking[key]===value)?booking:null,error:bookingFailure?{message:'offline'}:null}},single:async()=>({data:{status:'confirmed'}})};return q},rpc:async(name,args)=>{rpcs.push({name,args});return {data:'old',error:rpcError}}};
 const server={'@/lib/supabase/server':{getCurrentProfile:async()=>profile,createClient:async()=>db,createAdminClient:()=>db}};
 const context=load('lib/client-booking-context.ts',server);
 const actions=load('app/app/agenda/actions.ts',{
  ...server,'@/lib/client-booking-context':context,'@/lib/credits':{createBooking:async args=>{created.push(args);if(rpcError)throw rpcError;return 'new'},createRecurringBooking:async args=>{series.push(args);if(rpcError)throw rpcError;return {ok:true,series_id:'series',booking_ids:['one'],conflicts:[],booked_count:1,requested_count:1}}},
  '@/lib/availability':{bookingNoticeError:async()=>null,rescheduleCutoffError:async()=>null},'@/lib/email-dispatch':{dispatchBookingCreated:async()=>{},dispatchRecurringBookingCreated:async()=>{},emailStudioStaff:async()=>{}},'@/lib/email':{emailTemplates:{}},'@/lib/calendar-sync':{pushBookingToCalendars:async()=>{},removeBookingFromCalendars:async()=>{}},'@/lib/flash':{setFlash:async(...args)=>flashes.push(args)},'@/lib/errors':{...errors,logError:()=>{}},'@/lib/revalidate':{revalidateBookingViews(){}},'@/lib/utils':{formatDateTime:String},'@/lib/audit':{logAudit:async()=>{}},'@/lib/authz':{pendingApprovalBlock:async()=>null},
 });
 return {context,actions,reads,rpcs,flashes,created,series};
}
test('rescheduling resolves the owned stored thirty-minute interval and ignores forged lengths',async()=>{
 const f=fixture(),context=await f.context.getClientBookingContext({trainerId:'trainer',bookingId:'old',staffDuration:'999'});assert.equal(context.durationMin,30);assert.equal(context.isStaff,false);assert(f.reads[0].filters.some(([key,value])=>key==='client_id'&&value==='self'));
 assert.deepEqual(await f.actions.rescheduleAction({oldBookingId:'old',startsAtIso:'2090-01-03T11:00:00Z',durationMin:999}),{ok:true,pending:false});assert.equal(f.rpcs[0].args.p_duration_min,30);
});
test('booking context rejects other owners, mismatched trainers, inactive/past bookings and ineligible accounts',async()=>{
 for(const options of [{booking:{...original,client_id:'other'}},{booking:{...original,status:'cancelled'}},{booking:{...original,starts_at:'2000-01-01T10:00Z',ends_at:'2000-01-01T10:30Z'}},{bookingFailure:true},{profile:null},{profile:{id:'self',role:'client',approval_status:'pending'}},{profile:{id:'self',role:'client',approval_status:'approved',access_blocked:true}},{profile:{id:'self',role:'viewer'}}]){const f=fixture(options);assert.equal(await f.context.getClientBookingContext({bookingId:'old'}),null)}
 const f=fixture();assert.equal(await f.context.getClientBookingContext({trainerId:'foreign',bookingId:'old'}),null);const denied=fixture({booking:{...original,client_id:'other'}});const result=await denied.actions.rescheduleAction({oldBookingId:'old',startsAtIso:'2090-01-03T11:00Z',durationMin:45});assert(result.error);assert.equal(denied.rpcs.length,0);
});
test('new client bookings and recurring series use server forty-five regardless of browser values',async()=>{
 const f=fixture();assert.equal((await f.context.getClientBookingContext({trainerId:'trainer',staffDuration:'30'})).durationMin,45);await f.actions.bookAction({trainerId:'trainer',startsAtIso:'2090-01-03T11:00Z',sessionType:'individual',durationMin:30});await f.actions.bookRecurringAction({trainerId:'trainer',startsAtIso:'2090-01-03T11:00Z',sessionType:'individual',sessionsCount:1,durationMin:999});assert.equal(f.created[0].durationMin,45);assert.equal(f.series[0].durationMin,45);
});
test('legacy staff availability still accepts explicit durations and general staff RPC messages remain unchanged',async()=>{
 for(const role of ['trainer','owner']){const f=fixture({profile:{id:'staff',role}});assert.equal((await f.context.getClientBookingContext({trainerId:'trainer',staffDuration:'30'})).durationMin,30);assert.equal((await f.context.getClientBookingContext({trainerId:'trainer',staffDuration:'45'})).durationMin,45)}
 assert.equal(errors.userFacingRpcError({code:'P0001',message:'Duração 30 min não permitida.'}),'Duração 30 min não permitida.');
});
test('client availability APIs use stored or server lengths and return starts only; staff still receives end timestamps',async()=>{
 for(const role of ['client','trainer'])for(const reschedule of [false,true]){
  if(role==='trainer'&&reschedule)continue;
  const f=fixture({profile:role==='client'?undefined:{id:'staff',role}}),calls=[];
  const next={'next/server':{NextResponse:Response}};
  const mocks={...next,'@/lib/client-booking-context':f.context,'@/lib/availability':{getAvailableSlots:async args=>{calls.push(args);return [{startsAt:new Date('2090-01-03T10:00Z'),endsAt:new Date('2090-01-03T10:30Z')}]},getAvailableDays:async args=>{calls.push(args);return ['2090-01-03']}}};
  const query='trainer=trainer&duration=30'+(reschedule?'&booking=old':'');const slots=await load('app/api/slots/route.ts',mocks).GET(new Request('https://leap.test/api/slots?'+query+'&date=2090-01-03'));const body=await slots.json();assert.equal(slots.status,200);assert.equal('endsAt'in body.slots[0],role==='trainer');assert.equal('durationMin'in body.slots[0],false);const days=await load('app/api/available-days/route.ts',mocks).GET(new Request('https://leap.test/api/available-days?'+query+'&from=2090-01-03&to=2090-01-03'));assert.deepEqual(await days.json(),{days:['2090-01-03']});assert(calls.every(call=>call.durationMin===(reschedule||role==='trainer'?30:45)));
 }
});
test('client-facing RPC errors and flashes never contain raw duration details',async()=>{
 for(const message of ['Duração 30 min não permitida.','Duration 45 minutes is invalid','Este horário exige 30min.']){assert.doesNotMatch(errors.clientBookingRpcError({code:'P0001',message}),/dura|30|45|min/i);for(const method of ['bookAction','bookRecurringAction','rescheduleAction']){const f=fixture({rpcError:{code:'P0001',message}});const result=await f.actions[method]({trainerId:'trainer',oldBookingId:'old',startsAtIso:'2090-01-03T11:00Z',sessionType:'individual',sessionsCount:1,durationMin:999});assert(result.error);assert.doesNotMatch(JSON.stringify({result,flashes:f.flashes}),/30|45|min(?:utos|utes)?|duração|duration/i)}}
 assert.equal(errors.clientBookingRpcError({code:'P0001',message:'Sem sessões disponíveis.'}),'Sem sessões disponíveis.');assert.equal(errors.clientBookingRpcError({code:'XX000',message:'private table duration 30'}),null);
});
