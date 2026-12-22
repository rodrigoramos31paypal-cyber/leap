const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs");
const {PGlite}=require(process.env.PGLITE_PATH||"@electric-sql/pglite");
test("Shared meal details require both permissions and active access",async()=>{
 const pg=new PGlite(),id='00000000-0000-0000-0000-000000000001';
 try{
 await pg.exec(`create role anon;create role authenticated;create role service_role;
 create table nutrition_orders(client_id uuid,status text,confirmed_at timestamptz,expires_at timestamptz,stripe_mode text);
 create table client_nutrition_plans(client_id uuid,plan jsonb);
 create table leap_coaching(client_id uuid,kind text,slot text,payload jsonb);
 insert into nutrition_orders values ('${id}','confirmed',now()-interval '1 day',now()+interval '1 day',null);
 insert into client_nutrition_plans values ('${id}','{"prefs":{"times":{"0":"08:00"},"omit":["secret"]},"eaten":{"0-0":"x"},"portions":{"0-0":{"factor":1.5}},"reference":{"kcal":1800}}');
 insert into leap_coaching values ('${id}','prefs','settings','{"food":true}');`);
 for(const f of ["20261222100500_leap_shared_meals.sql","20261222160000_shared_meal_details.sql"]) await pg.exec(fs.readFileSync("supabase/migrations/"+f,"utf8"));
 const read=async()=> (await pg.query(`select leap_shared_meals('${id}') as x`)).rows[0].x;
 assert.equal((await read()).plan.eaten,null);
 await pg.exec(`update leap_coaching set payload='{"food":true,"mealDetails":true}'`);
 const r=await read();assert.equal(r.plan.prefs.times[0],"08:00");assert.equal(r.plan.eaten["0-0"],"x");assert.equal(r.reference,null);assert.ok(!JSON.stringify(r).includes('secret'));
 await pg.exec(`update leap_coaching set payload='{"mealDetails":true}'`);assert.equal((await read()).plan,null);
 await pg.exec("update nutrition_orders set expires_at=now()");assert.equal(await read(),null);
 await pg.exec(fs.readFileSync("supabase/migrations/20261222100500_leap_shared_meals.sql","utf8"));
 }finally{await pg.close()}
});
