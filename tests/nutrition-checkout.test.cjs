const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { readFileSync } = require("node:fs");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, k => mocks[k] ?? require(k));
  return exports;
}

const price = load("lib/nutrition/price.ts");
const utils = load("lib/utils.ts");
const profile = { id:"customer", role:"client", access_blocked:false, approval_status:"approved" };
const pending = { status:"pending", amount_cents:2490, reference:"NL-123ABC345EF6", payment_method:"manual_mbway", expires_at:null };
const confirmed = { ...pending, status:"active", expires_at:"2099-12-18T10:00:00+00:00" };
const purchase = "app/app/o-meu-dia";
const checkout = "/app/o-meu-dia/compra";
const admin = "/admin/pagamentos/nutricao";
const orderId = "10000000-0000-4000-8000-000000000001";
const form = data => {
  const result = new FormData();
  for (const [k,v] of Object.entries(data)) result.set(k,v);
  return result;
};

function access(row,viewer=profile,error=null) {
  return load("lib/nutrition/access.ts", {
    "server-only":{}, "./price":price,
    "@/lib/supabase/server":{
      getCurrentProfile:async()=>viewer,
      createClient:async()=>({
        rpc:name=>{
          assert.equal(name,"current_nutrition_order");
          return {maybeSingle:async()=>({data:row,error})};
        },
      }),
    },
  });
}

test("Acesso · qualquer erro, contrato inválido ou conta bloqueada recusa o acesso e suspende a compra",async()=>{
  assert.deepEqual(await access(confirmed).getNutritionAccess(),{status:"active",expiresAt:confirmed.expires_at});
  assert.deepEqual(await access(pending).getNutritionAccess(),{status:"pending",expiresAt:null});
  assert.deepEqual(await access(null).getNutritionAccess(),{status:"none",expiresAt:null});
  for(const viewer of [null,{...profile,role:"owner"},{...profile,access_blocked:true},{...profile,approval_status:"pending"}]){
    assert.equal((await access(confirmed,viewer).getNutritionAccess()).status,"unavailable");
  }
  for(const row of [{...confirmed,amount_cents:0},{...confirmed,expires_at:null},{...pending,reference:"bad"}]){
    assert.equal((await access(row).getNutritionAccess()).status,"unavailable");
  }
  assert.equal((await access(null,profile,{code:"PGRST202"}).getNutritionAccess()).status,"unavailable");
});

test("Checkout · um pedido pendente mostra apenas as instruções do método escolhido, sem créditos de treino",async()=>{
  const steps=load("app/app/compras/[id]/manual/payment-steps.tsx",{
    "@/lib/utils":utils,"./copy-button":{CopyButton:()=>null},
  });
  const screen=async(row,error=null)=>{
    const {default:Page}=load(purchase+"/compra/page.tsx",{
      "next/link":{default:"a"},"@/lib/utils":utils,"@/lib/nutrition/price":price,
      "@/lib/nutrition/stripe-config":{nutritionCheckoutMode:()=>"manual"},"./stripe-button":{},
      "@/lib/nutrition/access":access(row,profile,error),
      "../../compras/[id]/manual/payment-steps":steps,"../purchase":{startNutritionPurchase:async()=>{}},
    });
    return renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));
  };
  const fresh=await screen(null);
  assert.match(fresh,/Continuar com MB WAY/);
  assert.match(fresh,/Continuar com Revolut/);
  assert.match(fresh,/24,90/);
  assert.doesNotMatch(fresh,/(?:12|doze) meses/i);
  assert.match(fresh,/Sem renovação automática/);
  for(const method of ["manual_mbway","manual_revolut"]){
    const html=await screen({...pending,payment_method:method});
    assert.match(html,/NL-123ABC345EF6/);
    assert.match(html,/A aguardar confirmação/);
    assert.doesNotMatch(html,/(?:12|doze) meses/i);
    assert.match(html,method==="manual_mbway"?/Pagar por MB WAY/:/Pagar por Revolut/);
    assert.doesNotMatch(html,method==="manual_mbway"?/Pagar por Revolut/:/Pagar por MB WAY/);
    assert.doesNotMatch(html,/<form|sessões|21 Dias/);
  }
  assert.match(await screen(confirmed),/Acesso ativo/);
  assert.doesNotMatch(await screen(confirmed),/<form|sessões|24,90/);
  assert.doesNotMatch(await screen(null,{code:"PGRST202"}),/<form|sessões|24,90/);
  const legacy=steps.PaymentSteps({trainerName:"João",amountCents:10000,method:"mbway",ptPhone:"000",reference:"LEAP-123"});
  assert.match(renderToStaticMarkup(legacy),/sessões somam automaticamente/);
});

