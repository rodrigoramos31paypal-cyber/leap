// Run with PGLITE_PATH pointing to a separately installed @electric-sql/pglite.
// Every table, account, payment and notification below lives in local WASM memory.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require(process.env.PGLITE_PATH);
const ids={buyer:'10000000-0000-4000-8000-000000000001',owner:'10000000-0000-4000-8000-000000000002',recipient:'10000000-0000-4000-8000-000000000003',trainer:'20000000-0000-4000-8000-000000000001',pack:'30000000-0000-4000-8000-000000000001',outsider:'10000000-0000-4000-8000-000000000004'};
(async()=>{const db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create type public.payment_method as enum('manual_mbway','manual_revolut');
 create table public.profiles(id uuid primary key,full_name text,phone text,role text,approval_status text default 'approved',access_blocked boolean default false,banned boolean default false);
 create table public.trainers(id uuid primary key,profile_id uuid,active boolean,slug text);
 create table public.trainer_settings(trainer_id uuid,default_pack_validity_days integer);
 create table public.packs(id uuid primary key,trainer_id uuid,name text,session_type text,sessions integer,price_cents integer,validity_days integer,active boolean);
 create table public.purchases(id uuid primary key default gen_random_uuid(),client_id uuid not null references public.profiles(id),trainer_id uuid,pack_id uuid,pack_snapshot jsonb,session_type text,sessions_total integer,sessions_remaining integer,amount_cents integer,status text,payment_method public.payment_method,expires_at timestamptz,confirmed_at timestamptz,confirmed_by uuid,rejection_reason text,created_at timestamptz default now());
 create table public.payments(id uuid default gen_random_uuid(),purchase_id uuid references public.purchases(id),method public.payment_method,amount_cents integer,status text,gateway text,paid_at timestamptz);
 create table public.credit_transactions(purchase_id uuid references public.purchases(id),delta integer,reason text,created_by uuid,notes text);
 create table public.notifications(user_id uuid not null,type text,title text,body text,link text);
 `);
 const migration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_gift_training_packs.sql'));
 await db.exec(fs.readFileSync(path.join('supabase/migrations',migration),'utf8'));
 await db.exec('grant usage on schema public,auth to service_role;grant all on all tables in schema public to service_role;');
 const originalQuery=db.query.bind(db);
 db.query=async(sql,params)=>{
  if(!/^select leap_(create_pack_gift|decide_pack_gift|update_pack_gift_recipient|claim_pack_gifts_for_client)\(/.test(sql))return originalQuery(sql,params);
  await db.exec('set role service_role');
  try{return await originalQuery(sql,params);}finally{await db.exec('reset role');}
 };
 await db.exec(`insert into auth.users values('${ids.buyer}','buyer@example.test',now()),('${ids.owner}','owner@example.test',now());
 insert into profiles(id,full_name,phone,role)values('${ids.buyer}','Buyer','910000001','client'),('${ids.owner}','Owner','910000002','owner'),('${ids.outsider}','Other trainer','910000004','trainer');
 insert into trainers values('${ids.trainer}','${ids.owner}',true,'fixture');
 insert into trainer_settings values('${ids.trainer}',30);
 insert into packs values('${ids.pack}','${ids.trainer}','8 sessões','individual',8,14500,null,true);`);
 async function one(sql,params=[]){return(await db.query(sql,params)).rows[0];}
 assert.equal((await one("select has_table_privilege('service_role','auth.users','select') allowed")).allowed,false,'service tests must not have broad auth-table access');
 let number=0;
 async function create(email='recipient@example.test',phone='912345678'){
  const request=`40000000-0000-4000-8000-${String(++number).padStart(12,'0')}`;
  const args=[ids.buyer,ids.pack,'manual_mbway','Recipient',email,phone,'Uma oferta para ti',request];
  const row=await one('select leap_create_pack_gift($1,$2,$3,$4,$5,$6,$7,$8) id',args);
  assert.equal((await one('select leap_create_pack_gift($1,$2,$3,$4,$5,$6,$7,$8) id',args)).id,row.id,'retry must not create another purchase');return row.id;
 }
 const gift=await create('RECIPIENT@example.test','+351 912 345 678');
 assert.deepEqual(await one('select client_id,status,amount_cents from purchases where id=$1',[gift]),{client_id:null,status:'awaiting_confirmation',amount_cents:13050});
 assert.equal((await one('select count(*)::integer n from credit_transactions')).n,0,'unpaid gift grants no credits');
 assert.equal((await one('select amount_cents from payments where purchase_id=$1',[gift])).amount_cents,13050,'payment uses discounted total');
 assert.equal((await one('select pack_snapshot from purchases where id=$1',[gift])).pack_snapshot.original_price_cents,14500);
 await assert.rejects(create('buyer@example.test','910000001'),/outra pessoa/);
 await db.query('select leap_decide_pack_gift($1,$2,$3)',[gift,ids.owner,'confirm']);
 await db.query('select leap_decide_pack_gift($1,$2,$3)',[gift,ids.owner,'confirm']);
 assert.equal((await one('select count(*)::integer n from credit_transactions where purchase_id=$1',[gift])).n,1,'confirmation idempotent');
 assert.equal((await one('select coalesce(sum(amount_cents),0)::integer amount from purchases where status=\'confirmed\'')).amount,13050,'revenue recorded before recipient account exists');
 assert.equal((await one('select coalesce(sum(sessions_remaining),0)::integer n from purchases where client_id=$1 and status=\'confirmed\'',[ids.buyer])).n,0,'buyer never receives offered credits');
 await db.exec(`insert into auth.users values('${ids.recipient}','recipient@example.test',null);insert into profiles(id,full_name,phone,role,approval_status) values('${ids.recipient}','Recipient','912345678','client','pending');`);
 assert.equal((await one('select leap_claim_pack_gifts_for_client($1) n',[ids.recipient])).n,0,'unverified and unapproved cannot claim');
 await db.query('update auth.users set email_confirmed_at=now() where id=$1',[ids.recipient]);
 assert.equal((await one('select leap_claim_pack_gifts_for_client($1) n',[ids.recipient])).n,0,'verification does not bypass approval');
 await db.query('update profiles set phone=$1 where id=$2',['999999999',ids.recipient]);
 await db.query('update profiles set approval_status=\'approved\' where id=$1',[ids.recipient]);
 assert.equal((await one('select client_id from purchases where id=$1',[gift])).client_id,null,'wrong phone cannot claim');
 await db.query('update profiles set phone=$1 where id=$2',['00351 912 345 678',ids.recipient]);
 assert.equal((await one('select client_id from purchases where id=$1',[gift])).client_id,ids.recipient,'verified matching recipient claims through contact trigger');
 assert.equal((await one('select leap_claim_pack_gifts_for_client($1) n',[ids.recipient])).n,0,'claim retry grants no duplicate sessions');
 assert.equal((await one('select sessions_remaining from purchases where id=$1',[gift])).sessions_remaining,8);
 assert.equal((await one('select count(*)::integer n from purchases')).n,1,'claim transfers same purchase, never duplicates revenue');
 assert((await one('select expires_at>now() expires from purchases where id=$1',[gift])).expires,'validity starts on delivery');
 assert.equal((await one('select count(*)::integer n from notifications where user_id=$1',[ids.recipient])).n,1,'one recipient notification');
 const second=await create();await db.query('select leap_decide_pack_gift($1,$2,$3)',[second,ids.owner,'confirm']);
 assert.equal((await one('select client_id from purchases where id=$1',[second])).client_id,ids.recipient,'existing verified recipient gets confirmed gift automatically');
 const rejected=await create('other@example.test');await db.query('select leap_decide_pack_gift($1,$2,$3)',[rejected,ids.owner,'reject']);
 assert.equal((await one('select status from payments where purchase_id=$1',[rejected])).status,'failed');
 assert.equal((await one('select count(*)::integer n from credit_transactions where purchase_id=$1',[rejected])).n,0);
 const cancelled=await create('not-registered@example.test');await db.query('select leap_decide_pack_gift($1,$2,$3)',[cancelled,ids.owner,'confirm']);await db.query('select leap_decide_pack_gift($1,$2,$3)',[cancelled,ids.owner,'cancel']);
 assert.equal((await one('select sum(delta)::integer n from credit_transactions where purchase_id=$1',[cancelled])).n,0,'refund balances ledger');
 assert.equal((await one('select status from payments where purchase_id=$1',[cancelled])).status,'refunded');
 const corrected=await create('typo@example.test');await db.query('select leap_decide_pack_gift($1,$2,$3)',[corrected,ids.owner,'confirm']);await db.query('select leap_update_pack_gift_recipient($1,$2,$3,$4,$5)',[corrected,ids.owner,'Recipient','recipient@example.test','912345678']);
 assert.equal((await one('select client_id from purchases where id=$1',[corrected])).client_id,ids.recipient,'correcting an unclaimed paid gift delivers to matching account');
 await assert.rejects(db.query('select leap_update_pack_gift_recipient($1,$2,$3,$4,$5)',[corrected,ids.owner,'Other','other@example.test','999999999']),/entregues/);
 const denied=await create('unknown@example.test');await assert.rejects(db.query('select leap_decide_pack_gift($1,$2,$3)',[denied,ids.outsider,'confirm']),/Acesso restrito/);
 assert.equal((await one("select has_function_privilege('authenticated','public.leap_create_pack_gift(uuid,uuid,public.payment_method,text,text,text,text,uuid)','execute') allowed")).allowed,false);
 assert.equal((await one("select has_function_privilege('anon','public.claim_my_pack_gifts()','execute') allowed")).allowed,false);
 assert.equal((await one("select has_table_privilege('authenticated','public.leap_pack_gifts','select') allowed")).allowed,false);
 console.log('PASS: unpaid/paid gifts, idempotency, exact revenue, no buyer credits, verified email + phone, approval, existing/new accounts, claim, validity, rejection, refund, contact correction, scope and private grants');
 await db.close();
})().catch(error=>{console.error(error);process.exit(1)});
