const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_PATH||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const sql=fs.readFileSync('supabase/migrations/20261210231729_admin_birthday_alerts.sql','utf8');
test('private birthday reminders: Lisbon 09h, deduplication, recipients, privacy and leap day',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create table profiles(id uuid primary key,role text,access_blocked boolean default false,approval_status text default 'approved',email text,full_name text,date_of_birth date);create table notifications(user_id uuid,type text,title text,body text,link text);`);
 // Isolated fixture fixes the clock; production uses now() and exposes no arbitrary date argument.
 const migration=sql.replace("now() at time zone 'Europe/Lisbon'","coalesce(nullif(current_setting('test.clock',true),''),'2026-12-10 09:00')::timestamp").replace(/^select cron.schedule.*$/m,'');
 await db.exec(migration);
 const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 await db.query(`insert into profiles(id,role,full_name,date_of_birth,approval_status,access_blocked) values ($1,'owner','Admin',null,'approved',false),($2,'trainer','Trainer',null,'approved',false),($3,'owner','Blocked admin',null,'approved',true),($4,'client','Cliente teste','1990-12-10','approved',false),($5,'client','Pending','1990-12-10','pending',false),($6,'client','Blocked','1990-12-10','approved',true),($7,'client','No date',null,'approved',false),($8,'client','Leap','2000-02-29','approved',false)`,Array.from({length:8},(_,i)=>id(i+1)));
 const run=async(clock)=>{await db.query("select set_config('test.clock',$1,false)",[clock]);return (await db.query('select leap_notify_admin_birthdays() n')).rows[0].n};
 assert.equal(await run('2026-12-10 08:00'),0);assert.equal(await run('2026-12-10 09:00'),1);assert.equal(await run('2026-12-10 10:00'),0);
 const [notification]=(await db.query('select * from notifications')).rows;assert.equal(notification.user_id,id(1));assert.equal(notification.link,'/admin/clientes/'+id(4));assert.match(notification.body,/Cliente teste/);
 assert.equal(await run('2027-12-10 09:00'),1);assert.equal(await run('2027-02-28 09:00'),1);assert.equal(await run('2028-02-28 09:00'),0);assert.equal(await run('2028-02-29 09:00'),1);
 for(const role of ['anon','authenticated','service_role']){
  assert.equal((await db.query(`select has_table_privilege($1,'leap_admin_birthday_receipts','SELECT') allowed`,[role])).rows[0].allowed,false);
  assert.equal((await db.query(`select has_function_privilege($1,'leap_notify_admin_birthdays()','EXECUTE') allowed`,[role])).rows[0].allowed,false);
 }
 assert.equal((await db.query(`select relrowsecurity from pg_class where relname='leap_admin_birthday_receipts'`)).rows[0].relrowsecurity,true);
 assert.equal((await db.query(`select extract(hour from timestamp '2026-07-10 08:00' at time zone 'UTC' at time zone 'Europe/Lisbon') h`)).rows[0].h,'9');
 }finally{await db.close()}
});
test('birthday alert has its own push preference before the generic admin mapping',()=>{
 const ts=require('typescript');const mod={exports:{}};new Function('module','exports',ts.transpileModule(fs.readFileSync('lib/notifications-config.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);assert.equal(mod.exports.categoryForType('client_birthday_admin','owner'),'birthdays');assert.deepEqual(mod.exports.typesForCategories(['birthdays']),['client_birthday_admin']);assert.equal(mod.exports.TRAINER_CATEGORIES.find(c=>c.key==='birthdays').pushOnly,true);assert.match(sql,/0 8,9 \* \* \*/);
});
