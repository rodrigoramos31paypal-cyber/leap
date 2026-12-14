const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
const categories=load('lib/record-categories.ts'),board=load('lib/record-board.ts',{'./record-categories':categories}),profile=load('lib/record-profile.ts',{'./record-categories':categories,'./record-board':board});
const def={id:'plank',title:'Prancha',description:'Duração aprovada.',unit:'seconds',direction:'higher',division_mode:'general',monthly:false,active:true};
const monthly={...def,id:'steps',title:'Passos no mês',unit:'steps',monthly:true};
let sequence=0;function row(client_id,value,extra={}){return {id:String(++sequence),client_id,name:client_id,category:'plank',period:'2026-12-01',value,performed_on:'2026-12-04',decided_at:'2026-12-05',...extra};}
test('former leading marks stay personal while only current tied holders enter the vitrine',()=>{
 const rows=[row('self',200),row('other',250)];let result=profile.profileRecordResults(rows,[],[def],'2026-12-01','self');assert.equal(result.current.length,0);assert.equal(result.personal[0].row.value,200);
 rows.push(row('self',250),row('self',250));result=profile.profileRecordResults(rows,[],[def],'2026-12-01','self');assert.equal(result.current.length,1);assert.equal(result.current[0].shared,true);assert.equal(board.clientRecordCount(rows,[def],'2026-12-01','self'),1);
});
test('monthly personal history retains each month best after rollover; leadership uses only the current month',()=>{
 const rows=[row('self',100000,{category:'steps',period:'2026-11-01'}),row('self',90000,{category:'steps',period:'2026-11-01'}),row('self',50000,{category:'steps',period:'2026-12-01'}),row('other',60000,{category:'steps',period:'2026-12-01'})];
 const result=profile.profileRecordResults(rows,[],[monthly],'2026-12-01','self');assert.equal(result.current.length,0);assert.deepEqual(result.personal.map(x=>[x.period,x.row.value]),[['2026-12-01',50000],['2026-11-01',100000]]);
 const afterRollover=profile.profileRecordResults(rows,[],[monthly],'2027-01-01','self');assert.equal(afterRollover.current.length,0);assert.equal(afterRollover.personal.length,2);
});
test('private and archived results remain personal without creating public record titles',()=>{
 const result=profile.profileRecordResults([row('other',200)],[row('self',500),row('foreign',999),row('self',700,{category:'archived'})],[def,{...def,id:'archived',active:false}],'2026-12-01','self');assert.equal(result.current.length,0);assert.deepEqual(result.personal.map(x=>x.row.value),[500,700]);
});
function component({visible=[],personal=[],definitions=[def],error=false}={}){
 let privateReads=0;
 const {RecordResults}=load('components/record-results.tsx',{'next/link':{default:()=>null},'@/lib/records':{visibleRecords:async()=>{if(error)throw Error('load failed');return visible},ownApprovedRecords:async()=>{privateReads++;return personal}},'@/lib/record-definitions':{recordDefinitions:async()=>definitions},'@/lib/record-categories':categories,'@/lib/record-profile':profile,'@/lib/record-date':load('lib/record-date.ts'),'@/lib/record-divisions':load('lib/record-divisions.ts'),'@/lib/record-participants':{},'@/components/record-edit':{},'@/components/record-participants':{},'@/lib/ranking-periods':{periodLabel:period=>period}});
 return {RecordResults,privateReads:()=>privateReads};
}
test('personal section is collapsed, neutral and preserves title value and performed date',async()=>{
 const f=component({personal:[row('self',244)]});const html=renderToStaticMarkup(await f.RecordResults({clientId:'self',compact:true,includeOwn:true,profileSection:'personal'}));assert.match(html,/<details/);assert.doesNotMatch(html,/<details[^>]*\bopen\b/);assert.match(html,/Melhores resultados pessoais/);assert.match(html,/Prancha/);assert.match(html,/4 min 04 s/);assert.match(html,/Realizado em/);assert.doesNotMatch(html,/gold-|lucide-medal|Recorde atual|Melhor resultado de sempre/);assert.equal(f.privateReads(),1);
});
test('public profile never asks for private results and has no current section for a personal best',async()=>{
 const f=component({visible:[row('self',200),row('other',250)],personal:[row('self',999)]});assert.equal(await f.RecordResults({clientId:'self',compact:true}),null);const html=renderToStaticMarkup(await f.RecordResults({clientId:'self',compact:true,profileSection:'personal'}));assert.match(html,/3 min 20 s/);assert.doesNotMatch(html,/16 min 39 s/);assert.equal(f.privateReads(),0);
});
test('an approved closed month renders in personal history rather than a false empty state',async()=>{
 const f=component({personal:[row('self',123456,{category:'steps',period:'2000-01-01',performed_on:'2000-01-25'})],definitions:[monthly]});const html=renderToStaticMarkup(await f.RecordResults({clientId:'self',compact:true,includeOwn:true,profileSection:'personal'}));assert.match(html,/2000-01/);assert.match(html,/123/);assert.doesNotMatch(html,/Ainda sem resultados/);
});
test('result loading failures show retry feedback rather than a false empty state',async()=>{
 const f=component({error:true});for(const options of [{},{clientId:'self',compact:true,profileSection:'personal'}]){const html=renderToStaticMarkup(await f.RecordResults(options));assert.match(html,/role="alert"/);assert.match(html,/Atualiza a página/);assert.doesNotMatch(html,/Ainda/)}
});
test('personal summary counts distinct proofs, keeps monthly context and omits redundant divisions',async()=>{
 const f=component({definitions:[def,monthly],personal:[row('self',244),row('self',123456,{category:'steps',period:'2000-01-01'}),row('self',234567,{category:'steps',period:'2000-02-01'})]});
 const html=renderToStaticMarkup(await f.RecordResults({clientId:'self',compact:true,includeOwn:true,profileSection:'personal'}));assert.match(html,/2 provas/);assert.match(html,/2000-01/);assert.match(html,/2000-02/);assert.doesNotMatch(html,/Geral|Masculino|Feminino/);assert.equal((html.match(/<li /g)||[]).length,3);assert.match(html,/shrink-0 text-right"><p[^>]*>4 min 04 s<\/p><p[^>]*>Realizado em/);
});
test('profiles without approved personal results do not render an empty accordion',async()=>{
 assert.equal(await component().RecordResults({clientId:'self',compact:true,includeOwn:true,profileSection:'personal'}),null);
});
