// Run from the app root with the same isolated PostgreSQL engine as the booking tests.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require(process.env.PGLITE_PATH || '/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const read = path => fs.readFileSync(path, 'utf8');
const migration = read('supabase/migrations/20261218100028_route_group_reschedules_once.sql');
const db = new PGlite();
const staff = 'c4a7bb71-540e-4d41-ad53-c49f7085602b';
const trainerProfile = 'a444e83b-e56a-4d5f-95d0-ea0976f01a89';
const [client, partner, third, trainer, booking, other] = Array.from({length:6}, () => crypto.randomUUID());
const rows = async (q, params=[]) => (await db.query(q,params)).rows;
const scalar = async (q, params=[]) => Object.values((await rows(q,params))[0])[0];
const count = async (table, filter='true') => Number(await scalar('select count(*) from '+table+' where '+filter));
const unread = async (account=staff) => Number(await scalar('select leap_staff_chat_unread($1)',[account]));
const actor = id => db.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
const shift = (n=1) => db.query("select reschedule_booking(id,starts_at+make_interval(hours=>$1),45) from bookings",[n]);
const admin = (note=null, notify=true) => db.query(
  "select reschedule_booking_admin(id,starts_at+interval '1 hour',45,$1,false,$2) from bookings", [notify,note]);
