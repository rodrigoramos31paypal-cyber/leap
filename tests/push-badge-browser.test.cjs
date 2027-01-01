const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require(process.env.LEAP_ESBUILD || 'esbuild');
const { chromium, webkit } = require(process.env.MY_DAY_PLAYWRIGHT || 'playwright');

const entry = `
import {createRoot} from 'react-dom/client';
import {NotificationBell} from './components/notification-bell';
import {NotificationsList} from './components/notifications-list';
const root = createRoot(document.querySelector('main'));
window.draw = (ids=null) => root.render(<>
  <NotificationBell initialUnread={0} userId="fixture" notifLink={'/'+window.scope+'/notificacoes'} />
  {ids && <NotificationsList key={ids.join()} premium userId="fixture" scope={window.scope}
    initial={ids.map(id=>({id,title:'Teste',created_at:'2026-12-28T10:00:00Z'}))} />}
</>);
window.draw();`;
const db = `
export function createClient(){
 return {
   channel(){return {on(_,filter,fn){window.handlers[filter.event]=fn;return this},subscribe(){return this}}},
   removeChannel(){},
   from(table){
     const f={};
     return {select(){return this},update(){f.write=true;return this},
       eq(k,v){f[k]=v;return this},is(k,v){f[k]=v;return this},in(k,v){f[k]=v;return this},
       then(resolve){
         if(f.user_id!=='fixture')throw Error('wrong account');
         if(table==='notification_preferences')return resolve({data:[{kind:'ratings'}]});
         if(f.read_at!==null)throw Error('missing read filter');
         if(f.write){
           window.writes.push(f.id);
           window.rows=window.rows.filter(id=>!f.id.includes(id));
         }
         return resolve({data:[...window.rows.map(id=>({type:'chat_message'})),{type:'rating_prompt'}]});
       }};
   }
 }
}`;
async function bundle(){
 const out=await esbuild.build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},
   bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',
   define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(b){
     const mocks={'next/link':'export default "a"', '@/lib/supabase/client':db,
       '@/lib/utils':'export const formatDateTime=()=>""',
       '@/app/app/notificacoes/actions':'export const deleteNotificationAction=()=>{},deleteAllNotificationsAction=()=>{}'};
     b.onResolve({filter:/^(next\/link|@\/)/},a=>mocks[a.path]?{path:a.path,namespace:'mock'}:undefined);
     b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));
   }}]});
 return out.outputFiles[0].text;
}

for(const engine of [webkit,chromium])test(engine.name()+' · real bell and list, simulated OS badge and isolated session',async()=>{
 const code=await bundle();
 const browser=await engine.launch(engine===chromium&&process.env.LEAP_BROWSER?{executablePath:process.env.LEAP_BROWSER}:{});
 try{
   for(const scope of ['admin','app']){
     const page=await browser.newPage({viewport:{width:440,height:956},isMobile:true});
     page.setDefaultTimeout(4500);
     page.on('pageerror',e=>console.error(e.message));
     await page.setContent('<main></main>');
     await page.evaluate(scope=>{
       Object.assign(window,{scope,rows:['a','b'],writes:[],counts:[],handlers:{}});
       Object.defineProperty(navigator,'setAppBadge',{value:async n=>window.counts.push(n)});
       Object.defineProperty(navigator,'clearAppBadge',{value:async()=>window.counts.push(0)});
     },scope);
     await page.addScriptTag({content:code});
     const wait=n=>page.waitForFunction(n=>window.counts.at(-1)===n&&document.querySelector('a').textContent===(n?String(n):''),n);
     await wait(2);
     assert.deepEqual(await page.evaluate(()=>window.counts),[2]);
     await page.evaluate(()=>{
       window.rows.push('c');
       for(let i=0;i<2;i++)window.handlers.INSERT({new:{type:'chat_message'}});
     });
     await wait(3);
     await page.evaluate(()=>window.draw(['a','b']));
     await wait(1);
     assert.deepEqual(await page.evaluate(()=>window.writes),[['a','b']]);
     await page.evaluate(()=>window.draw(['c']));
     await wait(0);
     await page.evaluate(()=>{window.rows.push('d');document.dispatchEvent(new Event('visibilitychange'))});
     await wait(1);
     await page.close();
   }
 }finally{await browser.close()}
});
