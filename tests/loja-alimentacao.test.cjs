const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, imports) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require: id => imports[id] ?? require(id), Promise, Intl });
  return exports;
}
const { parseExtraCatalogue, PROJECT_PLATFORM_URL } = load("lib/leap-extra.ts", {});
const annual = { id: "annual", name: "Fundador até 17 de janeiro", amount_cents: 5900, months: 12, condition: "Um ano" };
const semester = { id: "semester", name: "Semestre", amount_cents: 4900, months: 6, condition: "Seis meses" };
const challenge = { id: "challenge", name: "Projeto 21 Dias", amount_cents: 1990, months: null, condition: "Sem limite" };
const config = { enabled: false, stripe_enabled: true, registration_open: true, offers: [annual, semester, challenge], currency: "EUR" };
const api = settings => parseExtraCatalogue({ ...config, ...settings });
test("The public catalogue respects both provider switches and registration status", () => {
  assert.equal(api({}).open, true);
  assert.equal(api({enabled:true, methods:["revolut"], stripe_enabled:false}).open, true);
  for (const blocked of [
    {registration_open:false}, {stripe_enabled:false,enabled:true,methods:[]},
    {stripe_enabled:false,enabled:true,methods:"revolut"}, {stripe_enabled:false,enabled:false,methods:["revolut"]},
  ]) assert.equal(api(blocked).open, false);
  assert.equal(api({stripe_enabled:false}).registrationsClosed,false);
  assert.equal(api({registration_open:false}).registrationsClosed,true);
});
test("The one-time challenge is separate from continuing offers, with strict validation", () => {
  assert.equal(api({}).challenge.amountCents,1990);
  assert.equal(api({}).offers.length,2);
  for (const invalid of [{months:12}, {amount_cents:0}, {amount_cents:10.1}, {condition:null}, {amount_cents:"1990"}]) {
    assert.equal(api({offers:[{...challenge,...invalid}]}).challenge,undefined);
  }
});
async function preview({ loggedIn=true, eligibility=true, settings={}, missing=false, error=false }={}) {
  const {default: Page} = load("app/app/loja/leap-extra/page.tsx", {
    "next/link":{default:"a"},
    "next/navigation":{redirect: url=>{throw Error(url)}},
    "@/lib/supabase/server":{getSessionUser:async()=>loggedIn},
    "@/lib/utils":{eur: cents=>(cents/100).toFixed(2)+" EUR"},
    "@/lib/leap-extra":{PROJECT_PLATFORM_URL, loadExtraCatalogue:async()=>missing?null:api(settings)},
    "@/lib/leap-discount":{currentDiscountEligibility:async()=>{if(error)throw Error("offline");return eligibility}, LEAP_ANNUAL_DISCOUNT_CENTS:1000},
    "./actions":{openLeapAnnualDiscount:async()=>{throw Error("should not issue proof during render")}},
    "./meal-preview":{MealPreview:()=>null},
  });
  const result = await Page({ searchParams: Promise.resolve({}) });
  const children = await Promise.all(React.Children.toArray(result.props.children)
    .map(node=>node.type===React.Suspense ? node.props.children.type() : node));
  return renderToStaticMarkup(React.cloneElement(result,null,...children));
}
test("Login remains required and returning customers have a separate sign-in link", async () => {
  await assert.rejects(preview({loggedIn:false}),/login/);
  const html = await preview();
  assert.ok(html.includes(PROJECT_PLATFORM_URL+"#entrar"));
  assert.ok(html.includes('href="'+PROJECT_PLATFORM_URL+'"'));
});
test("Only a verified annual benefit may advertise the price of six months", async () => {
  const html = await preview();
  assert.match(html,/12 meses pelo preço de 6/);
  assert.match(html,/Fundador até 17 de janeiro/);
  assert.match(html,/19.90 EUR/);
  assert.match(html,/Ativar LEAP10/);
  const changed=await preview({settings:{offers:[semester,{...annual,amount_cents:7000}]}});
  assert.match(changed,/60.00 EUR/);
  assert.doesNotMatch(changed,/pelo preço de 6/);
  for (const options of [{eligibility:false},{error:true},{settings:{offers:[challenge,semester]}},{settings:{offers:[{...annual,amount_cents:1000}]}}]) {
    assert.doesNotMatch(await preview(options),/pelo preço de 6|Ativar LEAP10|<del/);
  }
});
test("Missing prices and closed enrolment do not invent prices or present checkout", async () => {
  for (const options of [{missing:true},{settings:{registration_open:false}},{settings:{stripe_enabled:false}},{settings:{offers:[]}}]) {
    const html = await preview(options);
    assert.doesNotMatch(html,/Ativar LEAP10| EUR|<form/);
    assert.match(html,/#entrar/);
  }
});
