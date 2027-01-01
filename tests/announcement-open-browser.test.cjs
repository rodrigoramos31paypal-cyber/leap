const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require(process.env.LEAP_ESBUILD || 'esbuild');
const {webkit,chromium} = require(process.env.MY_DAY_PLAYWRIGHT || 'playwright');

test('client opens requested announcement ahead of older popups, only confirms that one and handles expired links',async()=>{
 const code = `
 import {createRoot} from 'react-dom/client';
 import Page from './app/app/comunicados/page';
 import {AnnouncementPopup} from './components/announcement-popup';
 window.reads=[]; window.requests=0; window.badges=0;
 window.fetch=async()=>{window.requests++;throw Error('unexpected popup')};
 window.addEventListener('leap:notifications-update',()=>window.badges++);
 const root=createRoot(document.querySelector('main'));
 window.openTest=async aviso=>{
  const page=await Page({searchParams:Promise.resolve({aviso})});
  root.render(<><AnnouncementPopup/>{page}</>);
 };
 window.openTest('chosen');`;
 const mocks={
   'next/navigation':`export const useRouter=()=>({replace(){}}),usePathname=()=>'/app/comunicados',redirect=()=>{throw Error('redirect')}`,
   'next/image':'export default "img"', 'next/link':'export default "a"',
   '@/lib/supabase/server':'export const getCurrentProfile=async()=>({role:"client",approval_status:"approved"})',
   '@/lib/announcements':`export const recentAnnouncements=async()=>[{id:'old',title:'Mais antigo',published_at:'2026-12-01'}],
   publishedAnnouncement=async id=>id==='chosen'?{id,title:'🎉 Bom Ano, família LEAP!',body:'Texto para teste'}:null`,
   '@/app/admin/comunicados/actions':`export const loadPublishedAnnouncement=async()=>null,
    acknowledgeAnnouncement=async id=>{window.reads.push(id);return {ok:true}}`
 };
 const result=await esbuild.build({stdin:{contents:code,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,
   platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
   plugins:[{name:'mock',setup(b){
     b.onResolve({filter:/.*/},a=>mocks[a.path]||a.path.endsWith('.module.css')?{path:a.path,namespace:'mock'}:undefined);
     b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]||'export default {}'}));
   }}]});
 for(const engine of [webkit,chromium]){
   const browser=await engine.launch(engine===chromium&&process.env.LEAP_BROWSER?{executablePath:process.env.LEAP_BROWSER}:{});
   try{
     const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true});
     page.setDefaultTimeout(4000);
     await page.setContent('<main></main>');
     await page.addScriptTag({content:result.outputFiles[0].text});
     await page.getByRole('dialog',{name:'🎉 Bom Ano, família LEAP!'}).waitFor();
     assert.equal(await page.getByRole('dialog').count(),1);
     await page.waitForFunction(()=>window.badges===1);
     assert.deepEqual(await page.evaluate(()=>window.reads),['chosen']);
     await page.getByLabel('Fechar comunicado').click();
     await page.evaluate(()=>window.openTest('expired'));
     await page.getByText('Este comunicado já não está disponível.').waitFor();
     assert.equal(await page.getByRole('dialog').count(),0);
     assert.deepEqual(await page.evaluate(()=>[window.requests,window.reads]),[0,['chosen']]);
     await page.evaluate(()=>{
       Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
       return window.openTest('chosen');
     });
     await page.getByRole('dialog').waitFor();
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     assert.deepEqual(await page.evaluate(()=>window.reads),['chosen']);
     await page.evaluate(()=>{
       delete document.visibilityState;
       document.dispatchEvent(new Event('visibilitychange'));
     });
     await page.waitForFunction(()=>window.badges===2);
     assert.deepEqual(await page.evaluate(()=>window.reads),['chosen','chosen']);
   }finally{await browser.close()}
 }
});
