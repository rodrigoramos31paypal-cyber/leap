const fs=require('node:fs');const {PGlite}=require(process.env.MY_DAY_PGLITE||'/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite');
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',client='00000000-0000-4000-8000-000000000003',trainer='00000000-0000-4000-8000-000000000004';
async function setup(folder,migrationCount=3){const db=new PGlite(folder);await db.exec(`create role anon;create role authenticated;create schema auth;create table public.profiles(id uuid primary key,role text,access_blocked boolean default false);create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid()to authenticated;
create table public.trainers(id uuid primary key);insert into trainers values('${trainer}');
create table trainer_blocked_times(id uuid primary key default gen_random_uuid(),trainer_id uuid,starts_at timestamptz not null,ends_at timestamptz not null,reason text);
create table trainer_recurring_blocks(id uuid primary key default gen_random_uuid(),trainer_id uuid,day_of_week int,start_time time,end_time time,reason text,active boolean default true);
create table trainer_recurring_block_skips(id uuid primary key default gen_random_uuid(),trainer_id uuid,skip_date date,unique(trainer_id,skip_date));
create view public_blocked_times as select trainer_id,starts_at,ends_at from trainer_blocked_times;create view public_recurring_blocks as select id,trainer_id,day_of_week,start_time,end_time from trainer_recurring_blocks where active;create view public_recurring_block_skips as select trainer_id,skip_date from trainer_recurring_block_skips;
-- Exact production predicate exercised independently of payments/notifications.
create function public.create_booking(p_trainer_id uuid,v_local_start timestamp)returns boolean language sql as $$select exists(select 1 from trainer_recurring_blocks rb where rb.trainer_id=p_trainer_id and rb.day_of_week=extract(dow from v_local_start)::int and not exists(select 1 from trainer_recurring_block_skips s where s.trainer_id=p_trainer_id and s.skip_date = v_local_start::date))$$;
insert into profiles values('${owner}','owner',false),('${other}','owner',false),('${client}','client',false);`);
for(const file of ['20261210010253_private_my_day.sql','20261210105008_private_calendar_details.sql','20261210105014_private_productivity.sql'].slice(0,migrationCount))await db.exec(fs.readFileSync(file==='20261210010253_private_my_day.sql'?'tests/fixtures/private-my-day-baseline.sql':'supabase/migrations/'+file,'utf8'));
async function actor(id){await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`)}
await actor(owner);return {db,actor,call:async(name,action,p)=>(await db.query(`select public.${name}($1,$2)as result`,[action,JSON.stringify(p)])).rows[0].result,today:(await db.query(`select (now() at time zone 'Europe/Lisbon')::date::text as d`)).rows[0].d};}

module.exports={setup,owner,other,client,trainer};
