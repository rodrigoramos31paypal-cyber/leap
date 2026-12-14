const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_PATH||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const seed=fs.readFileSync('supabase/migrations/20261214145140_two_session_gift_pack.sql','utf8');
const trainer='10000000-0000-4000-8000-000000000001';
async function fixture(){
 const db=new PGlite();await db.exec(`
 create table trainers(id uuid primary key,active boolean not null default true);
 create table packs(id uuid primary key default gen_random_uuid(),trainer_id uuid references trainers(id),name text,description text,session_type text,sessions integer,price_cents integer,validity_days integer,active boolean not null default true,sort_order integer default 0,is_single_session boolean not null default false,gift_only boolean not null default false);
 create table purchases(id integer primary key,sessions_remaining integer,amount_cents integer);
 create table credit_transactions(id integer primary key,delta integer);
 create table notifications(id integer primary key,body text);
 insert into trainers(id) values('${trainer}');
 insert into packs(trainer_id,name,description,session_type,sessions,price_cents,validity_days,sort_order) values
 ('${trainer}','Dupla existente','Preservar','dupla',4,14500,90,40),
 ('${trainer}','Individual existente','Preservar','individual',8,18000,null,80);
 insert into purchases values(1,7,14500);insert into credit_transactions values(1,8);insert into notifications values(1,'Histórico existente');
 `);return db;
}
function check(name,run){test(name,async()=>{const db=await fixture();try{await run(db);}finally{await db.close();}});}
async function originals(db){return (await db.query('select * from packs where not gift_only order by name')).rows;}
async function giftPacks(db){return (await db.query('select * from packs where gift_only order by id')).rows;}

check('gift seed creates one Dupla option at the approved price and preserves all previous rows and balances',async db=>{
 const before=await originals(db);
 await db.exec(seed);const [gift]=await giftPacks(db);
 assert.equal((await giftPacks(db)).length,1);assert.equal(gift.trainer_id,trainer);
 assert.equal(gift.sessions,2);assert.equal(gift.session_type,'dupla');assert.equal(gift.price_cents,7250);
 assert.equal(Math.round(gift.price_cents*0.9),6525);assert.equal(gift.validity_days,90);assert.equal(gift.sort_order,40);
 assert.equal(gift.active,true);assert.equal(gift.is_single_session,false);
 assert.deepEqual(await originals(db),before);
 await db.exec(seed);assert.deepEqual(await giftPacks(db),[gift],'replay does not duplicate or rewrite the gift option');
 assert.deepEqual(await originals(db),before);
 assert.deepEqual((await db.query('select * from purchases')).rows,[{id:1,sessions_remaining:7,amount_cents:14500}]);
 assert.deepEqual((await db.query('select * from credit_transactions')).rows,[{id:1,delta:8}]);
 assert.deepEqual((await db.query('select * from notifications')).rows,[{id:1,body:'Histórico existente'}]);
});

check('gift seed fails closed with no reference or more than one eligible studio reference',async db=>{
 await db.exec("update packs set active=false where session_type='dupla'");
 await assert.rejects(db.exec(seed),/único pack Dupla/);assert.deepEqual(await giftPacks(db),[]);
 await db.exec(`update packs set active=true where session_type='dupla';insert into packs(trainer_id,name,session_type,sessions,price_cents) values('${trainer}','Outra dupla','dupla',4,15000)`);
 const before=await originals(db);await assert.rejects(db.exec(seed),/único pack Dupla/);
 assert.deepEqual(await giftPacks(db),[]);assert.deepEqual(await originals(db),before);
});

check('inactive trainers are not used as a reference and nullable validity remains unchanged',async db=>{
 await db.exec(`insert into trainers(id,active) values('10000000-0000-4000-8000-000000000002',false);
 insert into packs(trainer_id,name,session_type,sessions,price_cents,validity_days) values('10000000-0000-4000-8000-000000000002','Dupla de treinador inativo','dupla',4,5000,10);
 update packs set validity_days=null where trainer_id='${trainer}' and session_type='dupla';`);
 await db.exec(seed);const [gift]=await giftPacks(db);assert.equal(gift.trainer_id,trainer);assert.equal(gift.validity_days,null);
});

check('gift seed preserves an existing matching gift option without overwriting staff catalogue choices',async db=>{
 await db.exec(`insert into packs(trainer_id,name,description,session_type,sessions,price_cents,validity_days,active,gift_only) values('${trainer}','Nome escolhido pelo estúdio','Não alterar','dupla',2,7250,120,false,true)`);
 const before=await giftPacks(db);await db.exec(seed);assert.deepEqual(await giftPacks(db),before);
});
