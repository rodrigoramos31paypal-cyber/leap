const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {PGlite} = require(process.env.PGLITE_PATH || "/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite");
const {randomUUID} = require("node:crypto");
const buyer=randomUUID(), other=randomUUID(), owner=randomUUID(), manual=randomUUID();

test("Pagamentos unificados · controlo de acesso, pesquisa, notificações e receita",async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const query=async(q,args)=>(await db.query(q,args)).rows;
  const val=async(q,args)=>(await query(q,args))[0].v;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;
    create type payment_method as enum('manual_mbway','manual_revolut','manual_cash');
    create table profiles(id uuid primary key, role text, approval_status text default 'approved',
      access_blocked boolean default false, banned boolean default false);
    create table notifications(user_id uuid, type text, title text, body text, link text);
    grant select on profiles to authenticated;
    grant select,update on profiles to service_role;
    grant select,insert on notifications to service_role;
    insert into profiles(id,role) values
      ('${buyer}','client'),('${other}','client'),('${manual}','client'),('${owner}','owner');
  `);
  const migrate=name=>db.exec(fs.readFileSync("supabase/migrations/"+name,"utf8"));
  await migrate("20261218153826_client_nutrition_access.sql");
  await migrate("20261218165031_nutrition_stripe_checkout.sql");
  const file="20261219130000_owner_payments.sql";
  const trainer=randomUUID();
  await db.exec(`
    alter table profiles add column full_name text, add column email text, add column phone text;
    update profiles set full_name='Teste' where id='${buyer}';
    create table purchases(id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
      client_id uuid,gift_buyer_id uuid,status text,pack_snapshot jsonb,amount_cents int,payment_method text,trainer_id uuid);
    grant select on purchases to service_role;
    insert into purchases(client_id,gift_buyer_id,status,pack_snapshot,trainer_id) values
      ('${buyer}',null,'pending_payment','{}','${trainer}'),
      (null,'${buyer}','awaiting_confirmation','{"gift":true,"gift_recipient_name":"Oferta Teste"}','${trainer}'),
      (null,null,'pending_payment','{}',gen_random_uuid());
  `);
  await migrate(file);
  const list=(tab='pendentes',kind='todos',q='',id=null,actor=owner,page=1)=>val("select owner_payment_list($1,$2,$3,$4,$5,null,$6,$7) v",[actor,[trainer],tab,kind,q,id,page]);
  const kpi=()=>val("select owner_leap_kpis($1,$2,date_trunc('month',now() at time zone 'Europe/Lisbon')::date) v",[owner,[trainer]]);
  await db.exec("set role authenticated");
  await assert.rejects(list(),/permission denied/);
  await assert.rejects(kpi(),/permission denied/);
  await db.exec("reset role;set role service_role");
  assert.equal(await list('pendentes','todos','',null,buyer),null);
  const start=()=>val("select start_nutrition_order($1,'manual_mbway') v",[buyer]);
  const id=await start();
  assert.equal(await start(),id);
  const alerts=()=>query("select title,link from notifications where user_id=$1",[owner]);
  assert.deepEqual(await alerts(),[{title:'LEAP+ · Pedido por verificar',link:'/admin/pagamentos?pedido='+id}]);
  assert.deepEqual(await kpi(),{pending:3,manual:1,amount:2490,revenue:0});
  assert.equal((await list()).total,3);
  assert.equal((await list('pendentes','todos','teste')).total,3);
  for(const kind of ['packs','ofertas','leap'])assert.equal((await list('pendentes',kind)).total,1);
  const ref=(await list('pendentes','leap')).rows[0].reference;
  assert.equal((await list('pendentes','todos',ref)).rows[0].id,id);
  const confirm=x=>val("select decide_nutrition_order($1,$2,'confirm') v",[x,owner]);
  assert.equal(await confirm(id),true);
  assert.equal(await confirm(id),false);
  assert.equal((await list('pendentes','todos','',id)).rows[0].status,'confirmed');
  assert.equal((await kpi()).revenue,2490);
  const stripe=(await val("select start_nutrition_stripe($1,'live') v",[other])).id;
  assert.equal(await confirm(stripe),false);
  assert.equal((await list()).total,2);
  assert.equal((await list('rejeitados')).total,1);
  await query("select bind_nutrition_stripe($1,$2,'live','cs_live_Fixture')",[stripe,other]);
  const paid=()=>query("select apply_nutrition_stripe('evt_Test','paid',$1,'live','cs_live_Fixture','pi_Fixture',2490,'eur','mb_way',75,0)",[stripe]);
  await paid();await paid();
  assert.equal((await alerts()).length,2);
  assert.equal((await list('confirmados')).total,2);
  assert.equal((await kpi()).revenue,4980);
  await query("select apply_nutrition_stripe('evt_Refund','refund',$1,'live','cs_live_Fixture','pi_Fixture',2490,'eur','mb_way',75,500)",[stripe]);
  assert.equal((await kpi()).revenue,4480);
  await query("select apply_nutrition_stripe('evt_Full','refund',$1,'live','cs_live_Fixture','pi_Fixture',2490,'eur','mb_way',75,2490)",[stripe]);
  assert.equal((await kpi()).revenue,2490);
  assert.equal((await list('confirmados')).total,1);
  await db.exec("reset role");
  await db.exec(`insert into purchases(trainer_id,status,pack_snapshot) select '${trainer}','pending_payment','{}' from generate_series(1,11)`);
  const first=await list(),second=await list('pendentes','todos','',null,owner,2);
  assert.equal(first.total,13);
  assert.equal(new Set([...first.rows,...second.rows].map(x=>x.id)).size,13);
  assert.equal((await kpi()).pending,first.total);
  await migrate("20261222080000_leap_cash.sql");
  const act=(target,action,actor=owner)=>val("select leap_owner_action($1,$2,$3) v",[actor,target,action]);
  await db.exec("set role authenticated");
  await assert.rejects(act(manual,"cash"),/permission denied/);
  await db.exec("reset role; set role service_role");
  await assert.rejects(act(manual,"cash",buyer),/recusado/);
  const cash=await act(manual,"cash");
  assert.ok(cash);
  assert.equal(await act(manual,"cash"),null);
  assert.equal((await list("confirmados","leap","",cash)).rows[0].payment_method,"manual_cash");
  assert.equal(await act(cash,"archive"),cash);
  assert.equal((await list("arquivo","leap")).total,1);
  assert.equal((await list("confirmados")).total,1);
  assert.equal((await kpi()).revenue,4980);
  assert.equal(await act(cash,"restore"),cash);
  assert.equal((await list("confirmados")).total,2);
  await db.exec("reset role");
  await db.exec(fs.readFileSync("supabase/rollback/20261222080000_leap_cash.sql","utf8"));
  await db.exec(fs.readFileSync("supabase/rollback/"+file,"utf8"));
  assert.equal(await val("select count(*)::int v from nutrition_orders"),3);
});
