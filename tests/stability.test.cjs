const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs"),ts=require("typescript");
const {PGlite}=require(process.env.PGLITE_PATH||"@electric-sql/pglite");
test("isolation, conflict rollback, reminder retry and deduplication",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`create role anon;create role authenticated;create role service_role;
 create table leap_coaching(slot text,client_id uuid,kind text,payload jsonb);
 create table notification_preferences(user_id uuid,kind text,enabled boolean);
 create table booking_reminders(booking_id uuid,recipient_id uuid,channel text, unique(booking_id,recipient_id,channel));
 create table notifications(user_id uuid,type text,title text,body text not null,link text);
 create table moves(ok boolean);
 create function reschedule_booking_admin(uuid,timestamptz,integer,boolean,boolean,text) returns uuid language plpgsql as $$
 begin insert into public.moves values(true);
 if $3=0 then raise exception 'unexpected';end if;
 if not $5 then raise exception using errcode=case when $3=30 then 'P0098' else 'P0099' end;end if;
 return $1;end;$$;`);
 await pg.exec(fs.readFileSync("supabase/migrations/20261222133000_stability.sql","utf8"));
 const id="10000000-0000-4000-8000-000000000001";
 const move=async(m,f=false)=>(await pg.query("select leap_admin_move($1,now(),$2,true,$3,null) r",[id,m,f])).rows[0].r;
 const send=async(body)=>(await pg.query("select leap_session_reminder($1,$1,'test',$2,'/') r",[id,body])).rows[0].r;
 await pg.exec("set role anon");await assert.rejects(move(45),/permission denied/);
 await pg.exec("reset role;set role authenticated");await assert.rejects(send("x"),/permission denied/);await pg.exec("reset role");
 await pg.query("insert into notification_preferences values($1,'session_reminder',false)",[id]);
 assert.equal(await send("ignored"),false);
 await pg.exec("update notification_preferences set enabled=true");
 await assert.rejects(send(null),/null/);assert.equal(await send("x"),true);assert.equal(await send("x"),false);
 assert.deepEqual(await move(30),{conflict:"P0098"});assert.deepEqual(await move(45),{conflict:"P0099"});
 await assert.rejects(move(0),/unexpected/);assert.deepEqual(await move(45,true),{id});
 assert.equal((await pg.query("select * from moves")).rows.length,1);
 assert.equal((await pg.query("select * from notifications")).rows.length,1);
 }finally{await pg.close()}
});
test("TRIO · reminder per participant, email retry and staff once",async()=>{
 const code=ts.transpileModule(fs.readFileSync("app/api/cron/reminders/route.ts","utf8"),{compilerOptions:{module:1,target:9}}).outputText;
 const claims=new Map(),sent=new Set(),attempts=[];
 const profiles=["a","b","c","staff"].map(id=>({id,email:id}));
 const db={rpc:async(_,x)=>{const data=!sent.has(x.p_recipient);sent.add(x.p_recipient);return {data}},from(table){
 let rows=table==="trainers"?[{id:"t",profile_id:"staff"}]:table==="profiles"?profiles:[{id:"b1",starts_at:new Date().toISOString(),client_id:"a",partner_client_id:"b",partner2_client_id:"c",trainer_id:"t"}];
 return {select(){return this},in(k){if(k==="role")rows=profiles.slice(3);return this},gt(){return this},lte(){return this},then(cb){return cb({data:rows})},upsert(x){const id=x.recipient_id;this.claim=claims.has(id)?null:{id};claims.set(id,true);return this},maybeSingle(){return {data:this.claim}},delete(){return this},eq(k,id){claims.delete(id);return {}}}
 }};
 const mod={},noop=async()=>{};
 const mocks={"next/server":{NextResponse:{json:v=>v}},"@/lib/supabase/server":{createAdminClient:()=>db},"@/lib/change-requests":{remindChanges:noop},"@/lib/prospect-email":{dispatchProspectEmails:noop},"@/lib/pack-gift-voucher-email":{dispatchGiftVoucherEmails:noop},"@/lib/notifications-config":{emailAllowed:()=>true},"@/lib/utils":{formatDateTime:()=>""},"@/lib/errors":{logError:noop},"@/lib/secrets":{verifyBearer:()=>true},"@/lib/email":{emailEnabled:()=>true,emailTemplates:{sessionReminder:()=>({}),sessionReminderTrainer:()=>({})},sendEmail:async({to})=>{attempts.push(to);return {ok:to!=="b"||attempts.length>4}}}};
 new Function("exports","require",code)(mod,x=>mocks[x]);
 const run=()=>mod.GET({headers:{get:()=>""}});
 assert.equal((await run()).emailSent,3);assert.equal((await run()).emailSent,1);assert.equal((await run()).inAppSent,0);
 assert.deepEqual([...sent],["a","b","c","staff"]);assert.deepEqual(attempts,["a","b","c","staff","b"]);
});
test("DUO/TRIO · mobile sync and cron share one reminder per user, consent and original booking",async()=>{
 const pg=new PGlite(),migration=fs.readFileSync("supabase/migrations/20261222133500_partner_sync.sql","utf8");
 try{
 await pg.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
 create table leap_coaching(slot text,client_id uuid,kind text,payload jsonb);
 create table notification_preferences(user_id uuid,kind text,enabled boolean);
 create table booking_reminders(booking_id uuid,recipient_id uuid,channel text, unique(booking_id,recipient_id,channel));
 create table notifications(user_id uuid,type text,title text,body text,link text);
 create table bookings(id uuid,client_id uuid,partner_client_id uuid,partner2_client_id uuid,status text,starts_at timestamptz);
 ${migration.split('$original$')[1]};`);
 await pg.exec(fs.readFileSync("supabase/migrations/20261222133000_stability.sql","utf8"));
 await pg.exec(migration);
 const [id,a,b,c,outside]=Array.from({length:5},()=>crypto.randomUUID());
 await pg.query("insert into bookings values($1,$2,$3,$4,'confirmed',now()+interval '1 hour')",[id,a,b,c]);
 const sync=async uid=>{await pg.query("select set_config('app.uid',$1,false)",[uid]);return (await pg.query("select claim_due_session_reminders() n")).rows[0].n};
 assert.equal(await sync(outside),0);assert.equal(await sync(a),1);assert.equal(await sync(b),1);assert.equal(await sync(b),0);
 await pg.query("insert into notification_preferences values($1,'session_reminder',false)",[c]);
 assert.equal(await sync(c),0);await pg.exec("update notification_preferences set enabled=true");
 assert.equal((await pg.query("select leap_session_reminder($1,$2,'x','y','/') sent",[id,b])).rows[0].sent,false);
 assert.equal(await sync(c),1);
 assert.equal((await pg.query("select * from notifications")).rows.length,3);
 }finally{await pg.close()}
});
