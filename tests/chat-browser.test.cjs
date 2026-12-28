const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
test('real chat in WebKit/Chromium: keyboard, receive while typing, send, retry, offline and stale viewport',{timeout:120000},async()=>{
 const esbuild=require(process.env.LEAP_ESBUILD||'esbuild'),{chromium,webkit}=require(process.env.MY_DAY_PLAYWRIGHT||'playwright');let server,browser;const accepted=new Map(),attempts=[];let feedError=false,feedCalls=0,activeReads=0,maxReads=0;
 const me='00000000-0000-4000-8000-000000000001',them='00000000-0000-4000-8000-000000000002',seed=[{id:'00000000-0000-4000-8000-000000000003',sender_id:them,body:'Mensagem de demonstração',created_at:'2026-12-10T09:00:00Z',read_at:null,booking_id:null,kind:'message',booking_starts_at:null,rescheduled_from:null}];let incoming=[];
 const nav="export function useRouter(){return {replace:u=>window.replaced=u,refresh:()=>window.fullRefreshes=(window.fullRefreshes||0)+1}}";
 const actions="export async function sendChatMessage(form){const result=await fetch('/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(form))});return result.json()}export async function sendGroupChatMessage(groupId,id,body){const form=new FormData();form.set('requestId',id);form.set('body',body);form.set('group',groupId);return sendChatMessage(form)}export const markChatRead=async()=>{};export const markGroupRead=async()=>{};";
 const entry="import React from'react';import{createRoot}from'react-dom/client';import{ChatPanel}from "+JSON.stringify(path.resolve('components/chat-panel.tsx'))+";import{ViewportKeyboard}from "+JSON.stringify(path.resolve('components/viewport-keyboard.tsx'))+";import{AppHeight}from "+JSON.stringify(path.resolve('components/app-height.tsx'))+";import{AppUpdater}from "+JSON.stringify(path.resolve('components/app-updater.tsx'))+";const messages="+JSON.stringify(seed)+";";
 const frame=`function Frame({children}){return location.search.includes('admin')?
  <div className='flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden'><main className='min-w-0 flex-1 px-4 py-5 pb-6'>{children}</main></div>:
  <main className='min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden px-4 pt-1 pb-6'>{children}</main>}
createRoot(document.getElementById('root')).render(<><AppHeight/><ViewportKeyboard/><AppUpdater/><div id={location.search.includes('admin')?'admin-app-shell':'client-app-shell'} className='flex h-[var(--app-height,100dvh)] flex-col overflow-hidden'>
 <header id="app-top-bar" className="safe-top sticky top-0"><div className="p-4">LEAP · Conversa de teste</div></header>
 <Frame>
   <div className="flex h-full min-h-0 flex-col gap-3">
    <a className="shrink-0 text-sm">← Conversas</a>
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <h2 className="shrink-0 text-xl">PT — demonstração</h2>
      <a className="shrink-0 text-sm">Ver mensagens anteriores</a>
      <ChatPanel messages={messages} reviewLinks={{}} userId='${me}' recipientId='${them}' groupId={location.search.includes('group')?'00000000-0000-4000-8000-000000000009':undefined} latest fill/>
    </div>
   </div>
 </Frame>
 <nav id='app-bottom-nav' className='shrink-0 p-4'>Início · Agenda · Perfil</nav></div></>);`;
 const bundle=await esbuild.build({stdin:{contents:entry+frame,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'mock-boundaries',setup(b){
 b.onResolve({filter:/^next\/(navigation|link)$/},a=>({path:a.path,namespace:'mock'}));b.onResolve({filter:/\/mensagens\/(group-)?actions$/},()=>({path:'actions',namespace:'mock'}));b.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:'supabase',namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='next/navigation'?nav:a.path==='next/link'?"import React from'react';export default function Link({children,...p}){return <a {...p}>{children}</a>}":a.path==='supabase'?"export function createClient(){return {from:()=>({select:()=>({maybeSingle:async()=>({data:{force_reload_at:'initial'}})})}),channel:()=>{const c={on:()=>c,subscribe:()=>c};return c},removeChannel:()=>{}}}":actions,loader:'tsx',resolveDir:process.cwd()}));
 }}]});const css=process.env.LEAP_CHAT_CSS?fs.readFileSync(process.env.LEAP_CHAT_CSS,'utf8'):fs.readdirSync('.next/static/css').filter(x=>x.endsWith('.css')).map(x=>fs.readFileSync('.next/static/css/'+x,'utf8')).join('');
 try{server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');if(u.pathname==='/bundle.js'){res.setHeader('content-type','text/javascript');return res.end(bundle.outputFiles[0].text)}if(u.pathname==='/api/chat'){feedCalls++;activeReads++;maxReads=Math.max(activeReads,maxReads);await new Promise(r=>setTimeout(r,60));activeReads--;res.setHeader('content-type','application/json');res.statusCode=feedError?503:200;return res.end(JSON.stringify(feedError?{error:'test error'}:{messages:[...seed,...accepted.values(),...incoming],reviewLinks:{}}))}if(u.pathname==='/send'){let raw='';for await(const c of req)raw+=c;const form=JSON.parse(raw);attempts.push(form);if(!accepted.has(form.requestId))accepted.set(form.requestId,{id:form.requestId,sender_id:me,body:form.body,created_at:new Date().toISOString(),read_at:null,kind:'message'});await new Promise(r=>setTimeout(r,500));res.setHeader('content-type','application/json');return res.end(JSON.stringify({ok:true}))}res.setHeader('content-type','text/html');res.end('<!doctype html><html class="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>'+css+'</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>')});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 for(const engine of[chromium,webkit]){accepted.clear();attempts.length=0;incoming=[];feedError=false;maxReads=0;browser=await engine.launch(engine===chromium&&process.env.LEAP_BROWSER?{executablePath:process.env.LEAP_BROWSER}:{});const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>{
 const viewport=new EventTarget();Object.assign(viewport,{offsetTop:0,offsetLeft:0,width:390,height:844});Object.defineProperty(window,'visualViewport',{value:viewport,configurable:true});window.viewportTest=values=>{Object.assign(viewport,values);viewport.dispatchEvent(new Event('resize'));viewport.dispatchEvent(new Event('scroll'))};
 const later=window.setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>{if(ms===12000)window.pollChatNow=fn;if(ms===20000)window.expireChatSend=fn;return later(fn,ms,...args)};
 const sw=new EventTarget();sw.getRegistration=async()=>({update:async()=>{}});Object.defineProperty(navigator,'serviceWorker',{value:sw,configurable:true});window.swTest=()=>sw.dispatchEvent(new Event('controllerchange'));
 });await page.goto(url);const input=page.getByRole('textbox',{name:'Mensagem',exact:true});await input.fill('Mensagem enviada '+engine.name());await page.evaluate(()=>window.viewportTest({height:400,offsetTop:130}));await page.waitForFunction(()=>document.documentElement.classList.contains('kb-open'));await page.getByRole('button',{name:'Enviar mensagem',exact:true}).tap();await page.getByRole('button',{name:'A enviar…',exact:true}).waitFor();assert.equal(await input.getAttribute('readonly'),null);assert.equal(await input.evaluate(e=>document.activeElement===e),true,'tap send must preserve keyboard focus');await input.fill('Rascunho seguinte '+engine.name());await page.waitForFunction(()=>document.querySelector('button[aria-label="Enviar mensagem"]')?.disabled===false);assert.equal(await input.inputValue(),'Rascunho seguinte '+engine.name());assert.equal(attempts.length,1);
 incoming.push({id:'00000000-0000-4000-8000-000000000008',sender_id:them,body:'Resposta recebida enquanto escreves',created_at:new Date().toISOString(),kind:'message',read_at:null});const before=feedCalls;await page.evaluate(()=>window.dispatchEvent(new Event('leap:chat-update')));await page.getByText('Resposta recebida enquanto escreves',{exact:true}).waitFor();assert.ok(feedCalls>before);assert.equal(await input.evaluate(e=>document.activeElement===e),true);assert.equal(await input.inputValue(),'Rascunho seguinte '+engine.name());assert.equal(await page.evaluate(()=>window.fullRefreshes||0),0);
 await page.evaluate(()=>{window.swTest();document.getElementById('chat-body').blur()});await page.waitForFunction(()=>!document.documentElement.classList.contains('kb-open'));await page.waitForTimeout(100);assert.equal(await input.inputValue(),'Rascunho seguinte '+engine.name(),'update cannot discard an unfocused draft');assert.equal(await page.evaluate(()=>document.getElementById('client-app-shell').getBoundingClientRect().height>0),true);
 await page.evaluate(()=>window.viewportTest({height:844,offsetTop:130}));await input.focus();await page.waitForTimeout(50);assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('kb-open')),false,'offset alone must not trigger keyboard mode');
 feedError=true;await page.evaluate(()=>window.pollChatNow());await page.getByRole('status').filter({hasText:'Não foi possível atualizar'}).waitFor();assert.equal(await page.getByText('Resposta recebida enquanto escreves',{exact:true}).isVisible(),true);assert.equal(await input.inputValue(),'Rascunho seguinte '+engine.name());feedError=false;await page.getByRole('button',{name:'Tentar agora',exact:true}).click();await page.getByRole('status').filter({hasText:'Não foi possível atualizar'}).waitFor({state:'hidden'});
 await input.fill('Retry idempotente '+engine.name());await page.getByRole('button',{name:'Enviar mensagem',exact:true}).tap();await page.getByRole('button',{name:'A enviar…',exact:true}).waitFor();await page.evaluate(()=>window.expireChatSend());await page.getByRole('alert').filter({hasText:'Não foi possível confirmar'}).waitFor();const beforeRetry=attempts.length;const first=attempts.at(-1)?.requestId;await page.getByRole('button',{name:'Enviar mensagem',exact:true}).tap();await page.waitForFunction(()=>document.querySelector('button[aria-label="Enviar mensagem"]')?.disabled===true);await page.waitForFunction(()=>document.querySelector('button[aria-label="Enviar mensagem"]')?.disabled===true&&document.getElementById('chat-body').value==='');assert.equal(attempts.length,beforeRetry+1);assert.equal(attempts.at(-1).requestId,first);assert.equal([...accepted.values()].filter(m=>m.body==='Retry idempotente '+engine.name()).length,1);
 await page.evaluate(()=>window.viewportTest({height:844,offsetTop:0}));await input.fill('Texto offline de teste');await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await page.getByRole('status').filter({hasText:'Sem ligação'}).waitFor();assert.equal(await input.inputValue(),'Texto offline de teste');await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.getByRole('status').filter({hasText:'Sem ligação'}).waitFor({state:'hidden'});
 for(const width of[320,390]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)}assert.equal(maxReads,1);assert.deepEqual(errors,[]);await page.screenshot({path:'output/chat-audit/chat-'+engine.name()+'.png',fullPage:true});
 await page.goto(url+'/?group=1');await page.getByRole('textbox',{name:'Mensagem',exact:true}).fill('Grupo teste '+engine.name());await page.getByRole('button',{name:'Enviar mensagem',exact:true}).tap();await page.waitForFunction(()=>document.getElementById('chat-body').value==='');assert.equal(attempts.at(-1).group,'00000000-0000-4000-8000-000000000009');await page.goto(url+'/?admin=1');await page.getByRole('textbox',{name:'Mensagem',exact:true}).fill('Envio admin de teste');await page.evaluate(()=>window.viewportTest({height:400,offsetTop:110}));await page.getByRole('button',{name:'Enviar mensagem',exact:true}).tap();await page.waitForFunction(()=>document.getElementById('chat-body').value==='');
 // Standalone iOS can finish panning without another visualViewport event.
 await page.evaluate(()=>{window.visualViewport.offsetTop=270;window.visualViewport.height=415;});
 await input.fill('Algo mais?');
 const aligned=async()=>{
   await page.waitForTimeout(400);
   const gap=await input.evaluate(e=>visualViewport.offsetTop+visualViewport.height-e.getBoundingClientRect().bottom);
   assert.ok(gap>=-1&&gap<32,'composer gap '+gap+'px in '+engine.name());
   assert.equal(await input.evaluate(e=>e===document.activeElement),true);
 };
 await aligned();
 await page.evaluate(()=>window.viewportTest({height:425,offsetTop:0}));
 await aligned();
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).tap();
 await input.fill('Outra mensagem');await aligned();
 await page.evaluate(()=>{window.visualViewport.height=470;window.dispatchEvent(new Event('pageshow'))});
 await aligned();
 // WebKit can pan the document itself, or silently change the visual viewport
 // after the initial keyboard transition. Do not mock scrollY for these cases.
 await page.evaluate(()=>{
   const spacer=document.createElement('div');
   spacer.id='keyboard-overscroll';
   spacer.style.height='1600px';
   document.body.appendChild(spacer);
   window.scrollTo(0,346);
 });
 await page.waitForTimeout(200);
 assert.equal(await page.evaluate(()=>window.scrollY),0,'page remained panned while writing');
 await page.evaluate(()=>document.getElementById('keyboard-overscroll').remove());
 await input.fill('Bom');
 await page.waitForTimeout(430);
 await page.evaluate(()=>Object.assign(visualViewport,{offsetTop:340,pageTop:340,height:504}));
 await page.waitForTimeout(600);
 await aligned();
 await page.evaluate(()=>window.viewportTest({height:470,offsetTop:0,pageTop:0}));
 await input.fill('Linha de teste\n'.repeat(12)+'Última linha');
 await page.waitForTimeout(140);
 assert.ok(await input.evaluate(e=>e.clientHeight>50 && e.scrollHeight-e.scrollTop-e.clientHeight<=2),'last line offscreen');
 await page.evaluate(()=>window.viewportTest({height:844,offsetTop:0,pageTop:0}));
 await input.blur();
 await page.waitForTimeout(100);
 assert.ok(await page.locator('#app-bottom-nav').isVisible());
 // Simulate iOS reporting page scroll during focus, followed by a stale pan after send.
 for(const [width,height,visible,route] of [[440,956,572,'?admin=1'],[320,568,294,'?group=1'],[390,844,446,'']]){
   await page.setViewportSize({width,height});
   await page.goto(url+'/'+route);
   await page.evaluate(({width,height})=>window.viewportTest({width,height,pageTop:0,offsetTop:0}),{width,height});
   await page.waitForTimeout(100);
   await input.fill('Rascunho\nsegunda linha');
   const check=async (scroll,offsetTop,pageTop,expected)=>{
     await page.evaluate(({scroll,offsetTop,pageTop,visible})=>{
       Object.defineProperty(window,'scrollY',{value:scroll,configurable:true});
       window.viewportTest({height:visible,offsetTop,pageTop});
     },{scroll,offsetTop,pageTop,visible});
     await page.waitForTimeout(120);
     const metrics=await input.evaluate(e=>{
       const shell=e.closest('[id$="-app-shell"]');
       const button=e.form.querySelector('button[aria-label^="Enviar"]');
       return [shell.getBoundingClientRect().top,e.getBoundingClientRect().bottom,button.getBoundingClientRect().bottom,
         document.querySelector('[aria-label="Histórico da conversa"]').clientHeight,document.documentElement.scrollHeight];
     });
     const [top,bottom,send,history,doc]=metrics;
     const label=engine.name()+' '+width+' '+route+' '+JSON.stringify(metrics);
     assert.ok(Math.abs(top-expected)<1,'displaced chat '+label);
     assert.ok(bottom<=visible+expected+1 && bottom>visible+expected-32 && send<=visible+expected+1,'hidden editor '+label);
     assert.ok(history>0 && doc<=height+1,'outer scroll '+label);
     assert.equal(await input.inputValue(),'Rascunho\nsegunda linha');
   };
   await check(height-visible,0,height-visible,0);
   await check(0,height-visible,0,0);
   await check(0,90,90,90);
   await check(0,0,0,0);
   await input.blur();
   await page.evaluate(height=>window.viewportTest({height,offsetTop:0,pageTop:0}),height);
   await page.waitForFunction(()=>!document.documentElement.classList.contains('chat-writing'));
   await input.focus();
   await check(0,0,0,0);
   await page.addStyleTag({content:'#app-top-bar{padding-top:'+(width===440?62:width===390?47:20)+'px}'});
   for (let iteration=1;iteration<=4;iteration++){
     const body='Teste local '+iteration+'\n'+'Mensagem longa para testar o teclado. '.repeat(5);
     await input.fill(body);
     await page.evaluate(({visible,iteration})=>window.viewportTest({height:visible-(iteration%2)*30,offsetTop:0,pageTop:0}),{visible,iteration});
     await page.waitForTimeout(100);
     const rect=await input.boundingBox();
     const button=page.getByRole('button',{name:'Enviar mensagem',exact:true});
     const btn=await button.boundingBox();
     const h=visible-(iteration%2)*30;
     assert.ok(rect.y+rect.height<=h && btn.y+btn.height<=h,'keyboard covers button/input');
     assert.equal(await button.evaluate(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true);
     if(iteration===2 && process.env.LEAP_CHAT_PREVIEW) await page.screenshot({path:process.env.LEAP_CHAT_PREVIEW+'/chat28-'+engine.name()+'-'+width+'.png',clip:{x:0,y:0,width,height:h}});
     const prev=attempts.length;
     await button.tap();
     await page.waitForFunction(()=>document.getElementById('chat-body').value==='');
     assert.equal(await input.evaluate(e=>document.activeElement===e),true);
     assert.equal(attempts.length,prev+1);
     assert.equal(attempts.at(-1).body,body.trim());
   }
   console.log(engine.name(),width,'4 sends OK');
   assert.deepEqual(errors,[]);
 }
 assert.equal(await page.getByRole('textbox',{name:'Mensagem',exact:true}).evaluate(e=>e===document.activeElement),true);await page.getByRole('textbox',{name:'Mensagem',exact:true}).blur();await page.waitForFunction(()=>!document.documentElement.classList.contains('kb-open'));await browser.close();browser=null;}
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));}
});
