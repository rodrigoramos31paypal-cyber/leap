const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs");
const {PGlite}=require(process.env.PGLITE_PATH||"@electric-sql/pglite");
test("LEAP+ · intenção sem cobrança após seis meses",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
 create table nutrition_orders(id uuid primary key default gen_random_uuid(),client_id uuid default auth.uid(),status text default 'confirmed',amount_cents integer default 2490,reference text,confirmed_at timestamptz,expires_at timestamptz,stripe_mode text);
 insert into nutrition_orders(reference,confirmed_at,expires_at) values ('LEAP',now()-interval '5 months',now()+interval '7 months');`);
 await pg.exec(fs.readFileSync("supabase/migrations/20261222150000_leap_renewal_choice.sql","utf8"));
 const read=async s=>(await pg.query("select "+s+" as result")).rows[0].result;
 const prompt="leap_renewal_choice()";
 assert.equal(await read(prompt),null);
 await pg.exec("update nutrition_orders set confirmed_at=now()-interval '6 months 1 day',expires_at=now()+interval '5 months'");
 assert.equal(await read(prompt),"LEAP");
 assert.equal(await read("leap_renewal_choice('OTHER',true)"),null);
 assert.equal(await read("leap_renewal_choice('LEAP',true)"),"saved");
 assert.equal(await read(prompt),null);
 assert.equal(await read("leap_renewal_choice('LEAP',false)"),null);
 assert.equal(await read("(select count(*)::int from nutrition_orders where status='confirmed' and amount_cents=2490)"),1);
 assert.equal(await read("has_function_privilege('anon','public.leap_renewal_choice(text,boolean)','execute')"),false);
 await pg.exec("truncate leap_renewal_choices;update nutrition_orders set amount_cents=0");
 assert.equal(await read(prompt),null);
 await pg.exec("update nutrition_orders set amount_cents=2490");
 assert.equal(await read("leap_renewal_choice('LEAP',false)"),"saved");
 assert.equal(await read(prompt),null);
 }finally{await pg.close()}
});
