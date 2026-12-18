// Isolated PostgreSQL. No network, external services, accounts or real orders.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { PGlite } = require(process.env.PGLITE_PATH || "/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite");
const file = "20261218153826_client_nutrition_access.sql";
const planner = "20261218153833_client_nutrition_planner.sql";
const buyer = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const owner = "10000000-0000-4000-8000-000000000003";
const staff = "10000000-0000-4000-8000-000000000004";

test("Nutrição Livre · conta, pagamento, acesso e reversão em Postgres", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const query = async (q, args) => (await db.query(q, args)).rows;
  const value = async (q, args) => (await query(q,args))[0].v;
  const service = () => db.exec("reset role; set role service_role");
  const asUser = async id => {
    await db.exec("reset role; set role authenticated");
    await query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  };
  const pay = (id=buyer,method="manual_mbway") => value("select start_nutrition_order($1,$2) v",[id,method]);
  const decide = (id,decision,actor=owner) => value("select decide_nutrition_order($1,$2,$3) v",[id,actor,decision]);
  const access = () => value("select has_nutrition_access() v");
  const current = () => query("select * from current_nutrition_order()");
  const plans = () => query("select client_id,revision,plan from client_nutrition_plans");
  const save = id => query("insert into client_nutrition_plans(client_id,plan) values ($1,$2) returning revision",[id,{favorites:["tacos"]}]);
  const update = (id,revision,plan) => query("update client_nutrition_plans set plan=$1,revision=gen_random_uuid() where client_id=$2 and revision=$3 returning revision",[plan,id,revision]);
  const notifications = () => value("select count(*)::int v from notifications");
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth,public to anon,authenticated,service_role;
    create type payment_method as enum('manual_mbway','manual_revolut','manual_cash');
    create table profiles(id uuid primary key, role text, approval_status text default 'approved',
      access_blocked boolean default false, banned boolean default false);
    create table notifications(user_id uuid, type text, title text, body text, link text);
    grant select on profiles to authenticated;
    grant select,update on profiles to service_role;
    grant select,insert on notifications to service_role;
    insert into profiles(id,role) values
      ('${buyer}','client'),('${other}','client'),('${owner}','owner'),('${staff}','trainer');
  `);
  // There are deliberately no pack, credit, booking or payment dependencies.
  await db.exec(readFileSync("supabase/migrations/" + file,"utf8"));
  await db.exec(readFileSync("supabase/migrations/" + planner,"utf8"));
  let order;
  await t.test("uma conta normal só consegue ler o próprio estado e não pode pagar-se a si própria", async () => {
    await db.exec("set role anon");
    await assert.rejects(plans(), /permission denied/);
    await assert.rejects(save(buyer), /permission denied/);
    await assert.rejects(current(), /permission denied/);
    await assert.rejects(access(), /permission denied/);
    await asUser(buyer);
    assert.equal(await access(),false);
    assert.deepEqual(await current(),[]);
    assert.deepEqual(await plans(),[]);
    await assert.rejects(save(buyer),/row-level security/);
    await assert.rejects(pay(), /permission denied/);
    await assert.rejects(decide(buyer,"confirm"), /permission denied/);
    await assert.rejects(query("insert into nutrition_orders(client_id,payment_method) values ($1,'manual_mbway')",[buyer]), /permission denied/);
    await assert.rejects(query("update nutrition_orders set status='confirmed'"), /permission denied/);
    await assert.rejects(query("select decided_by from nutrition_orders"), /permission denied/);
    await assert.rejects(query("delete from nutrition_orders"), /permission denied/);
  });
  await t.test("recusa bloqueios de compras, pendentes, contas suspensas, staff e métodos inválidos",async () => {
    await service();
    for (const change of ["access_blocked=true","approval_status='pending'","banned=true"]) {
      await query("update profiles set " + change + " where id=$1",[buyer]);
      await assert.rejects(pay(), /Compra indisponível/);
      await query("update profiles set access_blocked=false,approval_status='approved',banned=false where id=$1",[buyer]);
    }
    await assert.rejects(pay(owner), /Compra indisponível/);
    await assert.rejects(pay(buyer,"manual_cash"),/inválido/);
    assert.equal(await notifications(),0);
  });
  await t.test("uma referência por pedido, mesmo com cliques repetidos e mudança do método", async () => {
    order = await pay();
    assert.equal(await pay(buyer,"manual_revolut"),order);
    assert.equal(await notifications(),1);
    await asUser(buyer);
    const [r] = await current();
    assert.equal(r.status,"pending");assert.equal(r.amount_cents,2490);
    assert.match(r.reference,/^NL-[0-9A-F]{12}$/);
    assert.equal(r.payment_method,"manual_mbway");
    assert.equal(await access(),false);
    await assert.rejects(save(buyer),/row-level security/);
    await asUser(other);
    assert.deepEqual(await current(),[]);
    assert.deepEqual(await query("select id from nutrition_orders"),[]);
  });
  await t.test("só o responsável pode confirmar, sem renovação nem alertas repetidos", async () => {
    await service();
    await assert.rejects(decide(order,"confirm",staff), /restrito/);
    await assert.rejects(decide(order,"confirm",buyer), /restrito/);
    await assert.rejects(decide(order,"cancel"), /mudou/);
    await query("update profiles set access_blocked=true where id=$1",[owner]);
    await assert.rejects(decide(order,"confirm"), /restrito/);
    await query("update profiles set access_blocked=false where id=$1",[owner]);
    assert.equal(await decide(order,"confirm"),true);
    assert.equal(await decide(order,"confirm"),false);
    await assert.rejects(decide(order,"reject"), /mudou/);
    assert.equal(await pay(),order);
    assert.equal(await notifications(),2);
    assert.equal(await value(`select (expires_at at time zone 'Europe/Lisbon') =
      (confirmed_at at time zone 'Europe/Lisbon') + interval '12 months' as v from nutrition_orders`),true);
    await asUser(buyer);
    assert.equal(await access(),true);
    assert.equal((await current())[0].status,"active");
    await asUser(other);assert.equal(await access(),false);
    await service();
    await query("update profiles set access_blocked=true where id=$1",[buyer]);
    await asUser(buyer);assert.equal(await access(),false);
    await service();
    await query("update profiles set access_blocked=false where id=$1",[buyer]);
  });
  let latestRevision;
  await t.test("plano privado só fica acessível ao titular pago, com revisão e tamanho controlados",async () => {
    await asUser(buyer);
    await assert.rejects(save(other),/row-level security/);
    const [{revision}] = await save(buyer);
    await assert.rejects(save(buyer),/duplicate key/);
    const updated = {favorites:["wrap"],checks:[["Ovos"]]};
    const [saved] = await update(buyer,revision,updated);
    latestRevision = saved.revision;
    assert.notEqual(latestRevision,revision);
    assert.deepEqual(await update(buyer,revision,{}),[]);
    assert.deepEqual((await plans())[0].plan,updated);
    await assert.rejects(update(buyer,latestRevision,{note:"a".repeat(98305)}),/check constraint/);
    await assert.rejects(query("update client_nutrition_plans set client_id=$1",[other]),/permission denied/);
    await assert.rejects(query("delete from client_nutrition_plans"),/permission denied/);
    for (const id of [other,owner,staff]) {
      await asUser(id);
      assert.deepEqual(await plans(),[]);
      assert.deepEqual(await update(buyer,latestRevision,{}),[]);
    }
    await service();
    const order2 = await pay(other);
    await decide(order2,"confirm");
    await asUser(other);
    assert.equal(await access(),true);
    assert.deepEqual(await plans(),[]);
    assert.deepEqual(await update(buyer,latestRevision,{}),[]);
    await save(other);
    assert.deepEqual((await plans()).map(r=>r.client_id),[other]);
    await asUser(buyer);
    assert.deepEqual((await plans()).map(r=>r.client_id),[buyer]);
    await service();
    await query("update profiles set approval_status='pending' where id=$1",[buyer]);
    await asUser(buyer);assert.deepEqual(await plans(),[]);
    await service();
    await query("update profiles set approval_status='approved' where id=$1",[buyer]);
  });
  await t.test("cancelamento ou rejeição revogam o acesso sem apagar os pedidos", async () => {
    await service();
    assert.equal(await decide(order,"cancel"),true);
    assert.equal(await decide(order,"cancel"),false);
    await asUser(buyer);assert.equal(await access(),false);
    assert.deepEqual(await plans(),[]);
    assert.deepEqual(await update(buyer,latestRevision,{}),[]);
    await service();
    const newOrder = await pay(buyer,"manual_revolut");
    assert.notEqual(newOrder,order);
    assert.equal(await decide(newOrder,"reject"),true);
    await assert.rejects(decide(newOrder,"confirm"), /mudou/);
    await asUser(buyer);assert.equal(await access(),false);
    assert.equal((await query("select id from nutrition_orders")).length,2);
  });
  await t.test("validade termina sem tarefas agendadas ou cobranças e permite nova compra voluntária",async () => {
    await service();
    const expired = await pay();
    await decide(expired,"confirm");
    await asUser(buyer);
    assert.equal((await plans())[0].revision,latestRevision);
    await service();
    await query("update nutrition_orders set confirmed_at=now()-interval '12 months',expires_at=now() where id=$1",[expired]);
    await asUser(buyer);assert.equal(await access(),false);
    assert.deepEqual(await plans(),[]);
    assert.deepEqual(await update(buyer,latestRevision,{}),[]);
    await service();
    const renew = await pay();
    assert.notEqual(renew,expired);
    await decide(renew,"confirm");
    await asUser(buyer);assert.equal(await access(),true);
  });
  await t.test("reversão conserva os pagamentos e impede novas operações",async () => {
    await db.exec("reset role");
    await db.exec(readFileSync("supabase/rollback/" + planner,"utf8"));
    assert.equal(await value("select count(*)::int v from archived_client_nutrition_plans_20261218"),2);
    await db.exec(readFileSync("supabase/rollback/" + file,"utf8"));
    await asUser(buyer);assert.equal(await access(),false);
    await assert.rejects(query("select * from archived_client_nutrition_plans_20261218"), /permission denied/);
    await assert.rejects(current(), /permission denied/);
    await service();await assert.rejects(pay(other), /permission denied/);
    assert.equal((await query("select id from nutrition_orders")).length,5);
  });
});
