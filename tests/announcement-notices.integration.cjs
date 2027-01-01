const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require(process.env.PGLITE_PATH || '@electric-sql/pglite');
const read = f => fs.readFileSync('supabase/'+f,'utf8');
const patch = '20270101125255_announcement_title_notifications.sql';
test('real publication and podium paths · client targeting, read sync, idempotency, rollback',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const rows=async q=>(await db.query(q)).rows;
  const count=async()=>Number((await rows('select count(*) as n from notifications'))[0].n);
  const uid=()=>"'"+crypto.randomUUID()+"'";
  const owner=uid(), client=uid(), another=uid(), a=uid(), podium=uid(), trainer=uid();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table trainers(id uuid primary key);
    insert into trainers values(${trainer});
    create table profiles(id uuid primary key, role text, approval_status text, access_blocked boolean);
    insert into profiles values (${owner},'owner','approved',false),(${client},'client','approved',false),
      (${another},'client','approved',null),(gen_random_uuid(),'trainer','approved',false),
      (gen_random_uuid(),'client','pending',false),(gen_random_uuid(),'client','approved',true);
    insert into profiles select gen_random_uuid(),'client','approved',false from generate_series(1,96);
    create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid references profiles,
      title text,type text,body text,link text,read_at timestamptz);
    grant select on profiles to service_role;
    grant insert,select,update on notifications to service_role;
    create function rewrite_notification_title() returns trigger language plpgsql as $$
    begin if new.title='Sessão marcada pelo treinador' then new.title:='Treino marcado 💪';end if;return new;end;$$;
    create trigger trg_rewrite_notification_title before insert on public.notifications for each row execute function rewrite_notification_title();
  `);
  await db.exec(read('migrations/20261130030000_announcements.sql'));
  await db.exec(read('migrations/20261130234932_announcement_draft_editing.sql'));
  const sql=read('migrations/20261130040000_monthly_podium_drafts.sql');
  await db.exec(sql.slice(0,sql.indexOf('insert into public.leap_podium_template')));
  await db.exec(sql.slice(sql.indexOf('create function public.leap_publish_podium')));
  const publish=(id,title,active='true',start='now()')=>`insert into leap_announcements(id,title,body,expires_at,active,published_at)
    values(${id},'${title}','Mensagem privada e foto',now()+interval '7 days',${active},${start}) on conflict(id) do nothing;`;
  await db.exec(publish(uid(),'Já publicado'));
  await db.exec(read('migrations/'+patch));
  const permissions = await rows(`select prosecdef, has_function_privilege('anon', oid, 'execute') as anon,
    has_function_privilege('authenticated',oid,'execute') as logged_in
    from pg_proc where proname in ('leap_announce_to_clients','leap_announcement_notice_read')`);
  assert.equal(permissions.length,2);
  assert.ok(permissions.every(p=>!p.prosecdef&&!p.anon&&!p.logged_in));
  await db.exec('set role authenticated');
  await assert.rejects(db.exec(publish(uid(),'Tentativa sem permissão')), /permission denied/);
  await db.exec('reset role');
  await db.exec(`set role service_role;
    select leap_save_announcement_draft(${a},${owner},'Teste','Mensagem',7);
    select leap_save_announcement_draft(${a},${owner},'Teste 2','Mensagem',7);
  `+publish(uid(),'Retirado','false')+publish(uid(),'Futuro','true',"now()+interval '1 day'"));
  assert.equal(await count(),0);
  const title='🎉 Bom Ano, família LEAP!';
  await db.exec(publish(a,title)+publish(a,title));
  assert.equal(await count(),98);
  const list=await rows('select * from notifications');
  assert.equal(new Set(list.map(n=>n.user_id)).size,98);
  assert.ok(list.every(n=>n.type==='announcement'&&n.title===title&&n.link==='/app/comunicados?aviso='+a.slice(1,-1)&&!n.body.includes('privada')));
  assert.equal((await rows("select 1 from notifications n join profiles p on p.id=n.user_id where p.role<>'client' or p.access_blocked or p.approval_status<>'approved'")).length,0);
  await db.exec(`reset role;
    insert into leap_podium_drafts(id,trainer_id,period,title,body,podium,svg,jpeg,provisional)
    values(${podium},${trainer},'2026-12-01','Pódio','texto','[]','svg','jpeg',false);
    set role service_role;`);
  assert.equal(await count(),98);
  for(let i=0;i<2;i++)await db.exec(`select leap_publish_podium(id,${owner},'Pódio 🏆',body,generated_at) from leap_podium_drafts;`);
  assert.equal(await count(),196);
  await db.exec(`insert into leap_announcement_reads(announcement_id,client_id) values(${a},${client}) on conflict do nothing;
    update leap_announcements set active=false where id=${a};`);
  assert.deepEqual(await rows("select title,user_id from notifications where read_at is not null"),[{title,user_id:client.slice(1,-1)}]);
  assert.equal(await count(),196);
  await db.exec("begin;"+publish(uid(),'Teste de falha')+"rollback;");
  assert.equal(await count(),196);
  await db.exec(publish(uid(),'Sessão marcada pelo treinador')+`insert into notifications(user_id,title,type) values(${client},'Sessão marcada pelo treinador','booking_created');reset role;`);
  assert.equal((await rows("select * from notifications where title='Treino marcado 💪'")).length,1);
  await db.exec(read('rollback/'+patch));
  assert.equal((await rows("select tgqual is null as restored from pg_trigger where tgname='trg_rewrite_notification_title'"))[0].restored,true);
  await db.exec(publish(uid(),'Após reversão'));
  assert.equal(await count(),295);
});
