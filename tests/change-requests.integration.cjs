const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs')
const {PGlite}=require(process.env.PGLITE_PATH||'@electric-sql/pglite')
test('Pedidos privados, reserva, decisões, grupos, expiração e créditos',async()=>{
 const db=new PGlite(),id=i=>"'00000000-0000-4000-8000-00000000000"+i+"'"
 const val=async sql=>(await db.query('select '+sql+' as v')).rows[0].v
 const action=(a,op,r,time='null')=>val("booking_change("+id(a)+",'"+op+"', '"+r+"',"+time+",'',"+id(1)+")")
 const ask=()=>val("booking_change("+id(1)+",'ask',"+id(4)+",current_date+interval '4 days 12 hours','teste',"+id(1)+")")
 try{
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
