const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
function load(path,dependencies={}){
 const exports={};
 const js=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('exports','require',js)(exports,name=>{if(!dependencies[name])throw Error(name);return dependencies[name]});
 return exports;
}
const prefs=load('lib/notifications-config.ts');
async function dispatch(record,devices,enabled,{blocked=false,active=true}={}){
 const shown=[],removed=[],listeners={},badges=[];
 new Function('self',fs.readFileSync('public/sw.js','utf8'))({
   navigator:{setAppBadge:async n=>badges.push(n)},
   addEventListener:(name,fn)=>listeners[name]=fn,
   registration:{showNotification:async(title,options)=>shown.push({title,...options})}
 });
 const db={from(table){
   const filters={};
   return {
     select(){return this},eq(k,v){filters[k]=v;return this},is(k,v){filters[k]=v;return this},
     lte(k,v){filters[k]=v;return this},gt(k,v){filters[k]=v;return this},
     delete(){return {eq:(k,v)=>removed.push(v)}},
     maybeSingle(){
       if(table==='profiles')return {data:{role:'client',approval_status:'approved',access_blocked:blocked}};
       if(table==='leap_announcements'){
         assert.equal(filters.active,true);assert.ok(filters.published_at&&filters.expires_at);
         assert.equal(filters.id,record.link.split('=')[1]);
         return {data:active?{title:record.title}:null};
       }
       assert.equal(table,'notification_preferences');assert.equal(filters.kind,record.type==='announcement'?'announcements':'sessions');
       assert.equal(filters.user_id,record.user_id);
       return {data:{push_enabled:enabled}};
     },
     then(resolve){
       assert.equal(filters.user_id,record.user_id);
       if(table==='notifications'){
         assert.equal(filters.read_at,null);
         return resolve({data:[record,{type:'chat_message'},{type:'rating_prompt'}]});
       }
       if(table==='notification_preferences'){
         assert.equal(filters.push_enabled,false);return resolve({data:[{kind:'ratings'}]});
       }
       assert.equal(table,'push_subscriptions');resolve({data:devices})
     }
   }
 }};
 const route=load('app/api/push/dispatch/route.ts',{
   'next/server':{NextResponse:{json:r=>r}},
   '@/lib/notifications-config':prefs,'@/lib/secrets':{verifyBearer:()=>true},
   '@/lib/supabase/server':{createAdminClient:()=>db},
   '@/lib/push':{pushConfigured:()=>true,sendPush:async(sub,payload)=>{
     if(sub.expired)return {ok:false,gone:true};
     let done;
     listeners.push({data:{json:()=>payload},waitUntil:promise=>done=promise});
     await done;return {ok:true};
   }}
 });
 const result=await route.POST({headers:new Headers(),json:async()=>({record})});
 return {result,shown,removed,badges};
}
for(const [type,title,link] of [
 ['booking_change_requested','Pedido de reagendamento','/app/mensagens?equipa=fixture'],
 ['booking_rescheduled','Sessão reagendada','/app/mensagens?grupo=fixture']
]){
 const record={user_id:'client',id:'notice',title,type,link,body:'De 28/12 às 08:00 para 29/12 às 08:30.'};
 test(type+' reaches the service worker with date, title, thread and bell ID',async()=>{
   const {result,shown,removed,badges}=await dispatch(record,[{id:'one'},{id:'old',expired:true}],true);
   assert.deepEqual(badges,[2]);
   assert.deepEqual(result,{ok:true,sent:1});assert.deepEqual(removed,['old']);
   assert.equal(shown.length,1);assert.equal(shown[0].title,title);
   assert.equal(shown[0].body,record.body);assert.deepEqual(shown[0].data,{id:'notice',url:link});
 });
 test(type+' stays in the bell without device push and respects disabled sessions',async()=>{
   assert.equal(prefs.typesForCategories(['sessions']).includes(type),false);
   assert.equal((await dispatch(record,[{id:'one'}],false)).result.skipped,'push_disabled');
   assert.equal((await dispatch(record,[],true)).result.sent,0);
 });
}

test('announcement push · exact title, same ID and target, preferences and withdrawn posts',async()=>{
 const link='/app/comunicados?aviso='+crypto.randomUUID();
 const record={user_id:'client',id:'notice',title:'🎉 Bom Ano, família LEAP!',type:'announcement',link,body:'Toca para ler o comunicado na LEAP.'};
 const devices=[{id:'one'}];
 for(const title of [record.title,'Pódio Ranking LEAP · Dezembro 2026','Sessão marcada pelo treinador']){
   const {shown,badges}=await dispatch({...record,title},devices,true);
   assert.equal(shown.length,1);assert.equal(shown[0].title,title);
   assert.deepEqual(shown[0].data,{id:'notice',url:link});
   assert.equal(shown[0].tag,'leap-announcement-notice');assert.deepEqual(badges,[2]);
 }
 assert.equal((await dispatch(record,devices,false)).result.skipped,'push_disabled');
 assert.equal((await dispatch(record,devices,true,{blocked:true})).result.skipped,'not_eligible');
 assert.equal((await dispatch(record,devices,true,{active:false})).result.skipped,'unavailable_announcement');
 assert.equal((await dispatch({...record,link:'/'},devices,true)).result.skipped,'invalid_announcement');
 assert.equal((await dispatch(record,[],true)).result.sent,0);
});
