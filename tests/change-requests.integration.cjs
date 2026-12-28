const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs')
const {PGlite}=require(process.env.PGLITE_PATH||'@electric-sql/pglite')
test('Pedidos privados, reserva, decisões, grupos, expiração e créditos',async()=>{
 const db=new PGlite(),id=i=>"'00000000-0000-4000-8000-00000000000"+i+"'"
 const val=async sql=>(await db.query('select '+sql+' as v')).rows[0].v
 const action=(a,op,r,time='null')=>val("booking_change("+id(a)+",'"+op+"', '"+r+"',"+time+",'',"+id(1)+")")
 const ask=()=>val("booking_change("+id(1)+",'ask',"+id(4)+",current_date+interval '4 days 12 hours','teste',"+id(1)+")")
 try{
 await setup(db,id)
 const original=await val('(select starts_at::text from bookings)')
 let r=await ask()
 assert.equal(await val('(select starts_at::text from bookings)'),original)
 assert.equal(await val('(select count(*)::int from public_busy_times)'),2)
 await assert.rejects(ask(),/duplicate/)
 await assert.rejects(action(3,'accept',r.request))
 await assert.rejects(action(1,'accept',r.request))
 await assert.rejects(db.exec(`insert into bookings select gen_random_uuid(),trainer_id,client_id,null,null,session_type,status,current_date+interval '4 days 12 hours 10 minutes',current_date+interval '4 days 13 hours' from bookings`),/reservado/)
 await action(2,'decline',r.request)
 assert.equal(await val('(select count(*)::int from public_busy_times)'),1)
 r=await ask()
 const alt=await action(2,'counter',r.request,"current_date+interval '6 days 10 hours'")
 await assert.rejects(action(2,'accept',r.request))
 await action(1,'accept',alt.request)
 assert.equal(await val("(select credit_charged and ends_at-starts_at=interval '30 minutes' and starts_at=current_date+interval '6 days 10 hours' from bookings)"),true)
 await db.exec(`update bookings set partner_client_id=${id(3)},session_type='dupla';truncate direct`)
 r=await ask()
 assert.equal(await val('(select count(*)::int from leap_group_chat_messages)'),1)
 assert.equal(await val('(select count(*)::int from direct)'),0)
 await db.exec("update booking_change_requests set created_at=now()-interval '26 hours' where state='pending'")
 await action(1,'remind',r.request);await action(1,'remind',r.request)
 assert.equal(await val('(select count(*)::int from leap_group_chat_messages)'),2)
 await action(3,'accept',r.request)
 await assert.rejects(action(2,'decline',r.request))
 await db.exec("update bookings set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day'")
 r=await ask()
 await db.exec("update booking_change_requests set expires_at=now()-interval '1 minute' where state='pending'")
 await assert.rejects(action(3,'accept',r.request))
 assert.equal(await val('(select count(*)::int from public_busy_times)'),1)
 r=await ask()
 await db.exec("update bookings set status='cancelled'")
 assert.equal(await val('(select count(*)::int from public_busy_times)'),0)
 await db.exec(fs.readFileSync('supabase/rollback/20261221173711_booking_change_requests.sql','utf8'))
 assert.equal(await val('(select count(*)::int from public_busy_times)'),0)
 }finally{await db.close()}
})

