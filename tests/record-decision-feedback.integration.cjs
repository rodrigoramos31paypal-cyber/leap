const {test}=require('node:test');
const {PGlite}=require(process.env.PGLITE_PATH||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const fs=require('node:fs');const assert=require('node:assert/strict');
const A='00000000-0000-0000-0000-000000000001',B='00000000-0000-0000-0000-000000000002',C='00000000-0000-0000-0000-000000000003';
test('all record feedback respects the existing activities push and in-app preference',async()=>{
 const ts=require('typescript');const mod={exports:{}};
 new Function('module','exports',ts.transpileModule(fs.readFileSync('lib/notifications-config.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
 const feedbackTypes=['record_gained','record_lost','record_approved','record_personal_best','record_rejected'];
 for(const type of feedbackTypes){assert.equal(mod.exports.categoryForType(type,'client'),'activities');assert(mod.exports.typesForCategories(['activities']).includes(type));}
 const client={from:()=>({select(){return this},eq(){return this},then(resolve){resolve({data:[{kind:'activities',push_enabled:false}]})}})};
 const hidden=await mod.exports.hiddenInAppTypesForUser(client,B);for(const type of feedbackTypes)assert(hidden.includes(type));
});
async function fixture(){
 const db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,role text default 'client',approval_status text default 'approved',access_blocked boolean default false,leaderboard_opt_out boolean default false);
 create table leap_record_categories(id text primary key,title text,unit text,direction text,active boolean default true,monthly boolean default false,division_mode text default 'general');
 create table leap_records(id serial primary key,client_id uuid,category text,value integer,status text default 'pending',period date default date_trunc('month',now() at time zone 'Europe/Lisbon')::date,division text);
 create table notifications(user_id uuid,type text,title text,body text,link text);
 insert into profiles(id) values('${A}'),('${B}'),('${C}');
 insert into leap_record_categories(id,title,unit,direction) values('wall','Wall Sit','seconds','higher'),('run','1 km','seconds','lower');
 insert into leap_records(client_id,category,value,status) values('${A}','wall',210,'validated');`);
 for(const migration of ['20261204074356_record_holder_notifications.sql','20261214142716_record_decision_feedback.sql'])await db.exec(fs.readFileSync(`supabase/migrations/${migration}`,'utf8'));
 return db;
}
function check(name,run){test(name,async()=>{const db=await fixture();try{await run(db);}finally{await db.close();}});}
async function pending(db,client,value,{category='wall',period=null,division=null}={}){
 return (await db.query("insert into leap_records(client_id,category,value,period,division) values($1,$2,$3,coalesce($4::date,date_trunc('month',now() at time zone 'Europe/Lisbon')::date),$5) returning id",[client,category,value,period,division])).rows[0].id;
}
async function approve(db,client,value,options){const id=await pending(db,client,value,options);await db.query("update leap_records set status='validated' where id=$1",[id]);return id;}
async function notes(db){return (await db.query('select user_id,type,title,body,link from notifications order by type,user_id')).rows;}
async function types(db){return (await notes(db)).map(n=>n.type);}
async function clear(db){await db.exec('truncate notifications');}
async function holders(db,category='wall'){return (await db.query("select s.client_id,s.value,s.division from leap_record_holder_state s join leap_record_categories c on c.id=s.category where c.id=$1 and c.active and (not c.monthly or s.period=date_trunc('month',now() at time zone 'Europe/Lisbon')::date) and (case when c.division_mode='gendered' then s.division in ('male','female') else s.division='general' end) order by s.client_id",[category])).rows;}

check('installation stays silent and internal functions and snapshot stay private',async db=>{
 assert.deepEqual(await notes(db),[]);
 for(const fn of ['public.leap_refresh_record_holders(boolean)','public.leap_record_decisions_changed()','public.leap_record_holder_changed()']){
  for(const role of ['authenticated','anon'])assert.equal((await db.query('select has_function_privilege($1,$2,\'execute\') allowed',[role,fn])).rows[0].allowed,false);
 }
 assert.equal((await db.query("select has_table_privilege('authenticated','public.leap_record_holder_state','select') allowed")).rows[0].allowed,false);
});

check('approval gives exactly one decision; only a proven strict improvement earns personal-best feedback',async db=>{
 const id=await approve(db,B,100);assert.deepEqual(await types(db),['record_approved']);assert.match((await notes(db))[0].body,/1 min 40 s/);
 await db.query("update leap_records set status='validated' where id=$1",[id]);assert.equal((await notes(db)).length,1,'retry is silent');
 await clear(db);await approve(db,B,150);assert.deepEqual(await types(db),['record_personal_best']);
 await clear(db);await approve(db,B,150);await approve(db,B,120);assert.deepEqual(await types(db),['record_approved','record_approved']);
});

check('rejection gives one neutral decision and never changes holders',async db=>{
 const id=await pending(db,B,300);await db.query("update leap_records set status='rejected' where id=$1",[id]);
 assert.deepEqual(await types(db),['record_rejected']);assert.match((await notes(db))[0].body,/não foi aprovado/);
 assert.doesNotMatch((await notes(db))[0].body,/Motivo:|bateste|superaste/);assert.deepEqual((await holders(db)).map(h=>h.client_id),[A]);
 await db.query("update leap_records set status='rejected' where id=$1",[id]);assert.equal((await notes(db)).length,1);
});

check('competitive gain replaces normal approval; ties keep all holders; genuine improvement notifies the displaced holder once',async db=>{
 await approve(db,B,210);assert.deepEqual(await types(db),['record_gained']);assert.match((await notes(db))[0].title,/Igualaste/);
 assert.deepEqual((await holders(db)).map(h=>h.client_id),[A,B]);
 await clear(db);await approve(db,B,220);
 assert.deepEqual((await notes(db)).map(n=>[n.user_id,n.type]),[[A,'record_lost'],[B,'record_personal_best']]);
 await clear(db);await approve(db,C,230);
 assert.deepEqual((await notes(db)).map(n=>[n.user_id,n.type]),[[C,'record_gained'],[B,'record_lost']]);
});

check('administrative corrections, reclassification and deletion recalculate holders silently',async db=>{
 const id=await approve(db,B,220);await clear(db);
 await db.query('update leap_records set value=200 where id=$1',[id]);assert.deepEqual(await notes(db),[]);assert.deepEqual((await holders(db)).map(h=>h.client_id),[A]);
 await db.query('update leap_records set value=220 where id=$1',[id]);assert.deepEqual(await notes(db),[]);assert.deepEqual((await holders(db)).map(h=>h.client_id),[B]);
 await db.query('delete from leap_records where id=$1',[id]);assert.deepEqual(await notes(db),[]);assert.deepEqual((await holders(db)).map(h=>h.client_id),[A]);
 await db.exec("update leap_record_categories set division_mode='gendered' where id='wall';update leap_records set division='male' where id=1");
 assert.deepEqual(await notes(db),[]);assert.deepEqual((await holders(db)).map(h=>h.division),['male']);
 await db.exec('delete from leap_records');assert.deepEqual(await notes(db),[]);assert.deepEqual(await holders(db),[]);
});

check('bulk approval reports final holders and one appropriate feedback per decision',async db=>{
 await pending(db,B,300,{category:'run'});await pending(db,C,250,{category:'run'});
 await db.exec("update leap_records set status='validated' where category='run'");
 assert.deepEqual((await notes(db)).map(n=>[n.user_id,n.type]),[[B,'record_approved'],[C,'record_gained']]);
 assert.match((await notes(db)).find(n=>n.user_id===C).body,/4 min 10 s/);assert.deepEqual((await holders(db,'run')).map(h=>h.client_id),[C]);
});

check('private participants receive personal feedback without public holder status or notifications to others',async db=>{
 await db.query('update profiles set leaderboard_opt_out=true where id=$1',[B]);
 await approve(db,B,300);assert.deepEqual((await notes(db)).map(n=>[n.user_id,n.type]),[[B,'record_approved']]);assert.deepEqual((await holders(db)).map(h=>h.client_id),[A]);
 await clear(db);await approve(db,B,350);assert.deepEqual(await types(db),['record_personal_best']);
 await clear(db);await db.query('update profiles set leaderboard_opt_out=false where id=$1',[B]);assert.deepEqual(await notes(db),[]);assert.deepEqual((await holders(db)).map(h=>h.client_id),[B]);
 await db.query('update profiles set access_blocked=true where id=$1',[B]);await approve(db,B,400);assert.deepEqual(await notes(db),[]);assert.deepEqual((await holders(db)).map(h=>h.client_id),[A]);
});

check('lower-is-better marks and kilogram results follow their own units and direction',async db=>{
 await db.exec(`insert into leap_records(client_id,category,value,status) values('${A}','run',100,'validated');
 insert into leap_record_categories(id,title,unit,direction) values('lift','Carga','kilograms','higher');
 insert into leap_records(client_id,category,value,status) values('${A}','lift',200000,'validated');`);
 await approve(db,B,300,{category:'run'});await clear(db);await approve(db,B,250,{category:'run'});assert.deepEqual(await types(db),['record_personal_best']);
 await clear(db);await approve(db,B,150500,{category:'lift'});assert.match((await notes(db))[0].body,/150,5 kg/);assert.deepEqual(await types(db),['record_approved']);
});

check('division and monthly period isolate personal marks and competitive holders',async db=>{
 await db.exec("update leap_record_categories set division_mode='gendered' where id='wall';update leap_records set division='male' where id=1");
 await approve(db,B,100,{division:'female'});assert.deepEqual(await types(db),['record_gained']);assert.match((await notes(db))[0].body,/Feminino/);
 await clear(db);await approve(db,B,150,{division:'male'});assert.deepEqual(await types(db),['record_approved'],'another division is not an improvement');await clear(db);
 await db.exec("insert into leap_record_categories(id,title,unit,direction,monthly) values('steps','Passos','steps','higher',true)");
 await approve(db,B,999999,{category:'steps',period:'2000-01-01'});assert.deepEqual(await types(db),['record_approved'],'historic approval cannot gain current record');await clear(db);
 await approve(db,A,3000,{category:'steps'});await clear(db);await approve(db,B,1000,{category:'steps'});assert.deepEqual(await types(db),['record_approved'],'another month is not a personal benchmark');
});

check('mixed correction and approval cannot invent a competitive achievement below the old record',async db=>{
 await pending(db,B,150);
 await db.exec("update leap_records set value=case when id=1 then 100 else value end,status=case when status='pending' then 'validated' else status end");
 assert.deepEqual(await types(db),['record_approved']);assert.deepEqual((await holders(db)).map(h=>h.client_id),[B]);
});
