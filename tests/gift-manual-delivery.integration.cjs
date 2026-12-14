const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_PATH||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const ids={buyer:'10000000-0000-4000-8000-000000000001',owner:'10000000-0000-4000-8000-000000000002',recipient:'10000000-0000-4000-8000-000000000003',other:'10000000-0000-4000-8000-000000000004',future:'10000000-0000-4000-8000-000000000005',trainer:'20000000-0000-4000-8000-000000000001',pack:'30000000-0000-4000-8000-000000000001'};
const migration=fs.readFileSync('supabase/migrations/20261214153831_gift_manual_delivery_voucher_outbox.sql','utf8');
async function rpc(db,sql,params=[]){await db.exec('set role service_role');try{return(await db.query(sql,params)).rows;}finally{await db.exec('reset role');}}
async function create(db,{email='recipient@example.test',phone='912345678'}={}){return(await rpc(db,'select leap_create_pack_gift($1,$2,$3,$4,$5,$6,$7,$8) id',[ids.buyer,ids.pack,'manual_mbway','Recipient',email,phone,'Uma surpresa',crypto.randomUUID()]))[0].id;}
async function confirm(db,id){await rpc(db,"select leap_decide_pack_gift($1,$2,'confirm')",[id,ids.owner]);}
async function deliver(db,id,buyer=ids.buyer){await rpc(db,'select leap_deliver_pack_gift($1,$2)',[id,buyer]);}
async function row(db,id){return(await db.query('select p.client_id,p.status,p.sessions_total,p.sessions_remaining,p.amount_cents,g.manual_delivery,g.delivered_at,g.claimed_at from purchases p join leap_pack_gifts g on g.purchase_id=p.id where p.id=$1',[id])).rows[0];}
async function claims(db,id=null){return rpc(db,'select * from leap_claim_pack_gift_vouchers($1,20)',[id]);}
async function finish(db,id,token,sent,provider=null,error=null){return(await rpc(db,'select leap_finish_pack_gift_voucher($1,$2,$3,$4,$5) ok',[id,token,sent,provider,error]))[0].ok;}
async function count(db,table,where='',params=[]){return(await db.query(`select count(*)::integer n from ${table} ${where}`,params)).rows[0].n;}
async function fixture(){
 const db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create type payment_method as enum('manual_mbway','manual_revolut');create type session_type as enum('individual','dupla','tripla');
 create type purchase_status as enum('pending_payment','awaiting_confirmation','confirmed','rejected','cancelled');
 create type payment_status as enum('pending','paid','failed','refunded');create type payment_gateway as enum('manual','ifthenpay');
 create table profiles(id uuid primary key,full_name text,phone text,role text,approval_status text default 'approved',access_blocked boolean default false,banned boolean default false);
 create table trainers(id uuid primary key,profile_id uuid,active boolean,slug text);
 create table trainer_settings(trainer_id uuid,default_pack_validity_days integer);
 create table packs(id uuid primary key,trainer_id uuid,name text,session_type session_type,sessions integer,price_cents integer,validity_days integer,active boolean,is_single_session boolean not null default false);
 create table purchases(id uuid primary key default gen_random_uuid(),client_id uuid not null references profiles(id),trainer_id uuid,pack_id uuid,pack_snapshot jsonb not null,session_type session_type not null,sessions_total integer not null check(sessions_total>0),sessions_remaining integer not null check(sessions_remaining>=0),amount_cents integer not null,status purchase_status not null,payment_method payment_method not null,expires_at timestamptz,confirmed_at timestamptz,confirmed_by uuid,rejection_reason text,created_at timestamptz default now());
 create table payments(id uuid default gen_random_uuid(),purchase_id uuid references purchases(id),method payment_method not null,amount_cents integer not null,status payment_status not null,gateway payment_gateway not null,paid_at timestamptz);
 create table credit_transactions(purchase_id uuid references purchases(id),delta integer,reason text,created_by uuid,notes text);
 create table notifications(user_id uuid not null references profiles(id),type text not null,title text not null,body text,link text);
 `);
 for(const name of ['20261203144805_gift_training_packs.sql','20261214142837_gift_only_pack_catalogue.sql'])await db.exec(fs.readFileSync(`supabase/migrations/${name}`,'utf8'));
 await db.exec(`grant usage on schema public,auth to service_role;grant all on all tables in schema public to service_role;
 insert into auth.users values('${ids.buyer}','buyer@example.test',now()),('${ids.owner}','owner@example.test',now()),('${ids.recipient}','recipient@example.test',now()),('${ids.other}','other@example.test',now());
 insert into profiles(id,full_name,phone,role) values('${ids.buyer}','Buyer','910000001','client'),('${ids.owner}','Owner','910000002','owner'),('${ids.recipient}','Recipient','912345678','client'),('${ids.other}','Other','910000004','client');
 insert into trainers values('${ids.trainer}','${ids.owner}',true,'fixture');insert into trainer_settings values('${ids.trainer}',30);
 insert into packs(id,trainer_id,name,session_type,sessions,price_cents,active,gift_only) values('${ids.pack}','${ids.trainer}','2 sessões','dupla',2,7250,true,true);`);
 const legacyPending=await create(db);const legacyConfirmed=await create(db,{email:'future@example.test'});await confirm(db,legacyConfirmed);
 const before={purchases:(await db.query('select * from purchases order by id')).rows,notifications:(await db.query('select * from notifications order by title,user_id')).rows,credits:await count(db,'credit_transactions')};
 await db.exec(migration);return {db,legacyPending,legacyConfirmed,before};
}
function check(name,run){test(name,async()=>{const f=await fixture();try{await run(f);}finally{await f.db.close();}});}

check('installation preserves legacy gifts, balances and notifications without backfilling email jobs',async({db,legacyPending,legacyConfirmed,before})=>{
 assert.deepEqual((await db.query('select * from purchases order by id')).rows,before.purchases);
 assert.deepEqual((await db.query('select * from notifications order by title,user_id')).rows,before.notifications);
 assert.equal(await count(db,'credit_transactions'),before.credits);assert.equal(await count(db,'leap_pack_gift_vouchers'),0);
 assert.equal((await row(db,legacyPending)).manual_delivery,false);assert.equal((await row(db,legacyConfirmed)).manual_delivery,false);
 await confirm(db,legacyConfirmed);assert.equal(await count(db,'leap_pack_gift_vouchers'),0,'repeat legacy confirmation is not a backfill');
});

check('manual gifts stay secret after payment and only the buyer release assigns sessions once',async({db})=>{
 const id=await create(db);assert.equal((await row(db,id)).manual_delivery,true);
 await assert.rejects(deliver(db,id),/pagamento confirmado/);
 const recipientNotes=await count(db,'notifications','where user_id=$1',[ids.recipient]);
 await confirm(db,id);await confirm(db,id);
 assert.equal((await row(db,id)).client_id,null);assert.equal(await count(db,'leap_pack_gift_vouchers','where purchase_id=$1',[id]),1);
 assert.equal(await count(db,'credit_transactions','where purchase_id=$1',[id]),1);
 assert.equal((await rpc(db,'select leap_claim_pack_gifts_for_client($1) n',[ids.recipient]))[0].n,0);
 await db.query('update profiles set phone=phone where id=$1',[ids.recipient]);
 assert.equal((await row(db,id)).client_id,null);assert.equal(await count(db,'notifications','where user_id=$1',[ids.recipient]),recipientNotes);
 await deliver(db,id);const delivered=await row(db,id);
 assert.equal(delivered.client_id,ids.recipient);assert(delivered.delivered_at);assert(delivered.claimed_at);
 assert.equal(delivered.sessions_total,2);assert.equal(delivered.sessions_remaining,2);assert.equal(delivered.amount_cents,6525);
 await deliver(db,id);assert.deepEqual(await row(db,id),delivered);
 assert.equal(await count(db,'notifications','where user_id=$1',[ids.recipient]),recipientNotes+1);
 assert.equal(await count(db,'credit_transactions','where purchase_id=$1',[id]),1);
});

check('release rejects other buyers, staff, pending, blocked and banned accounts and cancelled payments',async({db})=>{
 const id=await create(db);await confirm(db,id);
 await assert.rejects(deliver(db,id,ids.other),/indisponível/);await assert.rejects(deliver(db,id,ids.owner),/Acesso restrito/);
 for(const change of ["approval_status='pending'","access_blocked=true","banned=true"]){
  await db.exec(`update profiles set ${change} where id='${ids.buyer}'`);await assert.rejects(deliver(db,id),/Acesso restrito/);
  await db.exec(`update profiles set approval_status='approved',access_blocked=false,banned=false where id='${ids.buyer}'`);
 }
 assert.equal((await row(db,id)).delivered_at,null);await rpc(db,"select leap_decide_pack_gift($1,$2,'cancel')",[id,ids.owner]);
 await assert.rejects(deliver(db,id),/pagamento confirmado/);assert.equal((await row(db,id)).delivered_at,null);
 assert.deepEqual(await claims(db,id),[],'cancelled payment cannot dispatch its voucher');
});

check('legacy automatic gifts still claim while a released gift can wait for a future matching account',async({db,legacyPending,legacyConfirmed})=>{
 await confirm(db,legacyPending);assert.equal((await row(db,legacyPending)).client_id,ids.recipient);
 assert.equal(await count(db,'leap_pack_gift_vouchers','where purchase_id=$1',[legacyPending]),1,'a future legacy confirmation queues its buyer voucher');
 await assert.rejects(deliver(db,legacyPending),/entrega automático/);
 const manual=await create(db,{email:'future@example.test'});await confirm(db,manual);await deliver(db,manual);
 assert.equal((await row(db,manual)).client_id,null);
 await db.exec(`insert into auth.users values('${ids.future}','future@example.test',now());insert into profiles(id,phone,role)values('${ids.future}','912345678','client')`);
 assert.equal((await rpc(db,'select leap_claim_pack_gifts_for_client($1) n',[ids.future]))[0].n,2);
 assert.equal((await row(db,manual)).client_id,ids.future);assert.equal((await row(db,legacyConfirmed)).client_id,ids.future);
});

check('paid legacy voucher is queued only by explicit authorized staff request, without delivery or accounting changes',async({db,legacyPending,legacyConfirmed})=>{
 const before=await row(db,legacyConfirmed);const credits=await count(db,'credit_transactions');const notifications=await count(db,'notifications');
 const request=async(id,actor)=>(await rpc(db,'select leap_request_pack_gift_voucher($1,$2) state',[id,actor]))[0].state;
 assert.equal(await count(db,'leap_pack_gift_vouchers'),0);
 await assert.rejects(request(legacyConfirmed,ids.buyer),/Acesso restrito/);
 await assert.rejects(request(legacyConfirmed,ids.other),/Acesso restrito/);
 await assert.rejects(request(legacyPending,ids.owner),/confirmar o pagamento/);
 await db.query('update profiles set access_blocked=true where id=$1',[ids.owner]);await assert.rejects(request(legacyConfirmed,ids.owner),/Acesso restrito/);
 await db.query('update profiles set access_blocked=false where id=$1',[ids.owner]);
 assert.equal(await request(legacyConfirmed,ids.owner),'pending');assert.equal(await request(legacyConfirmed,ids.owner),'pending');
 assert.equal(await count(db,'leap_pack_gift_vouchers'),1);
 const [lease]=await claims(db,legacyConfirmed);assert(lease,'legacy confirmed gifts are dispatchable');
 assert.equal(await request(legacyConfirmed,ids.owner),'sending','request does not overwrite active lease');
 assert.equal(await finish(db,legacyConfirmed,lease.lease_token,true,'provider-legacy'),true);
 assert.equal(await request(legacyConfirmed,ids.owner),'sent','request does not resend a confirmed receipt');
 assert.deepEqual(await claims(db,legacyConfirmed),[]);
 assert.deepEqual(await row(db,legacyConfirmed),before);assert.equal(await count(db,'credit_transactions'),credits);assert.equal(await count(db,'notifications'),notifications);
});

check('voucher requests allow only the assigned trainer, and reject foreign trainers and unpaid or cancelled gifts',async({db,legacyConfirmed})=>{
 await db.query("update profiles set role='trainer' where id=$1",[ids.other]);
 const request=async(id,actor)=>(await rpc(db,'select leap_request_pack_gift_voucher($1,$2) state',[id,actor]))[0].state;
 await assert.rejects(request(legacyConfirmed,ids.other),/Acesso restrito/);
 await db.query('update trainers set profile_id=$1 where id=$2',[ids.other,ids.trainer]);
 assert.equal(await request(legacyConfirmed,ids.other),'pending');
 await db.query('update profiles set banned=true where id=$1',[ids.other]);await assert.rejects(request(legacyConfirmed,ids.other),/Acesso restrito/);
 await db.query('update profiles set banned=false where id=$1',[ids.other]);
 const pending=await create(db);await assert.rejects(request(pending,ids.other),/confirmar o pagamento/);
 await confirm(db,pending);await rpc(db,"select leap_decide_pack_gift($1,$2,'cancel')",[pending,ids.owner]);
 await assert.rejects(request(pending,ids.other),/confirmar o pagamento/);
});

check('staff contact corrections cannot reveal a paid manual gift before buyer release',async({db})=>{
 const id=await create(db,{email:'future@example.test'});await confirm(db,id);
 await rpc(db,'select leap_update_pack_gift_recipient($1,$2,$3,$4,$5)',[id,ids.owner,'Recipient','recipient@example.test','912345678']);
 assert.equal((await row(db,id)).client_id,null);assert.equal((await row(db,id)).delivered_at,null);
 await deliver(db,id);assert.equal((await row(db,id)).client_id,ids.recipient);
});

check('voucher lease prevents parallel sends, requires provider acknowledgement and retries with backoff',async({db})=>{
 const id=await create(db);await confirm(db,id);const [lease]=await claims(db,id);assert.equal(lease.attempts,1);
 assert.deepEqual(await claims(db,id),[]);assert.equal(await finish(db,id,crypto.randomUUID(),true,'provider-1'),false);
 await assert.rejects(finish(db,id,lease.lease_token,true),/identificador/);
 assert.equal(await finish(db,id,lease.lease_token,false,null,'provider_timeout'),true);assert.deepEqual(await claims(db,id),[]);
 await db.query("update leap_pack_gift_vouchers set lease_at=now()-interval '11 minutes' where purchase_id=$1",[id]);
 const [retry]=await claims(db,id);assert.equal(retry.attempts,2);assert.notEqual(retry.lease_token,lease.lease_token);
 assert.equal(await finish(db,id,lease.lease_token,true,'stale-provider'),false);
 assert.equal(await finish(db,id,retry.lease_token,true,'provider-2'),true);assert.deepEqual(await claims(db,id),[]);
 const sent=(await db.query('select * from leap_pack_gift_vouchers where purchase_id=$1',[id])).rows[0];
 assert.equal(sent.state,'sent');assert.equal(sent.provider_message_id,'provider-2');assert(sent.sent_at);assert.equal(sent.lease_token,null);
});

check('expired unknown sends get a new lease but stop safely after five attempts or the provider window',async({db})=>{
 const id=await create(db);await confirm(db,id);const [lease]=await claims(db,id);
 await db.query("update leap_pack_gift_vouchers set lease_at=now()-interval '11 minutes' where purchase_id=$1",[id]);
 const [retry]=await claims(db,id);assert.equal(retry.attempts,2);assert.notEqual(retry.lease_token,lease.lease_token);
 await db.query("update leap_pack_gift_vouchers set lease_at=now()-interval '11 minutes',attempts=5 where purchase_id=$1",[id]);
 assert.deepEqual(await claims(db,id),[]);assert.equal((await db.query('select state from leap_pack_gift_vouchers where purchase_id=$1',[id])).rows[0].state,'pending');
 const older=await create(db);await confirm(db,older);await claims(db,older);
 await db.query("update leap_pack_gift_vouchers set lease_at=now()-interval '11 minutes',first_attempt_at=now()-interval '24 hours' where purchase_id=$1",[older]);
 assert.deepEqual(await claims(db,older),[]);assert.equal((await db.query('select last_error_code from leap_pack_gift_vouchers where purchase_id=$1',[older])).rows[0].last_error_code,'retry_window_expired');
});

check('voucher table and new RPCs are private, with no contact fields or PDF stored',async({db})=>{
 for(const role of ['anon','authenticated']){
  assert.equal((await db.query("select has_table_privilege($1,'leap_pack_gift_vouchers','select') ok",[role])).rows[0].ok,false);
  for(const fn of ['leap_deliver_pack_gift(uuid,uuid)','leap_request_pack_gift_voucher(uuid,uuid)','leap_claim_pack_gift_vouchers(uuid,integer)','leap_finish_pack_gift_voucher(uuid,uuid,boolean,text,text)'])assert.equal((await db.query("select has_function_privilege($1,$2,'execute') ok",[role,fn])).rows[0].ok,false);
 }
 assert.equal((await db.query("select has_table_privilege('service_role','auth.users','select') ok")).rows[0].ok,false);
 assert.equal((await db.query("select relrowsecurity from pg_class where relname='leap_pack_gift_vouchers'")).rows[0].relrowsecurity,true);
 const columns=(await db.query("select column_name from information_schema.columns where table_name='leap_pack_gift_vouchers'")).rows.map(r=>r.column_name);
 assert(!columns.some(c=>/email|phone|recipient|pdf|blob/.test(c)));
});
