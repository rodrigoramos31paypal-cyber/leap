const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_PATH||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const ids={client:'10000000-0000-4000-8000-000000000001',staff:'10000000-0000-4000-8000-000000000002',other:'10000000-0000-4000-8000-000000000003',trainer:'20000000-0000-4000-8000-000000000001',booking:'30000000-0000-4000-8000-000000000001',purchase:'40000000-0000-4000-8000-000000000001'};
const original=fs.readFileSync('tests/fixtures/client-reschedule-before-privacy.sql','utf8');
const migration=fs.readFileSync('supabase/migrations/20261214160150_preserve_client_reschedule_interval.sql','utf8');
async function fixture({apply=true,seconds=1800}={}){
 const db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create type booking_status as enum('booked','confirmed','cancelled');
 create table profiles(id uuid primary key,full_name text,role text);
 create table trainers(id uuid primary key,profile_id uuid);
 create table trainer_settings(trainer_id uuid primary key,slot_durations_min integer[],reschedule_cutoff_hours integer,auto_confirm_bookings boolean);
 create table purchases(id uuid primary key,sessions_remaining integer,amount_cents integer);
 create table bookings(id uuid primary key,client_id uuid,trainer_id uuid,purchase_id uuid,starts_at timestamptz not null,ends_at timestamptz not null,status booking_status,credit_charged boolean,confirmed_at timestamptz,confirmed_by uuid,partner_client_id uuid,check(ends_at>starts_at));
 create table trainer_blocked_times(trainer_id uuid,starts_at timestamptz,ends_at timestamptz);
 create table reserved_slots(trainer_id uuid,client_id uuid,starts_at timestamptz,ends_at timestamptz);
 create table credit_transactions(purchase_id uuid,booking_id uuid,delta integer,reason text);
 create table notifications(user_id uuid,type text,title text,body text,link text);
 create table leap_chat_messages(id uuid primary key,staff_id uuid,rescheduled_from timestamptz,body text);
 create function is_admin() returns boolean language sql stable as $$select exists(select 1 from profiles where id=auth.uid() and role in ('owner','trainer'))$$;
 create function _trainer_is_accessible(p_trainer uuid) returns boolean language sql stable as $$select exists(select 1 from trainers where id=p_trainer and profile_id=auth.uid())$$;
 create function is_reserved_slot_blocked(p_trainer uuid,p_client uuid,p_start timestamptz,p_end timestamptz) returns boolean language sql stable as $$select exists(select 1 from reserved_slots r where r.trainer_id=p_trainer and r.client_id<>p_client and tstzrange(r.starts_at,r.ends_at,'[)')&&tstzrange(p_start,p_end,'[)'))$$;
 create function leap_send_chat_message(p_id uuid,p_client uuid,p_staff uuid,p_sender uuid,p_body text,p_booking uuid,p_when timestamptz) returns void language sql as $$insert into leap_chat_messages(id,staff_id,body) values(p_id,p_staff,p_body)$$;
 create function reschedule_booking_admin(p_booking uuid,p_start timestamptz,p_duration integer,p_notify boolean default true,p_force boolean default false) returns integer language sql as $$select p_duration$$;
 insert into profiles values('${ids.client}','Client','client'),('${ids.staff}','Staff','owner'),('${ids.other}','Other','client');
 insert into trainers values('${ids.trainer}','${ids.staff}');
 insert into trainer_settings values('${ids.trainer}',array[45],0,true);
 insert into purchases values('${ids.purchase}',7,20000);
 insert into bookings(id,client_id,trainer_id,purchase_id,starts_at,ends_at,status,credit_charged,confirmed_at,confirmed_by,partner_client_id)
 values('${ids.booking}','${ids.client}','${ids.trainer}','${ids.purchase}',date_trunc('day',now())+interval '10 days 14 hours',date_trunc('day',now())+interval '10 days 14 hours'+make_interval(secs=>${seconds}),'confirmed',true,now(),'${ids.staff}','${ids.other}');
 insert into credit_transactions values('${ids.purchase}','${ids.booking}',-1,'booking_deduction');
 `);
 await db.exec(original);await db.exec('revoke all on function reschedule_booking(uuid,timestamptz,integer) from public,anon;grant execute on function reschedule_booking(uuid,timestamptz,integer) to authenticated;');
 const adminBefore=(await db.query("select pg_get_functiondef('reschedule_booking_admin(uuid,timestamptz,integer,boolean,boolean)'::regprocedure) definition")).rows[0].definition;
 const old=(await db.query('select * from bookings where id=$1',[ids.booking])).rows[0];
 const target=(await db.query("select (starts_at-interval '45 minutes')::text target from bookings where id=$1",[ids.booking])).rows[0].target;
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids.client]);
 if(apply)await db.exec(migration);
 return {db,old,target,adminBefore};
}
function check(name,run,options){test(name,async()=>{const f=await fixture(options);try{await run(f);}finally{await f.db.close();}});}
async function move(db,target,duration=30){return(await db.query('select reschedule_booking($1,$2,$3) id',[ids.booking,target,duration])).rows[0].id;}
async function booking(db){return(await db.query('select * from bookings where id=$1',[ids.booking])).rows[0];}
async function accounting(db){return{purchases:(await db.query('select * from purchases')).rows,credits:(await db.query('select * from credit_transactions')).rows};}

check('reproduces the old thirty-minute rejection against the current forty-five-minute setting, then fixes it',async({db,old,target})=>{
 await assert.rejects(move(db,target),/Duração 30 min não permitida/);
 assert.deepEqual(await booking(db),old);await db.exec(migration);
 assert.equal(await move(db,target),ids.booking);
 const changed=await booking(db);assert.equal(new Date(changed.ends_at)-new Date(changed.starts_at),1800000);
 assert.equal(new Date(changed.starts_at).getTime(),new Date(target).getTime());
 assert.deepEqual((await db.query('select slot_durations_min from trainer_settings')).rows[0].slot_durations_min,[45]);
},{apply:false});

check('the exact original interval is retained and a manipulated duration is ignored',async({db,target})=>{
 for(const duration of [45,600,0,-1,null]){
  assert.equal(await move(db,target,duration),ids.booking);
  const changed=await booking(db);assert.equal(new Date(changed.ends_at)-new Date(changed.starts_at),1830000);
 }
},{seconds:1830});

check('moving a booking preserves its purchase, partner and charged credit without any ledger mutation',async({db,old,target})=>{
 const before=await accounting(db);await move(db,target,999);
 const changed=await booking(db);for(const field of ['id','client_id','trainer_id','purchase_id','partner_client_id','credit_charged'])assert.equal(changed[field],old[field]);
 assert.deepEqual(await accounting(db),before);
 assert.deepEqual((await db.query('select rescheduled_from from leap_chat_messages')).rows[0].rescheduled_from,old.starts_at);
});

check('real interval collisions are still rejected, even when a caller asks for a shorter interval',async({db,old,target})=>{
 await db.query("insert into bookings(id,client_id,trainer_id,starts_at,ends_at,status) values($1,$2,$3,$4::timestamptz+interval '20 minutes',$4::timestamptz+interval '40 minutes','confirmed')",[crypto.randomUUID(),ids.other,ids.trainer,target]);
 const before=await accounting(db);await assert.rejects(move(db,target,5),/Já existe uma marcação/);
 assert.deepEqual(await booking(db),old);assert.deepEqual(await accounting(db),before);
});

check('blocked and reserved intervals keep protecting the original booking duration',async({db,old,target})=>{
 await db.query("insert into trainer_blocked_times values($1,$2::timestamptz+interval '20 minutes',$2::timestamptz+interval '25 minutes')",[ids.trainer,target]);
 await assert.rejects(move(db,target,5),/bloqueado/);assert.deepEqual(await booking(db),old);
 await db.exec('delete from trainer_blocked_times');
 await db.query("insert into reserved_slots values($1,$2,$3::timestamptz+interval '20 minutes',$3::timestamptz+interval '25 minutes')",[ids.trainer,ids.other,target]);
 await assert.rejects(move(db,target,5),/reservado para outro cliente/);assert.deepEqual(await booking(db),old);
});

check('reschedule cutoff, future-only and ownership checks are preserved',async({db,old,target})=>{
 const before=await accounting(db);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids.other]);await assert.rejects(move(db,target),/access denied/);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids.client]);await assert.rejects(move(db,'2000-01-01T10:00:00Z'),/no futuro/);
 await db.exec("update trainer_settings set reschedule_cutoff_hours=1000");await assert.rejects(move(db,target),/faltam menos/);
 assert.deepEqual(await booking(db),old);assert.deepEqual(await accounting(db),before);
});

check('admin RPC behavior and existing client/anonymous execution permissions remain unchanged',async({db,adminBefore,target})=>{
 assert.equal((await db.query("select pg_get_functiondef('reschedule_booking_admin(uuid,timestamptz,integer,boolean,boolean)'::regprocedure) definition")).rows[0].definition,adminBefore);
 assert.equal((await db.query('select reschedule_booking_admin($1,$2,45,true,false) minutes',[ids.booking,target])).rows[0].minutes,45);
 assert.equal((await db.query("select has_function_privilege('authenticated','reschedule_booking(uuid,timestamptz,integer)','execute') allowed")).rows[0].allowed,true);
 assert.equal((await db.query("select has_function_privilege('anon','reschedule_booking(uuid,timestamptz,integer)','execute') allowed")).rows[0].allowed,false);
});
