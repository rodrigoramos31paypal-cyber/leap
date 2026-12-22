const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs"),ts=require("typescript"),React=require("react");
const {renderToStaticMarkup}=require("react-dom/server");
function load(file,mocks={}){
  const js=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:1,jsx:4,target:9}}).outputText;
  const ex={};new Function("exports","require",js)(ex,k=>mocks[k]??require(k));return ex;
}
const utils=load("lib/utils.ts");
const link={default:"a"};
const card=load("app/admin/pagamentos/nutricao/order-card.tsx",{"./actions":{decideNutritionOrder:async()=>{}},"@/lib/utils":utils});
const id="00000000-0000-4000-8000-000000000001";
const row={id,kind:"leap",client:{full_name:"Teste"},reference:"NL-123ABC345EF6",payment_method:"manual_mbway",status:"pending",amount_cents:2490,created_at:"2026-12-19T12:22:00Z"};
async function render(search={},record=row,deny=false){
  const {OwnerList}=load("app/admin/pagamentos/owner-list.tsx",{"next/link":link,"./nutricao/order-card":card,
    "@/components/pagination":load("components/pagination.tsx",{"next/link":link}),
    "@/lib/authz":{requireOwner:async()=>{if(deny)throw Error("denied");return {id}}},
    "@/lib/supabase/server":{createAdminClient:()=>({rpc:async(name,args)=>{
      assert.equal(name,"owner_payment_list");assert.equal(args.p_actor,id);assert.equal(args.p_order,search.pedido??null);
      return record?{data:{total:1,pending:1,rows:[record]}}:{error:true};
    }})}});
  return renderToStaticMarkup(await OwnerList({search,trainers:[],renderPurchase:()=>{throw Error("pack")}}));
}
test("Owner · lista, detalhe direto e decisões manuais",async()=>{
 const html=await render();
 for(const label of ["Pendentes","Packs","Ofertas","LEAP+","Teste","Confirmar e ativar","Oferecer acesso · 0 €","Ativar gratuitamente","Rejeitar","Relatório da Stripe"])assert.ok(html.includes(label),label);
 assert.match(await render({pedido:id}),/Pedido LEAP/);
 await assert.rejects(render({},row,true),/denied/);
 assert.match(await render({},null),/Não foi possível/);
 if(process.env.LEAP_PREVIEW)fs.writeFileSync(process.env.LEAP_PREVIEW,html);
});
test("Pedido Stripe não pode ser validado manualmente",async()=>{
 const html=await render({pedido:id},{...row,payment_method:null});
 assert.match(html,/automática/);assert.doesNotMatch(html,/Confirmar e ativar|Rejeitar/);
});

test("Oferta gratuita distingue cancelamento de reembolso",async()=>{
 const html=await render({}, {...row,status:"confirmed",expires_at:"2099-01-01T00:00:00Z",amount_cents:0,payment_method:"complimentary"});
 assert.match(html,/Acesso oferecido/);
 assert.doesNotMatch(html,/reembolso|Pagamento confirmado|MB WAY/i);
});