function actions({viewer=profile,owner=false,limit=true,valid=true}={}) {
  const rpc=[],paths=[],audit=[];
  const mocks={
    "@/lib/nutrition/stripe-config":{nutritionCheckoutMode:()=>"manual"},"@/lib/nutrition/stripe":{},
    "next/cache":{revalidatePath:path=>paths.push(path)},
    "next/navigation":{redirect:path=>{throw new Error(path)}},
    "@/lib/rate-limit":{rateLimit:async()=>({success:limit})},
    "@/lib/flash":{setFlash:async()=>{}},
    "@/lib/audit":{logAudit:async(...a)=>audit.push(a)},
    "@/lib/authz":{requireOwner:async()=>{if(!owner)throw new Error("owner + MFA");return {id:"verified-owner"}}},
    "@/lib/supabase/server":{
      getCurrentProfile:async()=>viewer,
      getAuthUser:async()=>valid?{id:"customer"}:null,
      createAdminClient:()=>({rpc:async(name,params)=>{
        rpc.push([name,params]);
        return {data:name==="start_nutrition_order"?orderId:true,error:null};
      }}),
    },
  };
  return {...load(purchase+"/purchase.ts",mocks),...load("app/admin/pagamentos/nutricao/actions.ts",mocks),rpc,paths,audit};
}

test("Checkout · só método, identidade autenticada e conta aprovada chegam ao servidor",async()=>{
  const input=form({method:"manual_revolut",p_client:"other",status:"confirmed",amount_cents:"1"});
  for(const options of [{valid:false},{limit:false},{viewer:{...profile,role:"owner"}},{viewer:{...profile,access_blocked:true}}]){
    const a=actions(options);
    await assert.rejects(a.startNutritionPurchase(input),/login|erro=/);
    assert.deepEqual(a.rpc,[]);
  }
  const a=actions();
  await assert.rejects(a.startNutritionPurchase(form({method:"cash"})),/erro=metodo/);
  await assert.rejects(a.startNutritionPurchase(input),err=>err.message===checkout);
  assert.deepEqual(a.rpc,[["start_nutrition_order",{p_client:"customer",p_method:"manual_revolut"}]]);
  assert.ok(a.paths.includes(checkout)&&a.paths.includes(admin)&&a.paths.includes("/app/o-meu-dia"));
  assert.equal(a.audit.length,1);
});

test("Aprovação · o owner passa pelo controlo de MFA, decisões inválidas não se executam e o acesso é revalidado",async()=>{
  const input=form({order:orderId,decision:"confirm",p_actor:"spoof"});
  const denied=actions();
  await assert.rejects(denied.decideNutritionOrder(input),/owner/);
  assert.deepEqual(denied.rpc,[]);
  const a=actions({owner:true});
  await a.decideNutritionOrder(form({order:orderId,decision:"delete"}));
  await a.decideNutritionOrder(input);
  assert.deepEqual(a.rpc,[["decide_nutrition_order",{p_order:orderId,p_actor:"verified-owner",p_decision:"confirm"}]]);
  assert.equal(a.audit.length,1);
  assert.ok(a.paths.includes(checkout)&&a.paths.includes(admin)&&a.paths.includes("/app/o-meu-dia"));
});

test("Pagamentos · separador inicial do owner identifica a referência pendente e as duas decisões",async()=>{
  let authorized=false;
  const result={data:[{...pending,id:orderId,client:{full_name:"Cliente de teste"},created_at:"2026-12-18T10:00:00Z"}],count:1};
  const query={
    select(){return this},
    in(key,states){assert.equal(key,"status");assert.deepEqual(states,["pending"]);return this},
    order(){return this},
    range(){return Promise.resolve(result)},
  };
  const {default:Page}=load("app/admin/pagamentos/nutricao/page.tsx",{
      "./order-card":load("app/admin/pagamentos/nutricao/order-card.tsx",{"@/lib/utils":utils,"./actions":{decideNutritionOrder:async()=>{}}}),
    "next/link":{default:"a"},
    "@/lib/authz":{requireOwner:async()=>{authorized=true}},
    "@/lib/supabase/server":{createAdminClient:()=>{
      assert.equal(authorized,true);
      return {from:table=>{assert.equal(table,"nutrition_orders");return query},rpc:async name=>{
        assert.equal(name,"nutrition_stripe_totals");return {data:{received:0,fees:0,missing:0,active:0}}}};
    }},
    "@/components/pagination":{Pagination:()=>null},"@/lib/utils":utils,
    "./actions":{decideNutritionOrder:async()=>{}},
  });
  const html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));
  assert.match(html,/Cliente de teste/);
  assert.match(html,/NL-123ABC345EF6/);
  assert.match(html,/Confirmar e ativar/);
  assert.match(html,/Rejeitar/);
  assert.doesNotMatch(html,/Cancelar acesso/);
});

test("Oferta LEAP+ só dá acesso com estado ativo e preço zero",async()=>{
  for(const [row,status] of [[{...confirmed,amount_cents:0},"active"],[confirmed,"unavailable"],[{...pending,amount_cents:0},"unavailable"]]){
    assert.equal((await access({...row,payment_method:"complimentary"}).getNutritionAccess()).status,status);
  }
});
