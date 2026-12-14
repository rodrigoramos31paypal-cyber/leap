const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const esbuild=require('/private/tmp/leap-my-day-tools/node_modules/esbuild');
const {chromium,webkit}=require('/Users/joaopedromendes/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const output='output/agenda-private-tasks';
const uuid=(group,n)=>`${group}000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

function realisticWeek(){
 const days=Array.from({length:7},(_,i)=>`2026-12-${14+i}`),trainer=uuid('2',1),names=['Ana Demo','Bruno Exemplo','Catarina Teste','Duarte Modelo','Elsa Fictícia','Filipe Treino','Gabriela Demo','Hugo Exemplo'];
 const bookings=[];let sequence=0;
 for(let d=0;d<7;d++)for(const [index,time]of(d<5?['07:45','09:00','10:15','11:15','14:00','15:15','17:00','18:15']:d===5?['09:00','10:15','11:30']:['10:00']).entries()){
  const starts=Date.parse(days[d]+'T'+time+':00Z');sequence++;
  bookings.push({id:uuid('4',sequence),client_id:uuid('1',sequence),trainer_id:trainer,starts_at:new Date(starts).toISOString(),ends_at:new Date(starts+45*60000).toISOString(),profiles:{full_name:names[(sequence-1)%names.length]},status:index===6&&d===2?'no_show':'confirmed',session_type:index===4&&d===3?'dupla':'individual',...(index===4&&d===3?{partner_profiles:{full_name:'Parceiro Demo'}}:{})});
 }
 bookings.push({...bookings[13],id:uuid('4',90),client_id:uuid('1',90),profiles:{full_name:'Irene Modelo'},starts_at:'2026-12-15T15:15:00Z',ends_at:'2026-12-15T16:00:00Z'});
 const specs=[
  ['2026-12-14','08:00',30,'🎥 Preparar conteúdos para a semana','🎥'],
  ['2026-12-14','09:15',45,'Rever planeamento e objetivos comerciais','📝'],
  ['2026-12-14','09:20',30,'Enviar propostas de parcerias comerciais','🤝'],
  ['2026-12-14','11:15',null,'Ponto de revisão semanal','📍'],
  ['2026-12-14','12:30',45,'Gravar vídeo para o canal','🎬'],
  ['2026-12-14','18:30',null,'Rever materiais e preparar amanhã','📍'],
  ['2026-12-15','10:00',60,'Estudar proposta de colaboração','📚'],
  ['2026-12-15','14:00',40,'Publicar atualização do projeto','📣'],
  ['2026-12-16','08:15',45,'🧠 Planear conteúdos de treino e nutrição','🧠'],
  ['2026-12-16','17:15',null,'Enviar materiais de referência','📎'],
  ['2026-12-17','09:15',45,'Editar apresentação comercial para parceiros','💻'],
  ['2026-12-17','19:30',30,'Preparar o dia seguinte','🌙'],
  ['2026-12-18','09:00',30,'Confirmar propostas e próximos passos','✅'],
  ['2026-12-18','12:00',90,'Organizar materiais e referências para conteúdos da próxima semana','📚'],
  ['2026-12-19','10:00',null,'Rever objetivos da semana seguinte','🎯'],
  ['2026-12-20','18:00',45,'Organizar referências e notas do assistente','🗂️'],
 ];
 const tasks=specs.map(([planned_on,time,duration,title,emoji],i)=>({id:uuid('3',i+1),title,planned_on,completed_at:null,cancelled_at:null,details:{emoji,category:'Planeamento',planned_start:time,duration_min:duration}}));
 for(let i=0;i<8;i++)tasks.push({id:uuid('3',50+i),title:['Organizar ficheiros de referência','Rever ideias para conteúdos','Confirmar materiais de apoio','Atualizar notas do projeto'][i%4],planned_on:days[i<5?0:i%7],completed_at:i<4?'2026-12-14T06:30:00Z':null,cancelled_at:null,details:{emoji:['🗂️','💡','📚','📝'][i%4],category:'Sem horário'}});
 const blocks=days.slice(0,4).map((day,i)=>({id:uuid('6',i+1),trainer_id:trainer,starts_at:day+'T12:00:00Z',ends_at:day+'T14:00:00Z',reason:null,private_owner:true,private_detail:null}));
 const reserved=[{series_id:uuid('7',1),client_name:'Reserva Demo',starts_at:'2026-12-17T10:00:00Z',ends_at:'2026-12-17T10:45:00Z'}];
 return{days,tasks,bookings,blocks,reserved,trainer};
}

async function buildFixture(data){
 const source=fs.readFileSync('app/admin/agenda/page.tsx','utf8');
 const imports=['BookingBlock:booking-popover','AgendaScrollTo7am:agenda-scroll-to-7am','MonthPicker:month-picker','WeekSwipeNav:week-swipe-nav','SlotClickLayer:slot-click-layer','BusyBlock:busy-block','HabitualUnavailable:agenda-settings'].map(pair=>{const[n,f]=pair.split(':');return `import{${n}}from ${JSON.stringify(path.resolve('app/admin/agenda/'+f+'.tsx'))};`}).join('');
 const weekSource="import React from'react';import{groupGenericBlocks,unavailableWindows}from "+JSON.stringify(path.resolve('lib/calendar-model.ts'))+";import{agendaTaskLayout,agendaTaskVisualIntervals}from "+JSON.stringify(path.resolve('lib/agenda-task-layout.ts'))+";import{AgendaTaskFrame,AgendaTaskDayOverlay,AgendaTaskUntimed}from "+JSON.stringify(path.resolve('app/admin/agenda/agenda-task-overlay.tsx'))+";"+imports+source.slice(source.indexOf('const HOUR_START'),source.indexOf('function MonthView')).replace('function WeekView(','export function WeekView(')+source.slice(source.indexOf('type DayBucket'));
 const entry=`import React from'react';import{createRoot}from'react-dom/client';import{WeekView}from'week-fixture';
 import{AgendaTaskVisibility}from ${JSON.stringify(path.resolve('app/admin/agenda/agenda-task-overlay.tsx'))};
 import{TopBar}from ${JSON.stringify(path.resolve('components/top-bar.tsx'))};import{BottomNav}from ${JSON.stringify(path.resolve('components/bottom-nav.tsx'))};
 import{AdminChatIcon}from ${JSON.stringify(path.resolve('components/admin-chat-icon.tsx'))};import{PrivateAgendaTools}from ${JSON.stringify(path.resolve('app/admin/agenda/private-block.tsx'))};
 import{taskPresentation}from ${JSON.stringify(path.resolve('lib/task-presentation.ts'))};
 const data=${JSON.stringify(data)};window.fixtureData=data;window.fixtureOriginal=JSON.stringify(data);window.expectedTasks=Object.fromEntries(data.tasks.map(t=>[t.id,taskPresentation(t)]));
 window.serverCalls=[];window.mutations=[];window.reschedules=[];window.newBookings=[];window.fetch=async()=>({ok:true,json:async()=>({unread:0})});
 window.addEventListener('agenda:reschedule',e=>window.reschedules.push(e.detail));window.addEventListener('agenda:newbooking',e=>window.newBookings.push(e.detail));
 createRoot(document.getElementById('root')).render(<div id="admin-app-shell" className="flex h-[var(--app-height,100dvh)] flex-col overflow-hidden bg-bone-50 dark:bg-ink-900 md:block md:h-auto md:min-h-[100dvh] md:overflow-visible">
 <TopBar title="Admin" unread={0} userId="synthetic-owner" right={<AdminChatIcon/>} notifLink="/admin/notificacoes" homeHref="/admin/dashboard" wide/>
 <div className="mx-auto flex w-full min-h-0 max-w-7xl flex-1 overflow-y-auto overflow-x-hidden md:flex-none md:overflow-visible md:gap-6 md:px-4 md:py-6"><main className="min-w-0 flex-1 px-4 py-5 pb-6 md:px-0 md:py-0 md:pb-6">
 <p data-fixture-label className="mb-2 text-[10px] text-ink-500">PRÉ-VISUALIZAÇÃO LOCAL · DADOS SINTÉTICOS</p>
 <AgendaTaskVisibility><div className="space-y-3"><PrivateAgendaTools day="2026-12-14" view="week" trainerId={data.trainer} categories={[]} expanded={false}/>
 <WeekView start={new Date('2026-12-14T00:00:00')} expanded={false} privateTasks={data.tasks} bookings={data.bookings} blocks={data.blocks} reserved={data.reserved} notesMap={new Map()} clientNotesMap={new Map()} teamNotesMap={new Map()} sessionsLeftMap={new Map()} lastCreditIds={new Set()} canBook={true} avail={new Map([1,2,3,4,5].map(day=>[day,[[420,1200]]]))} prevHref="/admin/agenda?d=2026-12-07" nextHref="/admin/agenda?d=2026-12-21"/>
 </div></AgendaTaskVisibility></main></div><BottomNav variant="admin" personal/></div>);`;
 const actionNames=new Set();for(const file of [...fs.readdirSync('app/admin/agenda').filter(f=>f.endsWith('actions.ts')).map(f=>'app/admin/agenda/'+f),'app/admin/definicoes/actions.ts'])for(const hit of fs.readFileSync(file,'utf8').matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g))actionNames.add(hit[1]);
 const actions=[...actionNames].map(name=>`export const ${name}=async(...args)=>{window.serverCalls.push(${JSON.stringify(name)});${/^get|Weekdays/.test(name)?'':'window.mutations.push('+JSON.stringify(name)+');'}return ${name==='getPackPositionAction'?'null':'{}'}};`).join('');
 const link="import React from'react';export default function Link({children,href,prefetch,onNavigate,...props}){return <a href={href} {...props} onClick={event=>{props.onClick?.(event);if(!event.defaultPrevented){event.preventDefault();window.lastTaskHref=href;window.navigationCount=(window.navigationCount||0)+1}}}>{children}</a>}";
 const logo=fs.readFileSync('public/images/logo.png').toString('base64');
 const bundle=await esbuild.build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,loader:{'.css':'empty'},platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture-boundaries',setup(b){
  b.onResolve({filter:/^week-fixture$/},()=>({path:'week',namespace:'week'}));b.onLoad({filter:/.*/,namespace:'week'},()=>({contents:weekSource,loader:'tsx',resolveDir:process.cwd()}));
  b.onResolve({filter:/^next\/(navigation|link|image)$/},a=>({path:a.path,namespace:'mock'}));
  b.onResolve({filter:/(?:^|\/)[\w-]*actions$/},()=>({path:'actions',namespace:'mock'}));
  b.onResolve({filter:/viewer-mode$/},()=>({path:'viewer',namespace:'mock'}));b.onResolve({filter:/notification-bell$/},()=>({path:'notifications',namespace:'mock'}));b.onResolve({filter:/push-client$/},()=>({path:'push',namespace:'mock'}));
  b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='next/link'?link:a.path==='next/navigation'?"export const useRouter=()=>({push:href=>window.lastNav=href,replace:href=>window.lastNav=href,refresh(){}});export const usePathname=()=>'/admin/agenda';":a.path==='next/image'?`import React from'react';export default function Image({priority,sizes,...props}){return <img {...props} src="data:image/png;base64,${logo}"/>}`:a.path==='viewer'?"export const useIsViewer=()=>false;":a.path==='notifications'?"import React from'react';import{Bell}from'lucide-react';export function NotificationBell(){return <button aria-label='Notificações' className='rounded-md p-2 text-bone-100'><Bell size={18}/></button>}":a.path==='push'?"export async function unsubscribePush(){}":actions,loader:'tsx',resolveDir:process.cwd()}));
 }}]});return bundle.outputFiles[0].text;
}

async function scrollHour(page,hour){await page.locator('#agenda-week-scroll').evaluate((el,h)=>{const label=[...document.querySelector('[data-timeaxis]').children].find(row=>row.textContent===String(h).padStart(2,'0'));el.scrollTop=Number.parseFloat(label.style.top)-4;},hour);}
function assertPngSize(file,width,height){const png=fs.readFileSync(file);assert.equal(png.readUInt32BE(16),width);assert.equal(png.readUInt32BE(20),height);}

test('realistic agenda overlays preserve booking interaction and fit iPhone 17 Pro Max 440×956 without broken task labels',{timeout:180000},async()=>{
 fs.mkdirSync(output,{recursive:true});
 execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','app/globals.css','-o','/private/tmp/leap-agenda-task-preview.css','--minify'],{stdio:'pipe'});
 const data=realisticWeek(),bundle=await buildFixture(data),css=fs.readFileSync('/private/tmp/leap-agenda-task-preview.css','utf8')+fs.readFileSync('app/admin/agenda/agenda-task-overlay.css','utf8');
 const results=[];
 for(const engine of[chromium,webkit]){
  const fallback=engine===chromium?'/private/tmp/leap-chat-browsers/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell':'/private/tmp/foco-controls-webkit/webkit-2336/pw_run.sh';const browser=await engine.launch(fs.existsSync(fallback)?{executablePath:fallback}:{});
  try{
   const context=await browser.newContext({viewport:{width:440,height:956},deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'pt-PT',timezoneId:'Europe/Lisbon'});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.setContent('<html class="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style></head><body><div id="root"></div></body></html>');await page.addScriptTag({content:bundle});
   await page.getByLabel('Tarefas privadas visíveis',{exact:true}).waitFor();await scrollHour(page,7);
   assert.equal(await page.locator('[data-daycol]').count(),7);assert.equal(await page.locator('#app-top-bar').count(),1);assert.equal(await page.locator('#app-bottom-nav').count(),1);
   assert.equal(await page.getByText('Ocupado',{exact:true}).count(),0,'generic private blocks use the approved grey background renderer');assert((await page.getByRole('button',{name:'Consultar horário habitual deste dia',exact:true}).count())>0,'habitual unavailable intervals use the real component');
   assert.equal(await page.evaluate(()=>innerWidth),440);assert.equal(await page.evaluate(()=>innerHeight),956);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const untimed=page.getByLabel('Tarefas privadas sem horário',{exact:true});assert((await untimed.boundingBox()).height<=80,'completed/untimed tasks begin as one compact section');assert((await untimed.locator('[data-private-task]:visible').count())<=3);
   const expand=untimed.locator('button[aria-expanded]').first();await expand.click();assert.equal(await expand.getAttribute('aria-expanded'),'true');assert.equal(await untimed.locator('[data-private-task]:visible').count(),8);
   const expandedEmoji=await untimed.locator('[data-private-task]').evaluateAll(nodes=>nodes.map(el=>({id:el.dataset.privateTask,emoji:el.querySelector('[data-task-emoji]')?.textContent})));const allExpected=await page.evaluate(()=>window.expectedTasks);for(const marker of expandedEmoji)assert.equal(marker.emoji,allExpected[marker.id].emoji);await expand.click();
   const markerStyles=await page.locator('[data-private-task], [data-private-task] *').evaluateAll(nodes=>nodes.map(el=>({writing:getComputedStyle(el).writingMode,wrap:getComputedStyle(el).overflowWrap,break:getComputedStyle(el).wordBreak})));assert(markerStyles.every(s=>s.writing==='horizontal-tb'&&s.wrap!=='anywhere'&&s.break!=='break-all'),'task markers never stack letters vertically or break words anywhere');
   assert.equal(await page.locator('[data-private-task] br').count(),0,'times are not split by forced line breaks');
   const markers=await page.locator('[data-private-task]').evaluateAll(nodes=>nodes.map(el=>({id:el.dataset.privateTask,title:el.title,label:el.getAttribute('aria-label'),emoji:el.querySelector('[data-task-emoji]')?.textContent,short:el.querySelector('.agenda-task-title')?.textContent,display:el.dataset.taskDisplay})));
   const expected=await page.evaluate(()=>window.expectedTasks);for(const marker of markers){assert.equal(marker.emoji,expected[marker.id].emoji);assert(marker.title.includes(expected[marker.id].title));assert(marker.label.includes(expected[marker.id].title));if(marker.display==='title'&&marker.short){assert(marker.short.trim().split(/\s+/).length<=2);assert(expected[marker.id].title.startsWith(marker.short.trim()));assert(!/[.…]/.test(marker.short));}}
   const task=page.locator(`[data-private-task="${data.tasks[1].id}"]`);await task.scrollIntoViewIfNeeded();assert((await task.boundingBox()).height>=44,'compact appearance retains a touchable hit area');
   await task.tap();assert.equal(await page.evaluate(()=>window.lastTaskHref),'/admin/o-meu-dia/tarefas/'+data.tasks[1].id);assert.deepEqual(await page.evaluate(()=>window.mutations),[]);assert.deepEqual(await page.evaluate(()=>window.newBookings),[]);
   const monday=page.locator('[data-daycol="2026-12-14"]');const session=monday.locator('[data-private-task-session-frame] [data-event-block] > button').filter({hasText:'Bruno'}).first();await session.scrollIntoViewIfNeeded();const sessionBox=await session.boundingBox(),taskBox=await task.boundingBox();assert(sessionBox&&taskBox);assert(sessionBox.width>15);assert(sessionBox.x+sessionBox.width<=taskBox.x+.6,'rails keep the existing booking hit area separate');
   await session.tap();await page.getByRole('link',{name:'Bruno Exemplo',exact:true}).waitFor();await page.keyboard.press('Escape');
   const point=await session.boundingBox();await page.mouse.move(point.x+point.width/2,point.y+Math.min(18,point.height/2));await page.mouse.down();await page.mouse.move(point.x+point.width/2,point.y+Math.min(18,point.height/2)+45,{steps:6});await page.mouse.up();assert.equal((await page.evaluate(()=>window.reschedules)).at(-1)?.bookingId,data.bookings[1].id,'session drag still reaches its existing reschedule event');
   const beforeHide=(await session.boundingBox()).width;await page.getByLabel('Tarefas privadas visíveis',{exact:true}).uncheck();assert.equal(await page.locator('[data-private-task]').count(),0);assert((await session.boundingBox()).width>beforeHide);await page.getByLabel('Tarefas privadas visíveis',{exact:true}).check();
   await scrollHour(page,12);const longTask=data.tasks.find(t=>t.planned_on==='2026-12-18'&&t.details.duration_min===90);const compact=page.locator(`[data-private-task="${longTask.id}"]`);await compact.scrollIntoViewIfNeeded();
   await page.waitForFunction(id=>document.querySelector('[data-private-task="'+id+'"]')?.dataset.taskCompact==='true',longTask.id);
   const compactBox=await compact.boundingBox();assert(Math.abs(compactBox.height-44)<1,'ninety-minute compact marker has no invisible duration-sized hit box');
   const hourHeight=await page.locator('[data-timeaxis]').evaluate(el=>{const labels=[...el.children];return parseFloat(labels.find(row=>row.textContent==='13').style.top)-parseFloat(labels.find(row=>row.textContent==='12').style.top)});
   const below={x:compactBox.x+compactBox.width/2,y:compactBox.y+hourHeight*50/60};assert.equal(await page.evaluate(p=>!!document.elementFromPoint(p.x,p.y)?.closest('[data-private-task]'),below),false);
   await page.mouse.click(below.x,below.y);assert.equal((await page.evaluate(()=>window.newBookings)).at(-1)?.date,'2026-12-18','fifty minutes below a compact marker reaches the free calendar slot');
   await scrollHour(page,7);await page.mouse.move(2,2);const cssPhoto=`${output}/iphone17-pro-max-${engine.name()}-440x956.png`,retinaPhoto=`${output}/iphone17-pro-max-${engine.name()}-1320x2868.png`;
   await page.screenshot({path:cssPhoto,fullPage:false,scale:'css'});await page.screenshot({path:retinaPhoto,fullPage:false,scale:'device'});assertPngSize(cssPhoto,440,956);assertPngSize(retinaPhoto,1320,2868);
   await scrollHour(page,14);await page.screenshot({path:`${output}/iphone17-pro-max-${engine.name()}-440x956-afternoon.png`,fullPage:false,scale:'css'});
   assert.equal(await page.evaluate(()=>JSON.stringify(window.fixtureData)===window.fixtureOriginal),true,'titles, completion, sessions, reservations and availability source data are unchanged');assert.deepEqual(errors,[]);
   const top=await page.locator('#app-top-bar').boundingBox(),bottom=await page.locator('#app-bottom-nav').boundingBox();assert(top.y>=0&&top.y+top.height<956);assert(bottom.y+bottom.height<=956.5,'device screenshot contains the complete real admin navigation');
   results.push({engine:engine.name(),viewport:{width:440,height:956},deviceScaleFactor:3,bookings:data.bookings.length,tasks:data.tasks.length,untimedInitialHeight:(await untimed.boundingBox()).height,markers:markers.length,sourceUnchanged:true,screenshots:[cssPhoto,retinaPhoto]});
   await context.close();
  }finally{await browser.close();}
 }
 fs.writeFileSync(`${output}/iphone17-pro-max-verification.json`,JSON.stringify({syntheticOnly:true,results},null,2));
});