const staffNotices = () => rows("select type,link from notifications where user_id=$1",[staff]);
const direct = (id=staff) => rows('select * from leap_conversation_list($1,$2)', [id,id===staff]);
const groupInbox = (id=staff) => rows('select * from leap_group_inbox($1,$2)', [id,id===staff]);
const apply = () => db.exec(migration);
const privacyPatch = read('supabase/migrations/20261218101902_restrict_booking_cancellation_reason.sql');
const withBookingAccess = () => db.exec(`
  grant select on public.bookings to authenticated,anon,service_role;
  alter table public.bookings enable row level security;
  grant usage on schema auth to authenticated;
  create policy participants on public.bookings for select to authenticated using
    (auth.uid() in (client_id,partner_client_id,partner2_client_id));
`);
const cancel = (reason='Cancelado pelo cliente') => scalar('select cancel_booking($1,$2)',[booking,reason]);
const review = approve => db.query('select review_late_cancel($1,$2)',[booking,approve]);
const balances = () => rows('select sessions_remaining from purchases order by id').then(result => result.map(r=>r.sessions_remaining));
const addPartnerPack = () => db.exec(`
  update bookings set partner_purchase_id=gen_random_uuid();
  insert into purchases select partner_purchase_id,3 from bookings;
`);
before(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create type booking_status as enum ('booked','confirmed','cancelled','no_show');
    create table profiles(id uuid primary key,full_name text,role text,access_blocked boolean default false,approval_status text default 'approved');
    create table trainers(id uuid primary key,profile_id uuid);
    create table trainer_settings(trainer_id uuid primary key,reschedule_cutoff_hours int,auto_confirm_bookings boolean,
      cancellation_window_hours int default 12,charge_late_cancel boolean default true);
    create table bookings(id uuid primary key,client_id uuid,partner_client_id uuid,partner2_client_id uuid,
      trainer_id uuid,session_type text,starts_at timestamptz,ends_at timestamptz,status booking_status,
      confirmed_at timestamptz,confirmed_by uuid,credit_charged boolean default true,purchase_id uuid default gen_random_uuid(),
      partner_purchase_id uuid,partner2_purchase_id uuid,cancelled_at timestamptz,cancelled_by uuid,
      cancellation_reason text,late_cancel_review text);
    create table purchases(id uuid primary key,sessions_remaining int);
    create table credit_transactions(purchase_id uuid references purchases(id),booking_id uuid references bookings(id),
      delta int,reason text,created_by uuid,notes text);
    create table trainer_blocked_times(trainer_id uuid,starts_at timestamptz,ends_at timestamptz);
    create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,body text,link text);
    create function is_admin() returns boolean language sql stable as $$
      select exists(select from public.profiles where id=auth.uid() and role in ('owner','trainer'))
    $$;
    create function _is_service_or_admin() returns boolean language sql stable as $$
      select auth.uid() is null or public.is_admin()
    $$;
    create function _trainer_is_accessible(uuid) returns boolean language sql stable as $$
      select exists(select from public.trainers where id=$1 and profile_id=auth.uid())
        or exists(select from public.profiles where id=auth.uid() and role='owner')
    $$;
    create function is_reserved_slot_blocked(uuid,uuid,timestamptz,timestamptz) returns boolean language sql as $$select false$$;
    insert into profiles(id,full_name,role) values
      ('${staff}','Admin','owner'),('${trainerProfile}','PT','trainer'),('${other}','Outro PT','trainer'),
      ('${client}','Cliente A','client'),('${partner}','Cliente B','client'),('${third}','Cliente C','client');
    insert into trainers values ('${trainer}','${trainerProfile}');
    insert into trainer_settings values ('${trainer}',0,true);
    insert into bookings(id,client_id,partner_client_id,trainer_id,session_type,starts_at,ends_at,status)
      values ('${booking}','${client}','${partner}','${trainer}','dupla',now()+interval '10 days',now()+interval '10 days 30 minutes','confirmed');
    insert into purchases select purchase_id,3 from bookings;
  `);
  // Real chat routing, triggers, notification handling and rescheduling RPCs.
  await db.exec(read('scripts/leap-chat.sql'));
  await db.exec(read('scripts/leap-chat-unify-joao.sql').split('with moved as')[0]);
  await db.exec(read('scripts/leap-chat-cancellations.sql').split('CREATE OR REPLACE FUNCTION')[0]);
  await db.exec(read('scripts/leap-reschedule-previous-time.sql'));
  await db.exec(read('scripts/leap-group-chat.sql'));
  await db.exec(read('tests/fixtures/chat-cancellation-rpcs.sql'));
  await db.exec(read('scripts/leap-conversation-list.sql'));
  await db.exec(read('supabase/migrations/20261214160150_preserve_client_reschedule_interval.sql'));
});
beforeEach(async () => { await db.exec('begin'); await actor(client); });
afterEach(async () => { await db.exec('rollback'); });
after(async () => { await db.close(); });

test('reproduces two notifications, then hides only the identical system copy without deleting it', async () => {
  await shift();
  assert.equal((await staffNotices()).length,2);
  assert.equal((await direct())[0].preview,'Sessão reagendada');
  assert.equal((await groupInbox())[0].preview,'Sessão reagendada');
  await apply();
  assert.equal(await count('leap_chat_messages'),1);
  assert.equal(await count('leap_private_chat_feed'),0);
  assert.equal((await direct()).length,0);
  assert.equal((await direct(client)).length,0);
  assert.equal((await rows('select * from leap_chat_inbox($1)',[staff])).length,0);
  assert.equal(await unread(),1);
  // A real private message about the SAME booking and instant remains private.
  await db.query("select leap_send_chat_message(gen_random_uuid(),client_id,$1,client_id,'Mensagem privada',id,starts_at) from bookings",[staff]);
  assert.equal((await direct())[0].preview,'Mensagem privada');
  assert.equal(Number((await direct())[0].unread),1);
  assert.equal(await unread(),2);
  assert.equal(await count('leap_group_chat_messages'),1);
});

test('a Duo cancellation used to alert the coach twice; migration hides only its exact automatic copy', async () => {
  await actor(partner);
  assert.equal(await cancel(),true);
  assert.equal((await staffNotices()).length,2);
  assert.equal((await direct())[0].id,partner);
  assert.equal((await direct())[0].preview,'Cancelamento de treino');
  assert.equal((await groupInbox())[0].preview,'Cancelamento de treino');
  assert.equal(await count('notifications',"type='chat_message' and user_id='"+client+"'"),1);
  const history=await rows('select * from leap_chat_messages');
  const alerts=await rows('select * from notifications order by id');
  await apply();
  assert.deepEqual(await rows('select * from leap_chat_messages'),history);
  assert.deepEqual(await rows('select * from notifications order by id'),alerts);
  assert.deepEqual(await direct(),[]);
  assert.deepEqual(await direct(partner),[]);
  assert.equal(await count('leap_private_chat_feed'),0);
  assert.equal(await unread(),1);
  assert.equal((await groupInbox())[0].preview,'Cancelamento de treino');
  // Distinct events never match even in the same minute or conversation.
  await db.exec("update leap_group_chat_messages set created_at=created_at+interval '1 millisecond'");
  assert.equal(await count('leap_private_chat_feed'),1);
  await db.query("update leap_group_chat_messages set created_at=now(),sender_id=$1",[client]);
  assert.equal(await count('leap_private_chat_feed'),1);
});

test('old private justifications and ordinary texts survive, without disclosing them to the group', async () => {
  await cancel('Motivo privado');
  await db.query("select leap_send_chat_message(gen_random_uuid(),client_id,$1,client_id,'Sem justificação indicada.',id,starts_at) from bookings",[staff]);
  await apply();
  assert.deepEqual(await rows('select kind,body from leap_private_chat_feed order by kind'),[
    {kind:'cancellation',body:'Motivo privado'},
    {kind:'message',body:'Sem justificação indicada.'},
  ]);
  assert.deepEqual(await rows('select body from leap_group_chat_messages'),[{body:'A sessão de grupo foi cancelada.'}]);
});

for (const [label,who] of [['Duo owner',client],['Duo partner',partner],['third Trio member',third]]) {
  test(label+' cancels once, with one coach alert, one notice per member and a private reason',async () => {
    await apply();
    const members=[client,partner];
    if(who===third){
      members.push(third);
      await db.query("update bookings set session_type='tripla',partner2_client_id=$1",[third]);
    }
    await actor(who);
    const start=await scalar('select starts_at from bookings');
    assert.equal(await cancel('Motivo confidencial'),true);
    assert.equal(await cancel('Repetição'),false);
    await actor(who===client ? partner : client);
    assert.equal(await cancel(),false);
    assert.deepEqual(await rows('select status,cancelled_by,cancellation_reason,credit_charged,late_cancel_review from bookings'),[
      {status:'cancelled',cancelled_by:who,cancellation_reason:'Motivo confidencial',credit_charged:false,late_cancel_review:null}
    ]);
    assert.deepEqual(await balances(),[4]);
    assert.deepEqual(await rows('select booking_id,delta,reason,created_by from credit_transactions'),[
      {booking_id:booking,delta:1,reason:'cancel_refund',created_by:who}
    ]);
    assert.equal(await count('leap_chat_messages'),0);
    assert.equal(await count('leap_group_chat_messages'),1);
    const [event]=await rows('select * from leap_group_chat_messages');
    assert.equal(event.sender_id,who);
    assert.equal(event.kind,'cancellation');
    assert.equal(event.booking_id,booking);
    assert.deepEqual(event.booking_starts_at,start);
    assert.equal(event.body,'A sessão de grupo foi cancelada.');
    assert.deepEqual(await staffNotices(),[{type:'chat_message',link:'/admin/mensagens?grupo='+event.group_id}]);
    assert.equal(await count('notifications'),members.length+1);
    assert.equal(await count('notifications',"title like '%confidencial%' or body like '%confidencial%' or link like '%confidencial%'"),0);
    const notices=await rows("select user_id from notifications where type='booking_cancelled'");
    assert.deepEqual(notices.map(n=>n.user_id).sort(),[...members].sort());
    assert.equal(await unread(),1);
    assert.equal(await unread(other),0);
    for (const id of members) {
      const inbox=await groupInbox(id);
      assert.equal(inbox.length,1);
      assert.equal(inbox[0].id,event.group_id);
      assert.equal(inbox[0].preview,'Cancelamento de treino');
      assert.equal(Number(inbox[0].unread),id===who?0:1);
    }
    if(who!==third) assert.deepEqual(await groupInbox(third),[]);
  });
}

for (const [label,who] of [['Owner',staff],['assigned PT',trainerProfile]]) {
  test(label+' cancellation retains the staff-authored group event and client notifications',async () => {
    await apply();
    await actor(who);
    assert.equal(await cancel('Cancelamento pelo PT — Aviso da equipa'),true);
    assert.equal(await cancel(),false);
    assert.deepEqual(await rows('select sender_id,kind,body from leap_group_chat_messages'),[
      {sender_id:staff,kind:'cancellation',body:'Aviso da equipa'}
    ]);
    assert.equal(await count('leap_chat_messages'),0);
    assert.deepEqual(await staffNotices(),[]);
    for (const id of [client,partner]) {
      assert.deepEqual(await rows("select type from notifications where user_id=$1 order by type",[id]),
        [{type:'booking_cancelled'},{type:'chat_message'}]);
    }
    assert.equal(await unread(),0);
  });
}

for (const type of ['individual','dupla','tripla']) {
  test(type+' cancellation without a complete group preserves private chat and refund',async () => {
    await apply();
    await db.query('update bookings set session_type=$1,partner_client_id=$2',[type,type==='tripla'?partner:null]);
    assert.equal(await cancel('Mensagem privada'),true);
    assert.equal(await count('leap_group_chat_messages'),0);
    assert.deepEqual(await rows('select client_id,sender_id,kind,body from leap_private_chat_feed'),[
      {client_id:client,sender_id:client,kind:'cancellation',body:'Mensagem privada'}
    ]);
    assert.deepEqual(await staffNotices(),[{type:'chat_message',link:'/admin/mensagens?cliente='+client}]);
    assert.deepEqual(await balances(),[4]);
    assert.equal(await unread(),1);
  });
}

test('late Duo cancellation keeps the debit until the coach reviews it and handles both legacy packs exactly once',async () => {
  await apply();
  await addPartnerPack();
  await db.exec("update bookings set starts_at=now()+interval '1 hour',ends_at=now()+interval '90 minutes'");
  await actor(partner);
  assert.equal(await cancel('Motivo privado'),true);
  assert.equal(await scalar('select late_cancel_review from bookings'),'pending');
  assert.equal(await scalar('select credit_charged from bookings'),true);
  assert.deepEqual(await balances(),[3,3]);
  assert.equal(await count('credit_transactions'),0);
  assert.deepEqual(await rows('select booking_id,sender_id from leap_group_chat_messages'),[{booking_id:booking,sender_id:partner}]);
  for (const id of [client,partner,other]) {
    await actor(id);
    await db.exec('savepoint before_review');
    await assert.rejects(review(true),/access denied/);
    await db.exec('rollback to savepoint before_review');
  }
  await actor(trainerProfile);
  await review(true);
  await review(true);
  assert.equal(await scalar('select late_cancel_review from bookings'),'approved');
  assert.deepEqual(await balances(),[4,4]);
  assert.equal(await count('credit_transactions',"delta=1 and reason='cancel_refund'"),2);
  await review(false);
  await review(false);
  assert.equal(await scalar('select late_cancel_review from bookings'),'rejected');
  assert.deepEqual(await balances(),[3,3]);
  assert.equal(await count('credit_transactions',"delta=-1 and reason='late_cancel'"),2);
  assert.equal(await count('leap_chat_messages'),0);
  assert.equal(await count('leap_group_chat_messages'),1);
  assert.equal(await count('notifications'),3);
});

test('neither an unrelated client nor another trainer can cancel or forge a group event',async () => {
  await apply();
  for(const name of ['anon','authenticated']) {
    assert.equal(await scalar("select has_table_privilege($1,'leap_group_chat_messages','INSERT')",[name]),false);
    assert.equal(await scalar("select has_function_privilege($1,'leap_notify_group_chat()','EXECUTE')",[name]),false);
  }
  for(const id of [third,other]) {
    await actor(id);
    await db.exec('savepoint before_cancel');
    await assert.rejects(cancel(),/access denied/);
    await db.exec('rollback to savepoint before_cancel');
  }
  assert.equal(await scalar('select status from bookings'),'confirmed');
  assert.deepEqual(await balances(),[3]);
  for(const table of ['credit_transactions','notifications','leap_chat_messages','leap_group_chat_messages']) {
    assert.equal(await count(table),0);
  }
});

test('a participant can read their booking but cannot extract a shared cancellation reason through direct queries',async()=>{
  await withBookingAccess();
  await apply();
  await actor(partner);
  await db.exec('set local role authenticated');
  assert.equal(await cancel('Justificação reservada'),true);
  await db.exec('reset role');
  await actor(client);
  await db.exec('set local role authenticated');
  assert.equal(await scalar('select cancellation_reason from bookings'),'Justificação reservada');
  await db.exec('reset role');
  await db.exec(privacyPatch);
  for (const role of ['anon','authenticated']) {
    assert.equal(await scalar("select has_column_privilege($1,'bookings','cancellation_reason','SELECT')",[role]),false);
    assert.equal(await scalar("select bool_and(has_column_privilege($1,attrelid,attnum,'SELECT')) from pg_attribute where attrelid='bookings'::regclass and attnum>0 and attname<>'cancellation_reason'",[role]),true);
  }
  await db.exec('set local role authenticated');
  const [row]=await rows('select id,starts_at,status,session_type,partner_client_id,partner2_client_id from bookings');
  assert.equal(row.status,'cancelled');assert.equal(row.id,booking);
  await db.exec('savepoint forbidden');
  await assert.rejects(rows('select cancellation_reason from bookings'), e=>e.code==='42501');
  await db.exec('rollback to savepoint forbidden; reset role');
  await actor(third);
  await db.exec('set local role authenticated');
  assert.equal(await count('bookings'),0);
  await db.exec('reset role; set local role service_role');
  assert.equal(await scalar('select cancellation_reason from bookings'),'Justificação reservada');
  await db.exec('reset role');
  if(process.env.LEAP_PRIVACY_ROLLBACK){
    await db.exec(read(process.env.LEAP_PRIVACY_ROLLBACK).replace(/^begin;$/m,'').replace(/^commit;$/m,''));
    for (const role of ['anon','authenticated']) {
      assert.equal(await scalar("select has_table_privilege($1,'bookings','SELECT')",[role]),true);
    }
    assert.equal(await scalar('select cancellation_reason from bookings'),'Justificação reservada');
  }
});

test('restricting the reason does not block authenticated rescheduling or cancelling a booking',async()=>{
  await withBookingAccess();
  await apply();
  await db.exec(privacyPatch);
  await db.exec('set local role authenticated');
  await shift();
  assert.equal(await cancel('Reservado'),true);
  await db.exec('reset role');
  assert.equal(await count('leap_group_chat_messages'),2);
  assert.equal(await count('leap_chat_messages'),0);
  assert.equal(await scalar('select cancellation_reason from bookings'),'Reservado');
});

test('the privacy patch fails closed if the initial booking grants or policies differ',async()=>{
  await db.exec('savepoint grants');
  await assert.rejects(db.exec(privacyPatch),/Unexpected booking access model/);
  await db.exec('rollback to savepoint grants');
  await withBookingAccess();
  await db.exec('revoke select on public.bookings from authenticated; savepoint restricted');
  await assert.rejects(db.exec(privacyPatch),/Unexpected booking grants/);
  await db.exec('rollback to savepoint restricted');
  assert.equal(await scalar("select has_table_privilege('authenticated','bookings','SELECT')"),false);
});

test('one client move sends one group message, one staff alert and no private copy', async () => {
  await apply();
  const original = (await rows('select * from bookings'))[0];
  await shift();
  const [event] = await rows('select * from leap_group_chat_messages');
  assert.equal(event.sender_id,client);
  assert.equal(event.booking_id,booking);
  assert.deepEqual(event.rescheduled_from,original.starts_at);
  assert.equal(event.booking_starts_at.getTime()-original.starts_at.getTime(),3600000);
  assert.equal(await count('leap_chat_messages'),0);
  assert.equal(await count('leap_group_chat_messages'),1);
  assert.deepEqual(await staffNotices(),[{type:'chat_message',link:'/admin/mensagens?grupo='+event.group_id}]);
  assert.equal(Number((await groupInbox(partner))[0].unread),1);
  assert.equal(Number((await groupInbox(client))[0].unread),0);
  assert.equal((await groupInbox(third)).length,0);
  assert.equal(await unread(),1);
  assert.equal(await unread(other),0);
  await db.query('insert into leap_group_chat_reads values($1,$2)',[event.id,partner]);
  assert.equal(await unread(),1);
  await db.query('insert into leap_group_chat_reads values($1,$2)',[event.id,staff]);
  assert.equal(await unread(),0);
  const updated = (await rows('select * from bookings'))[0];
  for (const key of ['id','client_id','partner_client_id','purchase_id','credit_charged']) assert.equal(updated[key],original[key]);
  assert.equal(updated.ends_at-updated.starts_at,1800000);
  await shift(0);
  assert.equal(await count('leap_group_chat_messages'),1);
  await shift();
  assert.equal(await count('leap_group_chat_messages'),2);
  assert.equal(await unread(),1);
});

test('staff rescheduling with no note sends just the group event and respects notify=false', async () => {
  await apply();
  await actor(trainerProfile);
  await admin('   ');
  await admin('Não enviar',false);
  assert.equal(await count('leap_chat_messages'),0);
  assert.equal(await count('leap_group_chat_messages'),1);
  assert.equal(await scalar('select sender_id from leap_group_chat_messages'),staff);
  assert.equal(await count('notifications'),2);
  assert.equal(await unread(),0);
});

test('an optional staff note is a separate private text and never appears in the group', async () => {
  await apply();
  await actor(staff);
  await admin('Só para ti');
  assert.deepEqual(await rows('select body,rescheduled_from from leap_private_chat_feed'),[{body:'Só para ti',rescheduled_from:null}]);
  assert.equal((await direct())[0].preview,'Só para ti');
  assert.deepEqual(await rows('select body from leap_group_chat_messages'),[{body:'Sessão reagendada'}]);
  assert.equal(await count('leap_group_chat_messages','rescheduled_from is not null'),1);
});

test('a trio uses only its own participants and a changed membership gets a new thread', async () => {
  await apply();
  await shift();
  await db.query("update bookings set session_type='tripla',partner2_client_id=$1",[third]);
  await shift();
  assert.equal(await count('leap_chat_messages'),0);
  assert.equal(await count('leap_group_chats'),2);
  assert.equal((await groupInbox(third)).length,1);
  assert.match((await groupInbox(third))[0].full_name,/^Trio/);
  assert.equal(await unread(),2);
});

for (const type of ['individual','dupla']) {
  test(type+' without a linked partner keeps the original private route', async () => {
    await apply();
    await db.query('update bookings set session_type=$1,partner_client_id=null',[type]);
    await shift();
    assert.equal(await count('leap_group_chat_messages'),0);
    assert.equal(await count('leap_private_chat_feed','rescheduled_from is not null'),1);
    assert.equal((await direct())[0].preview,'Sessão reagendada');
    assert.equal((await staffNotices()).length,1);
    assert.equal(await unread(),1);
    await actor(staff);
    await admin('Texto do PT');
    assert.equal(await count('leap_chat_messages','rescheduled_from is not null'),2);
    assert.equal(await count('leap_group_chat_messages'),0);
  });
}

test('old personalised notes, cancellations and non-matching historical events stay visible', async () => {
  await actor(staff);
  await admin('Informação privada');
  await actor(client);
  await shift();
  await db.exec("update leap_group_chat_messages set created_at=created_at+interval '1 millisecond' where sender_id='"+client+"'");
  await apply();
  assert.equal(await count('leap_private_chat_feed'),2);
  assert.deepEqual(await rows('select body,rescheduled_from from leap_private_chat_feed where sender_id=staff_id'),
    [{body:'Informação privada', rescheduled_from:null}]);
  assert.equal(await count('leap_chat_messages','rescheduled_from is not null'),2);
  assert.equal(await count('leap_group_chat_messages',"body like '%privada%'"),0);
  await db.query("select leap_send_chat_message(gen_random_uuid(),client_id,$1,client_id,'Motivo reservado',id,starts_at) from bookings",[staff]);
  await db.exec("update leap_chat_messages set kind='cancellation' where body='Motivo reservado'");
  assert.equal(await count('leap_private_chat_feed',"kind='cancellation'"),1);
  assert.equal(await count('leap_group_chat_messages',"kind='cancellation' and body not like '%reservado%'"),1);
});

test('the helper, view and counter are not public RPCs or client-readable data',async () => {
  await apply();
  for(const name of ['anon','authenticated']) {
    assert.equal(await scalar("select has_table_privilege($1,'leap_private_chat_feed','SELECT')",[name]),false);
    assert.equal(await scalar("select has_function_privilege($1,'leap_staff_chat_unread(uuid)','EXECUTE')",[name]),false);
    assert.equal(await scalar("select has_function_privilege($1,'leap_post_reschedule_chat(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,text)','EXECUTE')",[name]),false);
  }
  await actor(other);
  await assert.rejects(shift(),/access denied/);
});

test('a different booking change in the same minute cannot hide an individual event', async () => {
  await db.exec("update bookings set session_type='individual',partner_client_id=null");
  await shift();
  await db.query("update bookings set session_type='dupla',partner_client_id=$1",[partner]);
  await shift();
  await apply();
  assert.equal(await count('leap_private_chat_feed'),1);
  assert.equal(await count('leap_group_chat_messages'),1);
  assert.equal(await unread(),2);
});

test('52 unread group events can be read in two pages without counting another member’s receipts', async () => {
  await apply();
  await shift();
  await db.query("insert into leap_group_chat_messages(id,group_id,sender_id,body) select gen_random_uuid(),id,$1,'Mensagem '||n from leap_group_chats cross join generate_series(1,51) n",[partner]);
  assert.equal(await unread(),52);
  await db.query('insert into leap_group_chat_reads select id,$1 from leap_group_chat_messages order by created_at desc,id desc limit 50',[staff]);
  assert.equal(await unread(),2);
  await db.query('insert into leap_group_chat_reads select id,$1 from leap_group_chat_messages order by created_at desc,id desc offset 50',[staff]);
  assert.equal(await unread(),0);
  assert.equal(Number((await groupInbox(partner))[0].unread),1);
});

test('unexpected changes to the booking RPC abort the patch instead of partially replacing it', async () => {
  await db.exec("create or replace function public.reschedule_booking(p_old_booking_id uuid,p_starts_at timestamptz,p_duration_min int) returns uuid language sql security definer as $$select p_old_booking_id$$");
  await db.exec('savepoint before_patch');
  await assert.rejects(apply(),/Unexpected chat implementation/);
  await db.exec('rollback to savepoint before_patch');
  assert.equal(await scalar("select to_regclass('public.leap_private_chat_feed')"),null);
});

if (process.env.LEAP_CHAT_ROLLBACK) test('rollback restores exactly the original functions and keeps the new group history',async () => {
  const funcs = () => rows("select oid,prosrc,proacl from pg_proc where proname in ('reschedule_booking','reschedule_booking_admin','leap_conversation_list','leap_chat_inbox','cancel_booking','leap_notify_group_chat') order by oid");
  const baseline = await funcs();
  await apply();
  await shift();
  await actor(partner);
  assert.equal(await cancel('Motivo de teste'),true);
  const history=await rows('select * from leap_group_chat_messages order by id');
  assert.equal(history.length,2);
  await db.exec(read(process.env.LEAP_CHAT_ROLLBACK).replace(/^begin;$/m,'').replace(/^commit;$/m,''));
  assert.deepEqual(await funcs(),baseline);
  assert.deepEqual(await rows('select * from leap_group_chat_messages order by id'),history);
  assert.equal(await scalar('select cancellation_reason from bookings'),'Motivo de teste');
  assert.deepEqual(await balances(),[4]);
  assert.equal(await count('leap_chat_messages'),0);
});

// Apply to the isolated real chat fixture. Keep each migration in the test transaction.
const noticeFile='20261228200923_reschedule_client_notices.sql';
const inTx=sql=>sql.replace(/^begin;\s*/i,'').replace(/commit;\s*$/i,'');
async function setupNotices(kind){
  await apply();
  await actor(staff);
  await db.exec(`create table trainer_recurring_blocks(id uuid,trainer_id uuid,active boolean,day_of_week integer,start_time time,end_time time);
    create table trainer_recurring_block_skips(trainer_id uuid,skip_date date,recurring_id uuid);
    update bookings set starts_at=current_date+interval '4 days 08:00',ends_at=current_date+interval '4 days 08:30';`);
  if(kind==='individual')await db.exec("update bookings set session_type='individual',partner_client_id=null");
  if(kind==='tripla')await db.query("update bookings set session_type='tripla',partner2_client_id=$1",[third]);
  await db.exec(inTx(read('supabase/migrations/20261221173711_booking_change_requests.sql')));
  await db.exec(inTx(read('supabase/migrations/20261222133000_stability.sql').split('create index if not exists')[0]));
  await db.exec(inTx(read('supabase/migrations/20261228164242_admin_reschedule_session_overlap.sql')));
  await db.exec(inTx(read('supabase/migrations/'+noticeFile)));
}
const moveWithNotice=(note=null)=>scalar("select leap_admin_move(id,starts_at+interval '1 hour',30,false,false,$1) from bookings",[note]);
const decide=(who,act,id,time=null)=>scalar('select booking_change($1,$2,$3,'+(time||'null')+",'',$4)",[who,act,id,staff]);
const propose=()=>decide(staff,'ask',booking,"current_date+interval '6 days 11:15'");
for(const [kind,members] of [['individual',[client]],['dupla',[client,partner]],['tripla',[client,partner,third]]]){
 const thread=members.length===1?'leap_chat_messages':'leap_group_chat_messages';
 async function check(type,title){
   const ns=await rows('select user_id,title,body,link from notifications where type=$1',[type]);
   assert.deepEqual(ns.map(n=>n.user_id).sort(),[...members].sort());
   for(const n of ns){
     assert.equal(n.title,title);
     assert.match(n.link,members.length===1?/^\/app\/mensagens\?equipa=/:/^\/app\/mensagens\?grupo=/);
     assert.doesNotMatch(n.body,/privada|minutos|30 min|45 min/);
   }
   return ns;
 }
 test(kind+' direct move: one notice per account, structured chat even for stale silent clients',async()=>{
   await setupNotices(kind);
   assert.equal((await moveWithNotice()).id,booking);
   const ns=await check('booking_rescheduled','Sessão reagendada');
   const from=await scalar("select to_char(rescheduled_from at time zone 'Europe/Lisbon','HH24:MI') from "+thread);
   const to=await scalar("select to_char(booking_starts_at at time zone 'Europe/Lisbon','HH24:MI') from "+thread);
   assert.ok(ns[0].body.includes(from)&&ns[0].body.includes(to));
   assert.equal(await count('notifications'),members.length);
   assert.equal(await count(thread),1);
   await db.exec('select leap_admin_move(id,starts_at,30,true,false,null) from bookings');
   assert.equal(await count(thread),1);
   assert.equal(await count('notifications'),members.length);
   await moveWithNotice('Nota privada');
   assert.equal(await count(thread,'rescheduled_from is not null'),2);
   assert.equal(await count('leap_group_chat_messages',"body like '%privada%'"),0);
   assert.equal(await count('leap_chat_messages',"body like '%privada%'"),1);
   assert.equal(await count('notifications',"type='booking_rescheduled'"),members.length*2);
   assert.equal(await count('notifications'),members.length*2);
 });
 test(kind+' proposal and client acceptance include the deciding client, with no extra group copies',async()=>{
   await setupNotices(kind);
   const previous=await scalar('select starts_at::text from bookings');
   const ask=await propose();
   await check('booking_change_requested','Pedido de reagendamento');
   assert.equal(await scalar('select starts_at::text from bookings'),previous);
   assert.equal(await count(thread,'rescheduled_from is not null'),0);
   await decide(members.at(-1),'accept',ask.request);
   await check('booking_rescheduled','Sessão reagendada');
   assert.equal(await count('notifications'),members.length*2+1);
   assert.equal(await count(thread),2);
   assert.equal(await count(thread,'rescheduled_from is not null'),1);
   assert.equal(await count('notifications',"type='chat_message' and user_id='"+staff+"'"),1);
   assert.equal(await count('leap_chat_messages'),members.length===1?2:0);
   await db.exec('savepoint done');
   await assert.rejects(decide(client,'accept',ask.request));
   await db.exec('rollback to done');
   assert.equal(await count('notifications'),members.length*2+1);
 });
}
test('rejected proposals never announce a move, accepted counterproposals do',async()=>{
 await setupNotices('individual');
 await decide(client,'decline',(await propose()).request);
 assert.equal(await count('notifications',"type='booking_rescheduled'"),0);
 const alt=await decide(client,'counter',(await propose()).request,"current_date+interval '7 days 10:00'");
 await decide(staff,'accept',alt.request);
 assert.equal(await count('notifications',"type='booking_rescheduled'"),1);
 assert.equal(await count('leap_chat_messages','rescheduled_from is not null'),1);
});
test('failed notice rolls back the move, helpers are restricted, rollback restores previous behaviour',async()=>{
 await setupNotices('dupla');
 for(const role of ['anon','authenticated','service_role'])assert.equal(await count('pg_proc',"proname in ('leap_schedule_chat','leap_schedule_notices') and has_function_privilege('"+role+"',oid,'execute')"),0);
 const t=await scalar('select starts_at::text from bookings');
 await db.exec("savepoint blocked; alter table notifications add constraint reject_test check (type<>'booking_rescheduled')");
 await assert.rejects(moveWithNotice(),/reject_test/);
 await db.exec('rollback to blocked');
 assert.equal(await scalar('select starts_at::text from bookings'),t);
 assert.equal(await count('leap_group_chat_messages'),0);
 await db.exec(inTx(read('supabase/rollback/'+noticeFile)));
 await moveWithNotice();
 assert.equal(await count('notifications'),0);
});

