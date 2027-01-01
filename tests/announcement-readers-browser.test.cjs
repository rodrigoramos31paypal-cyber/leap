const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const esbuild=require(process.env.LEAP_ESBUILD||'esbuild');
const {webkit,chromium}=require(process.env.MY_DAY_PLAYWRIGHT||'playwright');

test('Comunicados · published list and private reader search on mobile, empty and offline states',async()=>{
 const code=`
 import {createRoot} from 'react-dom/client';
 import Page from './app/admin/comunicados/page';
 const root=createRoot(document.querySelector('main'));
 window.people=['Inês Martins','Miguel Ribeiro','Sofia Costa','André Almeida'].map((name,i)=>({id:String(i),name,at:'2027-01-01T10:0'+(9-i)+':00Z'}));
 window.renderPage=async notice=>{
   const page=await Page({searchParams:Promise.resolve({tab:'publicados',notice})});
   root.render(page);
 };
 window.renderPage();`;
 const mocks={
   'next/navigation':'export const useRouter=()=>({refresh(){window.refreshed=true}})',
   'next/link':'export default "a"', 'next/image':'export default "img"',
   '@/lib/announcement-drafts':'export const savedAnnouncementDrafts=async()=>[],savedAnnouncementDraft=()=>null',
   '@/lib/announcement-presets':'export const DECEMBER_RANKING_DRAFT={id:"draft"}',
   '@/lib/podium-drafts':'export const podiumDraftSummaries=async()=>[],podiumDrafts=async()=>[]',
   '@/components/podium-draft-card':'export const PodiumDraftCard=()=>null,CreatePodiumDraft=()=>null',
   '@/lib/authz':'export const requireOwner=async()=>{}',
   '@/components/announcement-editor':'export const AnnouncementEditor=()=>null,RetireAnnouncement=()=>null',
   '@/lib/ranking-periods':'export const currentPeriodLisbon=()=>""',
   '@/lib/announcement-readers':'export async function announcementReaders(id){window.calls=(window.calls||0)+1;return id==="a"?window.people:id==="b"?[]:null}',
   '@/lib/supabase/server':`
    const item={title:'Pódio Ranking LEAP · Dezembro 2026',body:'Parabéns a todos os que participaram!',active:true,published_at:'2027-01-01',expires_at:'2099-01-01',opens:[{count:4}]};
    export function createAdminClient(){return {from(){return {select(){return this},eq(){return this},order(){return this},limit(){return {data:['a','b','c'].map(id=>({...item,id}))}},maybeSingle(){return {data:item}}}}}}`
 };
 const result=await esbuild.build({stdin:{contents:code,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,
   platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
   plugins:[{name:'mock',setup(b){
     b.onResolve({filter:/.*/},a=>mocks[a.path]||a.path.endsWith('.module.css')?{path:a.path,namespace:'mock'}:undefined);
     b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]||'export default {}'}));
   }}]});
 const css=fs.readdirSync('.next/static/css').filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync('.next/static/css/'+f,'utf8')).join('\n');
 for (const engine of [webkit,chromium]){
   const browser=await engine.launch(engine===chromium&&process.env.LEAP_BROWSER?{executablePath:process.env.LEAP_BROWSER}:{});
   try{
    const page=await browser.newPage({viewport:{width:440,height:956},isMobile:true,deviceScaleFactor:2,timeZoneId:'America/New_York'});
    page.setDefaultTimeout(4000);
    await page.setContent('<html lang="pt-PT" class="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main class="px-4 py-4"></main></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0].text});
    await page.getByText(/4 aberturas/).first().waitFor();
    assert.equal(await page.evaluate(()=>window.calls||0),0);
    await page.evaluate(()=>window.renderPage('a'));
    await page.getByText('Quem abriu').click();
    await page.getByText('4 clientes').waitFor();
    assert.equal(await page.locator('time').count(),4);
    assert.match(await page.locator('time').first().textContent(),/10:09/);
    if(engine===webkit && process.env.LEAP_CHAT_PREVIEW)
      await page.locator('main').screenshot({path:process.env.LEAP_CHAT_PREVIEW+'/leap-quem-abriu.png'});
    for(const width of [440,375,320]){
      await page.setViewportSize({width,height:760});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await page.locator('details').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
    }
    const search=page.getByLabel('Procurar por nome');
    await search.fill('ines');await page.getByText('Inês Martins').waitFor();
    assert.equal(await page.locator('time').count(),1);
    await search.fill('Zzz');await page.getByText('Nenhum nome encontrado.').waitFor();
    await page.getByText('Atualizar').click();await page.waitForFunction(()=>window.refreshed);
    await page.evaluate(()=>window.renderPage('b'));await page.getByText('0 clientes').waitFor();
    await page.getByText('Quem abriu').click();await page.getByText(/Ainda não há aberturas/).waitFor();
    await page.evaluate(()=>window.renderPage('c'));await page.getByRole('alert').waitFor();
   }finally{await browser.close()}
 }
});