async function setup(db,id){
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid,role text,access_blocked boolean default false,approval_status text default 'approved');
 insert into profiles(id,role) values(${id(1)},'owner'),(${id(2)},'client'),(${id(3)},'client');
 create table trainers(id uuid,profile_id uuid);insert into trainers values(${id(5)},${id(1)});
 create table bookings(id uuid primary key,trainer_id uuid,client_id uuid,partner_client_id uuid,partner2_client_id uuid,session_type text,status text,starts_at timestamptz,ends_at timestamptz,credit_charged boolean default true);
 insert into bookings values(${id(4)},${id(5)},${id(2)},null,null,'individual','confirmed',current_date+interval '3 days',current_date+interval '3 days 30 minutes');
 create table trainer_blocked_times(trainer_id uuid,starts_at timestamptz,ends_at timestamptz);
 create table trainer_recurring_blocks(id uuid,trainer_id uuid,active boolean,day_of_week integer,start_time time,end_time time);
 create table trainer_recurring_block_skips(trainer_id uuid,skip_date date,recurring_id uuid);
 create table leap_group_chats(id uuid,staff_id uuid);insert into leap_group_chats values(${id(6)},${id(1)});
 create table leap_group_chat_messages(id uuid,group_id uuid,sender_id uuid,body text);
 create table direct(body text);
 create function leap_send_chat_message(uuid,uuid,uuid,uuid,text,uuid,timestamptz) returns void language sql as $$insert into public.direct values($5)$$;
 create function leap_group_for_booking(uuid) returns uuid language sql as $$select ${id(6)}::uuid from public.bookings where id=$1 and partner_client_id is not null$$;
 create function is_reserved_slot_blocked(uuid,uuid,timestamptz,timestamptz) returns boolean language sql as $$select false$$;`)
 await db.exec(fs.readFileSync('supabase/migrations/20261221173711_booking_change_requests.sql','utf8'))
}

// The older five-argument RPC predates the migrations shipped in this repo.
// Use its actual overlap predicate in the isolated fixture. No remote connections.
test('owner drag: overlap on request, acceptance and direct, protected alternatives and rollback',async()=>{
 const db=new PGlite(),id=i=>"'00000000-0000-4000-8000-00000000000"+i+"'"
 const val=async sql=>(await db.query('select '+sql+' as v')).rows[0].v
 const action=(a,op,r,time='null')=>val("booking_change("+id(a)+",'"+op+"', '"+r+"',"+time+",'',"+id(1)+")")
 const ask=()=>val("booking_change("+id(1)+",'ask',"+id(4)+",current_date+interval '4 days 8 hours 30 minutes','teste',"+id(1)+")")
 try{
 await setup(db,id)
 await db.exec(`create schema auth;
 create function auth.uid() returns uuid language sql as $$select current_setting('fixture.uid')::uuid$$;
 set fixture.uid=${id(1)};
 create function is_admin() returns boolean language sql as $$select auth.uid()=${id(1)}::uuid$$;
 insert into bookings(id,trainer_id,client_id,session_type,status,starts_at,ends_at) values
 (${id(7)},${id(5)},${id(3)},'individual','confirmed',current_date+interval '4 days 8 hours',current_date+interval '4 days 8 hours 45 minutes');`)
 const direct=(forced=false)=>val(`reschedule_booking_admin(${id(4)},current_date+interval '4 days 8 hours 30 minutes',30,false,${forced})`)
 const stub=`create function public.reschedule_booking_admin(p_old_booking_id uuid,p_starts_at timestamptz,p_duration_min int,p_notify_client boolean,p_force boolean)
 returns uuid language plpgsql as $$
 declare v_actor uuid:=auth.uid(); v_trainer uuid:=${id(5)}; v_ends_at timestamptz:=p_starts_at+make_interval(mins=>p_duration_min);
 begin
  if not is_admin() then raise exception 'access denied';end if;
  if not coalesce(p_force,false) and exists(select from trainer_blocked_times where starts_at<v_ends_at and ends_at>p_starts_at) then raise exception 'ocupado' using errcode='P0098';end if;
  if not coalesce(p_force, false) and exists (
    select 1 from bookings
    where trainer_id = v_trainer
      and id <> p_old_booking_id and starts_at<v_ends_at and ends_at>p_starts_at
  ) then raise exception 'sobrepor' using errcode='P0099';end if;
  update bookings set starts_at=p_starts_at,ends_at=v_ends_at where id=p_old_booking_id;
  return p_old_booking_id;
 end;$$;`
 await db.exec(process.env.LEAP_ADMIN_MOVE_FIXTURE?fs.readFileSync(process.env.LEAP_ADMIN_MOVE_FIXTURE,'utf8'):stub)
 const snapshot=async i=>val(`(select to_jsonb(b) from bookings b where id=${id(i)})`)
 const original=await snapshot(4), adjacent=await snapshot(7)
 await assert.rejects(ask(),/unavailable/)
 await assert.rejects(direct(),e=>e.code==='P0099')
 const up=fs.readFileSync('supabase/migrations/20261228164242_admin_reschedule_session_overlap.sql','utf8')
 const down=fs.readFileSync('supabase/rollback/20261228164242_admin_reschedule_session_overlap.sql','utf8')
 await db.exec(up)
 await assert.rejects(val(`booking_change(${id(2)},'ask',${id(4)},current_date+interval '4 days 8 hours 30 minutes','',${id(2)})`),/denied/)
 const r=await ask()
 assert.deepEqual(await snapshot(4),original)
 await assert.rejects(ask(),/duplicate/)
 await assert.rejects(action(2,'counter',r.request,"current_date+interval '4 days 8 hours 15 minutes'"),/session_conflict/)
 await assert.rejects(action(3,'accept',r.request))
 await action(2,'accept',r.request)
 const moved=await snapshot(4)
 assert.equal(Date.parse(moved.ends_at)-Date.parse(moved.starts_at),30*60000)
 assert.equal(moved.credit_charged,true)
 assert.equal(await val(`(select starts_at=current_date+interval '4 days 8 hours 30 minutes' from bookings where id=${id(4)})`),true)
 await db.exec(`update bookings set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day' where id=${id(4)};
 insert into trainer_blocked_times values(${id(5)},current_date+interval '4 days 8 hours 50 minutes',current_date+interval '4 days 9 hours');`)
 await assert.rejects(ask(),/unavailable/)
 await assert.rejects(direct(),e=>e.code==='P0098')
 await db.exec('truncate trainer_blocked_times')
 await direct()
 assert.deepEqual(await snapshot(4),moved)
 assert.deepEqual(await snapshot(7),adjacent)
 await db.exec(`update bookings set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day' where id=${id(4)}`)
 await db.exec(down)
 await assert.rejects(ask(),/unavailable/)
 await assert.rejects(direct(),e=>e.code==='P0099')
 assert.deepEqual(await snapshot(7),adjacent)
 }finally{await db.close()}
})
