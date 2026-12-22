// No external requests. Production SQL in PGlite, real Stripe serialization,
// signature verification and webhook handler, isolated HTTP transport.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const Stripe = require("stripe");
const {PGlite} = require(process.env.PGLITE_PATH || "/tmp/leap-my-day-tools/node_modules/@electric-sql/pglite");
const {randomUUID} = require("node:crypto");
const {renderToStaticMarkup} = require("react-dom/server");
const migration = "20261218165031_nutrition_stripe_checkout.sql";
const buyer=randomUUID(), other=randomUUID(), owner=randomUUID(), manual=randomUUID();
const path = "/app/o-meu-dia/compra";
const sandbox = {
  NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_APP_URL:"http://localhost:3000",
  NUTRITION_STRIPE_ENABLED:"true", NUTRITION_STRIPE_KEY:"rk_test_Fixture",
  NUTRITION_STRIPE_WEBHOOK_SECRET:"whsec_LocalFixture",NUTRITION_STRIPE_PAYMENT_CONFIGURATION:"pmc_Fixture"
};
Object.assign(process.env,sandbox);
function load(file, mocks={}) {
  const output=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true
  }}).outputText;
  const ex={};
  new Function("exports","require",output)(ex,k=>k==="server-only"?{}:mocks[k]??require(k));
  return ex;
}
const config=load("lib/nutrition/stripe-config.ts");
const price=load("lib/nutrition/price.ts");
const utils=load("lib/utils.ts");
const Link=({prefetch, ...props})=>require("react").createElement("a",props);
const baseProfile={id:buyer,role:"client",approval_status:"approved",access_blocked:false};

