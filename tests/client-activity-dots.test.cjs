const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
test('activity dots preserve PT dates, disabled dates and booking selection',async()=>{
  const {webkit, chromium}=require(process.env.MY_DAY_PLAYWRIGHT||'playwright');
  const esbuild=require(process.env.LEAP_ESBUILD||'esbuild');
  const entry=`import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {MonthCalendar} from './components/month-calendar';
    const date=n=>new Date(2026,11,n);
    const markers={'2026-12-24':['autonomous'],'2026-12-25':['cardio'],'2026-12-27':['cardio','autonomous']};
    createRoot(document.querySelector('main')).render(<div className="client-booking"><div><div className="label">Dia</div>
    <MonthCalendar markToday selected={date(28)} minDate={date(27)} maxDate={date(55)} activityDays={markers}
      bookedDays={['2026-12-27']} availableDays={new Set(['2026-12-28','2026-12-29'])}
      onSelect={d=>window.chosen=d.getDate()}/></div></div>);`;
  const bundle=await esbuild.build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  const dir='.next/static/css';
  const css=fs.readdirSync(dir).filter(x=>x.endsWith('.css')).map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
  for(const engine of [webkit,chromium]){
    const browser=await engine.launch(engine===chromium&&process.env.LEAP_BROWSER?{executablePath:process.env.LEAP_BROWSER}:{});
    try{
      for(const [width,height] of [[320,568],[390,844],[440,956]]){
        const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,timezoneId:'Europe/Lisbon'});
        await page.clock.setFixedTime(new Date('2026-12-27T14:00:00Z'));
        await page.setContent('<html class="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style></head><body><div id="client-app-shell"><main class="px-4"></main></div></body></html>');
        await page.addScriptTag({content:bundle.outputFiles[0].text});
        const pt=page.getByRole('button',{name:'27 Dezembro com sessão Treino extra Cardio'});
        await pt.waitFor({timeout:4000});
        assert.equal(await pt.isDisabled(),true);
        assert.equal(await pt.locator('span > span').count(),2);
        for(const name of ['24 Dezembro Treino extra','25 Dezembro Cardio']){
          const day=page.getByRole('button',{name});
          assert.ok(await day.isDisabled());
          assert.equal(await day.locator('span > span').count(),1);
        }
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        assert.ok(await pt.evaluate(b=>{
          const r=b.getBoundingClientRect();
          return Array.from(b.querySelectorAll('span > span')).every(s=>{
            const p=s.getBoundingClientRect();
            return p.width>=4 && p.top>r.top+r.height/2 && p.bottom<=r.bottom;
          });
        }));
        if(process.env.LEAP_ACTIVITY_PREVIEW && engine===webkit){
          await page.locator('.card').screenshot({path:process.env.LEAP_ACTIVITY_PREVIEW+'/agenda-'+width+'.png'});
        }
        await page.getByRole('button',{name:'29',exact:true}).tap();
        assert.equal(await page.evaluate(()=>window.chosen),29);
        await page.getByRole('button',{name:'Mês seguinte'}).tap();
        await page.getByText('Janeiro 2027').waitFor();
        assert.equal(await page.getByText('Cardio').count(),0);
        await page.getByRole('button',{name:'Mês anterior'}).tap();
        await pt.waitFor();
        assert.equal(await page.evaluate(()=>window.chosen),29);
        await page.close();
      }
    }finally{await browser.close()}
  }
});
