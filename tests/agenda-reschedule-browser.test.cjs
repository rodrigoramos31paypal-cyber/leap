const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('mobile drag, request, direct move, busy confirmation and decision buttons', {timeout:90000},async()=>{
 const esbuild=require(process.env.LEAP_ESBUILD||'esbuild');
 const {webkit,chromium}=require(process.env.MY_DAY_PLAYWRIGHT||'playwright');
 const source=`import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {BookingBlock} from './app/admin/agenda/booking-popover';
 import {RescheduleDialog} from './app/admin/agenda/reschedule-dialog';
 import {Decision} from './components/decision';
 window.calls=[];window.refreshes=0;
 const b={id:'fixture',starts_at:'2026-12-29T08:00:00Z',ends_at:'2026-12-29T08:45:00Z',session_type:'individual',profiles:{full_name:'Pessoa Teste'},status:'confirmed'};
 createRoot(document.querySelector('main')).render(<>
 <div data-daycol="2026-12-29" style={{position:"absolute",top:-350,left:10,width:160,height:1440}}>
 <BookingBlock b={b} style={{top:480,width:150,height:45,position:'absolute'}} draggable rowTops={Array.from({length:24},(_,i)=>60*i)} rowHeights={Array(24).fill(60)}/>
 </div><RescheduleDialog/>
 <div style={{position:'absolute',top:250}}><Decision id="ask" turn staff={false}/><Decision id="hold" staff turn={false}/></div>
 </>);`;
 const deps={
 'next/link':'export default "a"',
 'next/navigation':'export function useRouter(){return {refresh(){window.refreshes++}}}',
 '@/components/viewer-mode':'export function useIsViewer(){return false}',
 '@/lib/change-actions':'export async function respondChange(...a){window.calls.push(a);await new Promise(r=>setTimeout(r,90));return window.issue||""} export async function alternatives(){return ["2026-12-30T12:15:00Z"]}',
 './actions':'export const confirmAttendanceAction=()=>{}, markNoShowAction=()=>{}, revertNoShowAction=()=>{}, cancelAdminAction=()=>{}, updateBookingDurationAction=()=>{},getPackPositionAction=()=>{}; export async function rescheduleBookingAdminAction(a){window.calls.push(a);return window.busy&&!a.force?{busy:true}:{ok:true}}'
 };
 const bundle=await esbuild.build({stdin:{contents:source,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'mocks',setup(b){
 b.onResolve({filter:/.*/},({path})=>deps[path]?{path,namespace:'mock'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mock'},({path})=>({contents:deps[path],loader:'js'}));
 }}]});
 const css=fs.readdirSync('.next/static/css').filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync('.next/static/css/'+f,'utf8')).join('');
 for(const engine of[webkit,chromium]){
 const browser=await engine.launch(engine===chromium&&process.env.LEAP_BROWSER?{executablePath:process.env.LEAP_BROWSER}:{});
 try{for(const width of[320,440]){
 const page=await browser.newPage({viewport:{width,height:width===320?568:956},hasTouch:true,isMobile:true,timezoneId:'Europe/Lisbon'});
 page.setDefaultTimeout(4000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<!doctype html><html class="dark"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><body><main></main></body></html>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 const btn=name=>page.getByRole('button',{name,exact:true});
 const drag=async()=>{
  await page.locator('[data-event-block] button').first().waitFor();
  await page.mouse.move(60,133);await page.mouse.down();await page.mouse.move(60,160,{steps:5});await page.mouse.up();
  await page.getByRole('dialog').waitFor();
  assert.match(await page.getByRole('dialog').innerText(),/08:30/);
 };
 await drag();const field=page.getByRole('textbox');
 assert.equal(await field.getAttribute('maxlength'),'700');
 await field.fill('Nota');await btn('Enviar pedido').evaluate(b=>{b.click();b.click()});
 await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.deepEqual(await page.evaluate(()=>window.calls),[['fixture','ask','2026-12-29T08:30:00.000Z','Nota']]);
 await drag();await btn('Reagendar diretamente').tap();
 assert.equal(await field.getAttribute('maxlength'),'1000');
 assert.equal(await page.getByRole('dialog').getByRole('checkbox').count(),0);
 assert.match(await page.getByRole('dialog').innerText(),/aviso na LEAP/);
 await field.fill('Nota privada');
 await btn('Reagendar').tap();await page.getByRole('dialog').waitFor({state:'hidden'});
 const move=await page.evaluate(()=>window.calls[1]);
 assert.equal(move.durationMin,45);assert.equal('notify' in move,false);assert.equal(move.message,'Nota privada');assert.equal(move.force,false);
 await drag();await page.evaluate(()=>window.busy=true);
 await btn('Reagendar diretamente').tap();await btn('Reagendar').tap();
 await btn('Sim, reagendar à mesma').waitFor();
 assert.equal(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
 await btn('Cancelar').tap();await btn('Reagendar').tap();await btn('Sim, reagendar à mesma').tap();
 await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>window.calls.at(-1).force),true);
 await drag();await btn('Fechar reagendamento').tap();await page.getByRole('dialog').waitFor({state:'hidden'});
 for(const [name,act] of [['Aceitar','accept'],['Recusar','decline'],['Retirar pedido','withdraw']]){
   await btn(name).tap();await page.waitForFunction(a=>window.calls.at(-1)[1]===a,act);
 }
 await btn('Propor outro horário').tap();
 await page.getByLabel('Dia alternativo').fill('2026-12-30');
 await btn('Propor 12:15').tap();await page.waitForFunction(()=>window.calls.at(-1)[1]==='counter');
 assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close()}
 }
});
