const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(path, imports = {}) {
  const api = {};
  const code = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  new Function("exports", "require", code)(api, key => imports[key]);
  return api;
}
const prefs = load("lib/notifications-config.ts");
function worker(nav, read = async () => ({ok:false})) {
  const handlers = {}, shown = [], opened = [], messages = [];
  const self = {
    addEventListener: (key, fn) => handlers[key] = fn,
    navigator: nav,
    location: {origin:"https://leap.test"},
    registration: {showNotification: async (title, o) => shown.push({title, ...o})},
    clients: {
      matchAll: async () => [{visibilityState:"visible", postMessage:m=>messages.push(m)}],
      openWindow: async url => { opened.push(url); }
    }
  };
  new Function("self", "fetch", fs.readFileSync("public/sw.js","utf8"))(self,read);
  async function fire(name, data) {
    let promise;
    handlers[name]({...data, waitUntil:p => promise=p});
    await promise;
  }
  return {shown, opened, messages,
    push:n=>fire("push",{data:{json:()=>({title:"Sessão reagendada",id:"a",url:"/app/mensagens",badgeCount:n})}}),
    click:()=>fire("notificationclick",{notification:{...shown[0],close(){}}})};
}
test("installed app uses absolute totals and clears at zero without changing Android icon",async()=>{
  const counts=[];
  const w=worker({setAppBadge:async n=>counts.push(n),clearAppBadge:async()=>counts.push("clear")});
  for(const n of [1,2,2,10,undefined,-1,1.9,"4",null,0]) await w.push(n);
  assert.deepEqual(counts,[1,2,2,10,"clear"]);
  assert.equal(w.shown[0].badge,"/icons/icon-192.png");
  assert.equal(w.messages.at(-1).type,"notifications-update");
});
test("unsupported, rejected or disabled Badging API never blocks push",async()=>{
  for (const nav of [{},{setAppBadge(){throw Error()}},{setAppBadge:async()=>{throw Error()}}]) {
    const w=worker(nav); await w.push(3);assert.equal(w.shown.length,1);
  }
});
test("tap uses remaining server total, opens destination and keeps count on failed read", async()=>{
  for (const ok of [true,false]) {
    const counts=[];
    const w=worker({setAppBadge:async n=>counts.push(n)},async (url,options)=>{
      assert.equal(url,"/api/notifications/read");
      assert.deepEqual(JSON.parse(options.body),{id:"a"});
      return {ok,json:async()=>({badgeCount:1})};
    });
    await w.push(3);await w.click();
    assert.deepEqual(counts,ok?[3,1]:[3]);
    assert.deepEqual(w.opened,["https://leap.test/app/mensagens"]);
  }
});
test("read API scopes writes and remaining visible total to the authenticated user",async()=>{
  const filters=[];
  const db={auth:{getUser:async()=>({data:{user:{id:"owner"}}})},from(table){
    const f={table};filters.push(f);
    return {select(){return this},update(){f.write=true;return this},eq(k,v){f[k]=v;return this},
      is(k,v){f[k]=v;return this},then(resolve){resolve({data:table==="notifications"?
        [{type:"payment_pending"},{type:null},{type:"booking_rescheduled"}]:[{kind:"payments"}]})}};
  }};
  const route=load("app/api/notifications/read/route.ts",{
    "next/server":{NextResponse:{json:r=>r}}, "next/headers":{headers:async()=>new Headers()},
    "@/lib/supabase/server":{createClient:async()=>db},"@/lib/notifications-config":prefs
  });
  assert.deepEqual(await route.POST({json:async()=>({id:"a",user_id:"other"})}),{ok:true,badgeCount:2});
  assert.equal(filters.length,3);
  assert.ok(filters.every(f=>f.user_id==="owner"));
  assert.deepEqual(filters[0],{table:"notifications",write:true,user_id:"owner",id:"a",read_at:null});
});
test("network failure never becomes an empty badge",async()=>{
  assert.equal(await prefs.unreadBadgeCount({from(){throw Error("offline")}},"me"),undefined);
});