test("Stripe só na Nutrição Livre · sessão, pagamento e acesso",async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const query=async(q,args)=>(await db.query(q,args)).rows;
  const val=async(q,args)=>(await query(q,args))[0].v;
  const service=()=>db.exec("reset role; set role service_role");
  const user=async id=>{await db.exec("reset role; set role authenticated");await query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const get=async id=>(await query("select * from nutrition_orders where id=$1",[id]))[0];
  const decide=(id,decision)=>val("select decide_nutrition_order($1,$2,$3) v",[id,owner,decision]);
  const start=id=>val("select start_nutrition_stripe($1,'test') v",[id]);
  const active=()=>val("select has_nutrition_access() v");
  const total=()=>val("select nutrition_stripe_totals() v");
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated,service_role;
    create type payment_method as enum('manual_mbway','manual_revolut','manual_cash');
    create table profiles(id uuid primary key, role text, approval_status text default 'approved',
      access_blocked boolean default false, banned boolean default false);
    create table notifications(user_id uuid, type text, title text, body text, link text);
    grant select on profiles to authenticated;
    grant select,update on profiles to service_role;
    grant select,insert on notifications to service_role;
    insert into profiles(id,role) values
      ('${buyer}','client'),('${other}','client'),('${manual}','client'),('${owner}','owner');
  `);
  const migrate=name=>db.exec(fs.readFileSync("supabase/migrations/"+name,"utf8"));
  await migrate("20261218153826_client_nutrition_access.sql");
  await migrate("20261218153833_client_nutrition_planner.sql");
  const old=await val("select start_nutrition_order($1,'manual_revolut') v",[manual]);
  await migrate(migration);
  await service();
  const apiCalls=[],sessions=new Map(),intents=new Map();
  let failed=false, duplicate=false, wrongUrl=false;
  async function transport(url,opts){
    const p=new URL(url).pathname, args=new URLSearchParams(opts.body);
    const key=new Headers(opts.headers).get("idempotency-key");
    apiCalls.push({p,key,args,method:opts.method});
    const respond=data=>Response.json(data);
    if(p==="/v1/checkout/sessions"&&opts.method==="POST"){
      const id=args.get("client_reference_id"), sid="cs_test_"+id.replaceAll("-","");
      if(sessions.has(sid)) duplicate=true;
      const s={object:"checkout.session",livemode:false,id:sid,payment_status:"unpaid",mode:"payment",amount_total:2490,
        currency:"eur",status:"open",metadata:{product:args.get("metadata[product]"),order:args.get("metadata[order]")},
        client_reference_id:id,url:"https://checkout.stripe.com/c/pay/"+sid};
      sessions.set(sid,s);
      return respond(wrongUrl?{...s,url:"https://checkout.stripe.com.invalid/"}:s);
    }
    const data=sessions.get(p.split("/").pop())??intents.get(p.split("/").pop());
    assert.ok(data,"unexpected Stripe API path "+p);
    return respond(data);
  }
  class LocalStripe extends Stripe {
    constructor(key,opts){assert.equal(key,sandbox.NUTRITION_STRIPE_KEY);super(key,{...opts,httpClient:Stripe.createFetchHttpClient(transport)});}
  }
  const dbModule={createAdminClient:()=>({rpc:async(name,params)=>{
    assert.ok(["start_nutrition_stripe","bind_nutrition_stripe","apply_nutrition_stripe"].includes(name));
    if(failed&&name==="apply_nutrition_stripe")return {error:true};
    const args=Object.keys(params).map((k,i)=>k+"=>$"+(i+1)).join(",");
    return {data:await val("select "+name+"("+args+") v",Object.values(params))};
  }})};
  const stripe=load("lib/nutrition/stripe.ts",{"stripe":LocalStripe,"./price":price,"./stripe-config":config,"@/lib/supabase/server":dbModule});
  const route=load("app/api/webhooks/nutrition-stripe/route.ts",{"@/lib/nutrition/stripe":stripe});
  const actions=(profile=baseProfile,auth=buyer,limit=true)=>load("app/app/o-meu-dia/purchase.ts",{
    "@/lib/nutrition/stripe-config":config,"@/lib/nutrition/stripe":stripe,"@/lib/rate-limit":{rateLimit:async()=>({success:limit})},
    "@/lib/supabase/server":{...dbModule,getAuthUser:async()=>({id:auth}),getCurrentProfile:async()=>profile},
    "next/cache":{},"next/navigation":{redirect:p=>{throw Error(p)}},"@/lib/audit":{}
  });
  const sign=(payload,age=0)=>Stripe.webhooks.generateTestHeaderString({payload,
    secret:sandbox.NUTRITION_STRIPE_WEBHOOK_SECRET,timestamp:Math.floor(Date.now()/1000)-age});
  const send=async(event,signature)=>{
    const payload=JSON.stringify(event);
    return (await route.POST(new Request("http://localhost/api/webhooks/nutrition-stripe",{method:"POST",
      body:payload,headers:{"stripe-signature":signature??sign(payload)}}))).status;
  };
  const makeEvent=(obj,type="checkout.session.completed")=>({id:"evt_"+randomUUID().replaceAll("-",""),
    type,object:"event",livemode:false,data:{object:obj}});
  const pay=s=>{
    const intent="pi_"+s.id.slice(8);
    Object.assign(s,{status:"complete",payment_status:"paid",payment_intent:intent,url:null});
    intents.set(intent,{id:intent,status:"succeeded",metadata:s.metadata,currency:"eur",livemode:false,amount_received:2490,
      latest_charge:{id:"ch_Fixture",paid:true,captured:true,amount_captured:2490,currency:"eur",payment_intent:intent,
        payment_method_details:{type:"mb_way"},amount_refunded:0,metadata:s.metadata,balance_transaction:{currency:"eur",fee:62}}});
    return makeEvent(s);
  };
  const render=async(retorno,client=buyer)=>{
    await user(client);
    const access=load("lib/nutrition/access.ts",{"./price":price,"@/lib/supabase/server":{
      getCurrentProfile:async()=>({...baseProfile,id:client}),createClient:async()=>({rpc:()=>({maybeSingle:async()=>({
        data:JSON.parse(JSON.stringify((await query("select * from current_nutrition_order()"))[0]??null))})})})}});
    const screen=load("app/app/o-meu-dia/compra/page.tsx",{
      "next/link":{__esModule:true,default:Link},"@/lib/utils":utils,"@/lib/nutrition/price":price,
      "@/lib/nutrition/access":access,"@/lib/nutrition/stripe-config":config,
      "../../compras/[id]/manual/payment-steps":{PaymentSteps:()=>"Transferência manual"},
      "../purchase":{},"./stripe-button":load("app/app/o-meu-dia/compra/stripe-button.tsx",{
        "next/navigation":{useRouter:()=>({})},"../purchase":{}})
    });
    try{return renderToStaticMarkup(await screen.default({searchParams:Promise.resolve({retorno})}));}
    finally{await service();}
  };
  const admin=async record=>{
    const page=load("app/admin/pagamentos/nutricao/page.tsx",{
      "./order-card":load("app/admin/pagamentos/nutricao/order-card.tsx",{"@/lib/utils":utils,"./actions":{decideNutritionOrder:async()=>{}}}),
      "next/link":{__esModule:true,default:"a"},"@/lib/utils":utils,"@/lib/authz":{requireOwner:async()=>({id:owner})},
      "@/components/pagination":{Pagination:()=>null},"./actions":{decideNutritionOrder:async()=>{}},
      "@/lib/supabase/server":{createAdminClient:()=>({rpc:async()=>({data:await total()}),
        from:()=>({select(){return this},in(){return this},order(){return this},
          range:async()=>({data:[{...record,client:{full_name:"Teste"}}],count:1})})})}
    });
    return renderToStaticMarkup(await page.default({searchParams:Promise.resolve({})}));
  };

  let s,evt,id;
  await t.test("apenas configuração dedicada e credenciais restritas, sem misturar teste e produção",async()=>{
    assert.equal(config.nutritionCheckoutMode(),"stripe");
    for(const name of ["NUTRITION_STRIPE_KEY","NUTRITION_STRIPE_PAYMENT_CONFIGURATION","NUTRITION_STRIPE_WEBHOOK_SECRET","NEXT_PUBLIC_APP_URL","NEXT_PUBLIC_SUPABASE_URL"]){
      process.env[name]="https://leapfitnesstudio.com";
      assert.equal(config.nutritionCheckoutMode(),"unavailable");Object.assign(process.env,sandbox);
    }
    assert.match(await render(),/Pagar com a Stripe/);
    assert.doesNotMatch(await render(),/pagar manualmente|Transferência manual/);
    assert.match(await render(undefined,manual),/Transferência manual/);
    assert.equal(await start(manual),null);
    assert.equal(await decide(old,"confirm"),true);
    assert.equal(await start(manual),null);
    await user(manual);assert.equal(await active(),true);await service();
  });
  await t.test("autenticação, bloqueios, limite e proteção de funções e colunas privadas",async()=>{
    await assert.rejects(actions(baseProfile,other).startNutritionStripe(),/login/);
    await assert.rejects(actions().startNutritionPurchase(new FormData()),/compra/);
    for(const profile of [{...baseProfile,access_blocked:true},{...baseProfile,role:"owner"},{...baseProfile,approval_status:"pending"}])
      assert.ok((await actions(profile).startNutritionStripe()).error);
    assert.ok((await actions(baseProfile,buyer,false).startNutritionStripe()).error);
    assert.equal(apiCalls.length,0);
    await assert.rejects(start(owner),/unavailable/);
    await query("update profiles set banned=true where id=$1",[buyer]);
    await assert.rejects(start(buyer),/unavailable/);
    await query("update profiles set banned=false where id=$1",[buyer]);
    for(const role of ["anon","authenticated"]){
      await db.exec("reset role; set role "+role);
      await assert.rejects(start(buyer),/permission denied/);
      await assert.rejects(total(),/permission denied/);
      await assert.rejects(query("select stripe_session from nutrition_orders"),/permission denied/);
      await assert.rejects(query("select * from nutrition_stripe_events"),/permission denied/);
      assert.equal(await val("select count(*)::int v from pg_proc where proname like '%nutrition_stripe%' and has_function_privilege(current_user,oid,'execute')"),0);
    }
    await service();
  });
  await t.test("sessão exclusiva, 24,90 EUR, 12 meses sem renovação, sem dados pessoais nem créditos",async()=>{
    const result=await actions().startNutritionStripe();
    s=[...sessions.values()][0];assert.ok(s);id=s.metadata.order;
    assert.equal(result.url,s.url);assert.equal(s.metadata.product,"leap_nutrition_12m");
    const {args,key}=apiCalls[0];
    assert.equal(key,"leap-nutrition-"+id);
    assert.equal(args.get("line_items[0][price_data][unit_amount]"),"2490");
    assert.equal(args.get("line_items[0][price_data][currency]"),"eur");
    assert.equal(args.get("mode"),"payment");assert.equal(args.get("payment_method_configuration"),"pmc_Fixture");
    assert.equal(args.get("managed_payments[enabled]"),"false");
    assert.match(args.get("integration_identifier"),/^leap_nutrition_[a-z]{8}$/);
    assert.equal(args.get("success_url"),sandbox.NEXT_PUBLIC_APP_URL+path+"?retorno=aguardar");
    assert.equal(args.get("payment_intent_data[metadata][order]"),id);
    for(const word of [buyer,"email","phone","pack","payment_method_types","recurring"])assert.ok(!args.toString().includes(word));
    assert.deepEqual(await start(buyer),{id,session:s.id});
    assert.equal((await actions().startNutritionStripe()).url,s.url);
    assert.equal(duplicate,false);assert.equal(sessions.size,1);
    assert.equal(await val("select bind_nutrition_stripe($1,$2,'test','cs_test_wrong') v",[id,buyer]),false);
    assert.equal(await val("select bind_nutrition_stripe($1,$2,'test',$3) v",[id,other,s.id]),false);
    await assert.rejects(decide(id,"confirm"),/nutrition_provider/);
    await assert.rejects(decide(id,"reject"),/nutrition_provider/);
    assert.doesNotMatch(await admin(await get(id)),/Confirmar e ativar|Rejeitar/);
    assert.match(await render("voltar"),/Retomar pagamento/);
    assert.match(await render("aguardar"),/A confirmar o pagamento/);
    assert.doesNotMatch(await render("aguardar"),/Acesso ativo|Transferência manual|Pagar com a Stripe/);
    await user(buyer);assert.equal(await active(),false);await service();
  });
  await t.test("assinatura em falta, forjada, caducada, modo incorreto, evento alheio ou ainda por pagar",async()=>{
    const unpaid=makeEvent({...s,status:"complete"});
    assert.equal(await send(unpaid,""),400);
    assert.equal(await send(unpaid,sign("outro")),400);
    assert.equal(await send(unpaid,sign(JSON.stringify(unpaid),600)),400);
    assert.equal(await send({...unpaid,livemode:true}),400);
    assert.equal(await send(makeEvent({...s,metadata:{product:"packs"}})),200);
    assert.equal(await send(unpaid),200);
    assert.equal((await get(id)).status,"pending");
  });
  await t.test("inconsistências de valor, moeda, conta, sessão e origem falham sem desbloquear",async()=>{
    evt=pay(s);
    for(const delta of [{amount_total:1},{currency:"usd"},{client_reference_id:other},{id:"cs_test_errada"},{livemode:true}]){
      assert.ok(await send(makeEvent({...s,...delta}))>=400);
    }
    const pi=intents.get(s.payment_intent);
    pi.amount_received=1;assert.equal(await send(evt),500);pi.amount_received=2490;
    failed=true;assert.equal(await send(evt),500);failed=false;
    assert.equal((await get(id)).status,"pending");
    assert.equal((await actions().startNutritionStripe()).url,path+"?retorno=aguardar");
  });
  await t.test("entrega mesmo com app fechada e vendas pausadas, repetição segura, comissão real e renovação bloqueada",async()=>{
    process.env.NUTRITION_STRIPE_ENABLED="false";
    assert.equal(await send(evt),200);
    Object.assign(process.env,sandbox);
    const row=await get(id);
    assert.equal(row.status,"confirmed");assert.equal(row.stripe_fee_cents,62);
    assert.equal(await val("select (expires_at=confirmed_at+interval '12 months') v from nutrition_orders where id=$1",[id]),true);
    assert.equal(await send(evt),200);assert.equal(await send(makeEvent(s,"checkout.session.async_payment_succeeded")),200);
    assert.deepEqual((await get(id)).expires_at,row.expires_at);
    assert.equal(await val("select count(*)::int v from notifications where user_id=$1",[buyer]),1);
    assert.equal(await start(buyer),null);assert.match(await render("aguardar"),/Acesso ativo/);
    assert.match(await admin(row),/MB WAY/);
    assert.deepEqual(await total(),{received:2490,fees:62,missing:0,active:1});
    await user(buyer);assert.equal(await active(),true);
    await query("insert into client_nutrition_plans(client_id,plan) values ($1,'{}')",[buyer]);
    await user(other);assert.equal(await active(),false);
    assert.equal(await val("select count(*)::int v from client_nutrition_plans"),0);
    await service();
  });
  await t.test("reembolso parcial e integral, evento atrasado não reativa nem apaga o plano",async()=>{
    const charge=intents.get(s.payment_intent).latest_charge;
    charge.amount_refunded=500;assert.equal(await send(makeEvent(charge,"charge.refunded")),200);
    assert.equal((await get(id)).status,"confirmed");assert.equal((await total()).received,1990);
    charge.amount_refunded=2490;assert.equal(await send(makeEvent(charge,"charge.refunded")),200);
    charge.amount_refunded=0;assert.equal(await send(makeEvent(s)),200);
    assert.equal((await get(id)).status,"cancelled");assert.equal((await total()).received,0);
    await user(buyer);assert.equal(await active(),false);await service();
    await assert.rejects(query("select * from client_nutrition_plans"),/permission denied/);
    await db.exec("reset role");
    assert.equal(await val("select count(*)::int v from client_nutrition_plans"),1);
    await service();
  });
  await t.test("expiração, pagamento falhado e novo pedido sem cobrança automática",async()=>{
    wrongUrl=true;assert.ok((await actions().startNutritionStripe()).error);wrongUrl=false;
    const pending=await start(buyer);
    assert.equal(pending.session,null);
    const resumed=await actions().startNutritionStripe();
    const session=sessions.get((await start(buyer)).session);
    assert.equal(session.url,resumed.url);
    session.status="expired";session.url=null;
    assert.equal((await actions().startNutritionStripe()).url,path+"?retorno=expirado");
    assert.equal((await get(pending.id)).status,"rejected");
    await stripe.beginStripeOrder(buyer);
    const f=sessions.get((await start(buyer)).session);
    assert.equal(await send(makeEvent({...f,status:"complete"},"checkout.session.async_payment_failed")),200);
    assert.equal((await get(f.metadata.order)).status,"rejected");
  });
  for(const [method,details] of [
    ["Revolut Pay",{type:"revolut_pay"}],
    ["Cartão",{type:"card"}],
    ["Apple Pay",{type:"card",card:{wallet:{type:"apple_pay"}}}],
  ]){
    await t.test(method+" · método e comissão do pagamento simulado, apenas um acesso",async()=>{
      const responses=await Promise.all([stripe.beginStripeOrder(buyer),stripe.beginStripeOrder(buyer)]);
      assert.equal(responses[0].url,responses[1].url);
      const session=sessions.get((await start(buyer)).session);
      const requests=apiCalls.filter(c=>c.method==="POST"&&c.args.get("client_reference_id")===session.metadata.order);
      assert.ok(requests.length>0);
      assert.equal(new Set(requests.map(c=>c.key)).size,1);
      assert.equal(new Set(requests.map(c=>c.args.toString())).size,1);
      const ev=pay(session),charge=intents.get(session.payment_intent).latest_charge;
      charge.payment_method_details=details;
      assert.deepEqual(await Promise.all([send(ev),send(ev)]),[200,200]);
      const row=await get(session.metadata.order);
      assert.ok((await admin(row)).includes(method));
      assert.equal(row.stripe_fee_cents,62);
      assert.equal(await val("select count(*)::int v from nutrition_stripe_events where order_id=$1",[row.id]),1);
      assert.equal((await total()).active,1);
      assert.equal(row.status,"confirmed");
      assert.match(await render("aguardar"),/Acesso ativo/);
      await user(buyer);assert.equal(await active(),true);
      await user(other);assert.equal(await active(),false);
      await service();
      assert.equal(await decide(row.id,"cancel"),true);
    });
  }
  await t.test("pagamento assíncrono, comissão tardia, cancelamento e reversão sem perda de dados",async()=>{
    await stripe.beginStripeOrder(other);const re=sessions.get((await start(other)).session);
    const paid=pay(re);const charge=intents.get(re.payment_intent).latest_charge;
    charge.balance_transaction=null;
    assert.equal(await send({...paid,type:"checkout.session.async_payment_succeeded"}),200);
    assert.equal((await total()).missing,1);
    charge.balance_transaction={currency:"eur",fee:71};
    assert.equal(await send(makeEvent(charge,"charge.updated")),200);
    assert.equal((await total()).missing,0);assert.equal((await total()).fees,319);
    assert.equal(await decide(re.metadata.order,"cancel"),true);
    assert.equal(await send(makeEvent(re)),200);
    assert.equal((await get(re.metadata.order)).status,"cancelled");
    await db.exec("reset role");await db.exec(fs.readFileSync("supabase/rollback/"+migration,"utf8"));
    await service();await assert.rejects(start(buyer),/permission denied/);
    assert.equal(await send(evt),200);await user(manual);assert.equal(await active(),true);
  });
});
