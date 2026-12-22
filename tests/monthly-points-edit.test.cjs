const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {PGlite}=require(process.env.MY_DAY_PGLITE||'@electric-sql/pglite')
test('Monthly points editor uses the same PT weight as ranking',async()=>{
 const db=new PGlite()
 try{
 await db.exec(`create schema leap_ranking;
 create role anon; create role authenticated; create role service_role;
 create table bookings(client_id uuid,partner_client_id uuid,partner2_client_id uuid,status text,starts_at timestamptz);
 create table activities(client_id uuid,status text,activity_date date);
 create table leap_ranking.activity_adjustments(client_id uuid,month_start date,delta int,updated_by uuid,updated_at timestamptz,primary key(client_id,month_start));
 CREATE OR REPLACE FUNCTION leap_ranking.month_totals(p_client uuid, p_start date, p_now timestamp with time zone)
 RETURNS TABLE(pt_done_month integer, extra_month integer, activities_total integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select counts.pt, counts.extra, greatest(0, (case when p_start >= date '2026-12-01' then 2 else 1 end) * counts.pt + counts.extra + coalesce(adj.delta, 0))
  from (
    select
      (select count(*)::int from public.bookings bk
       where (bk.client_id = p_client or bk.partner_client_id = p_client or bk.partner2_client_id = p_client)
         and bk.status in ('booked', 'confirmed')
         and bk.starts_at >= (p_start::timestamp at time zone 'Europe/Lisbon')
         and bk.starts_at < least(p_now, (p_start + interval '1 month') at time zone 'Europe/Lisbon')) as pt,
      (select count(*)::int from public.activities a
       where a.client_id = p_client and a.status = 'validated'
         and a.activity_date >= p_start and a.activity_date < (p_start + interval '1 month')::date) as extra
  ) counts
  left join leap_ranking.activity_adjustments adj
    on adj.client_id = p_client and adj.month_start = p_start;
$function$
;
 create function public.get_admin_client_month_activities(uuid,uuid) returns table(total int,editable boolean) language sql as $$select activities_total,$2 is not null from leap_ranking.month_totals($1,date '2026-12-01',now())$$;
 insert into bookings(client_id,status,starts_at) select '00000000-0000-4000-8000-000000000001','confirmed','2026-12-02' from generate_series(1,8);
 insert into activities select '00000000-0000-4000-8000-000000000001','validated','2026-12-02' from generate_series(1,5);`)
 const run=async q=>(await db.query(q.replaceAll('now()', "timestamptz '2026-12-21 16:00+00'"))).rows[0].v
 const id="'00000000-0000-4000-8000-000000000001'"
 const install=async folder=>db.exec(fs.readFileSync('supabase/'+folder+'/20261221162731_fix_monthly_points_edit.sql','utf8').replaceAll('now()', "timestamptz '2026-12-21 16:00+00'"))
 const save=(a,b,actor=id)=>run(`select set_admin_client_month_activities(${id},${actor},'2026-12-01',${a},${b}) v`)
 const total=()=>run(`select activities_total v from leap_ranking.month_totals(${id},'2026-12-01',now())`)
 await install('rollback')
 assert.equal(await total(),21);assert.equal(await save(21,22),'ok');assert.equal(await total(),30)
 await install('migrations')
 assert.equal(await total(),30);assert.equal(await save(21,22),'stale');assert.equal(await save(30,22,'null'),'denied')
 for(const n of [22,22,0,21,22]){assert.equal(await save(await total(),n),'ok');assert.equal(await total(),n)}
 await db.exec(`insert into activities values (${id},'validated','2026-12-21')`)
 assert.equal(await total(),23)
 }finally{await db.close()}
})
