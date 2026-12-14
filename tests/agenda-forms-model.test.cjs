const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,name=>mocks[name]??require(name));return exports;}
const model=load('lib/agenda-form-model.ts',{'./my-day-model':load('lib/my-day-model.ts')});

test('selected agenda interval preserves clicked minute and explicit end without crossing days',()=>{
 assert.deepEqual(model.selectedAgendaInterval('15:37',45),{from:'15:37',to:'16:22'});
 assert.deepEqual(model.selectedAgendaInterval('15:37',45,'16:00'),{from:'15:37',to:'16:00'});
 assert.deepEqual(model.selectedAgendaInterval('23:45',45),{from:'23:45',to:'23:59'});
 assert.equal(model.selectedAgendaInterval('25:00',45),null);
 assert.equal(model.selectedAgendaInterval('23:59',45),null);
});
test('agenda interval validates date, time, weekdays and free period before any mutation',()=>{
 const valid={date:'2026-12-15',from:'11:00',to:'17:00'};
 assert.equal(model.validateAgendaInterval(valid),null);
 for(const change of [{date:'2026-02-30'},{from:'25:00'},{to:'10:00'},{dateTo:'2026-12-14'},{needsWeekdays:true,weekdays:[]},{freeFrom:'10:00',freeTo:'12:00'},{freeFrom:'12:30',freeTo:'12:00'},{freeFrom:'11:00',freeTo:'17:00'}])assert.equal(typeof model.validateAgendaInterval({...valid,...change}),'string');
 assert.equal(model.validateAgendaInterval({...valid,needsWeekdays:true,weekdays:[2],dateTo:'2026-12-20',freeFrom:'12:30',freeTo:'14:00'}),null);
});
test('rule audit compares intervals without consolidating duplicates or changing exception-bearing sources',()=>{
 const rules=[{id:'one',trainer_id:'t',day_of_week:2,start_time:'11:00',end_time:'17:00',skips:['2026-12-15']},{id:'two',trainer_id:'t',day_of_week:2,start_time:'11:00',end_time:'17:00',skips:[]},{id:'three',trainer_id:'t',day_of_week:2,start_time:'16:00',end_time:'18:00'},{id:'four',trainer_id:'other',day_of_week:2,start_time:'11:00',end_time:'17:00'},{id:'five',trainer_id:'t',day_of_week:2,start_time:'17:00',end_time:'18:00',active:false}];
 const original=JSON.stringify(rules),pairs=model.auditAgendaRules(rules);assert.equal(pairs.length,3);assert.equal(pairs.filter(pair=>pair.kind==='duplicate').length,1);assert.equal(pairs[0].first,rules[0]);assert.equal(pairs[0].second,rules[1]);assert.equal(JSON.stringify(rules),original);
});

function loadSkip(boundary){
 const source=fs.readFileSync('app/admin/agenda/actions.ts','utf8'),ast=ts.createSourceFile('actions.ts',source,ts.ScriptTarget.Latest,true);
 const names=['applyRecurringDateSkip','skipRecurringDateAction','skipRecurringOccurrenceAction'];
 const declarations=ast.statements.filter(node=>ts.isFunctionDeclaration(node)&&names.includes(node.name?.text));
 const code=ts.transpileModule(declarations.map(node=>source.slice(node.getStart(ast),node.end)).join('\n'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};new Function('exports',...Object.keys(boundary),code)(exports,...Object.values(boundary));return exports;

}
test('legacy occurrence suspension scopes one rule and validates accessible trainer and matching day',async()=>{
 const trainer='00000000-0000-4000-8000-000000000004',rule='00000000-0000-4000-8000-000000000010',inserts=[],queries=[];
 let accessible=[trainer],data={id:rule,day_of_week:2},writeError=null;
 const db={from(table){const filters=[];const q={select(){return q},eq(key,value){filters.push([key,value]);return q},maybeSingle(){queries.push({table,filters});return Promise.resolve({data,error:null})},insert(row){inserts.push(row);return Promise.resolve({error:writeError})}};return q}};
 const api=loadSkip({requireStaff:async()=>{},getAccessibleTrainerIds:async()=>accessible,createClient:async()=>db,setFlash:async()=>{},revalidateAvailabilityViews:()=>{}});
 const skip=api.skipRecurringOccurrenceAction;
 const fields=extra=>{const f=new FormData();for(const[k,v]of Object.entries({trainerId:trainer,date:'2026-12-15',recurringId:rule,...extra}))f.set(k,v);return f};
 assert.deepEqual(await skip(fields({})),{ok:true});assert.deepEqual(inserts.at(-1),{trainer_id:trainer,skip_date:'2026-12-15',recurring_id:rule});assert.deepEqual(queries.at(-1).filters,[['id',rule],['trainer_id',trainer]]);
 const before=inserts.length;data={id:rule,day_of_week:1};assert.match((await skip(fields({}))).error,/ocorrência/);assert.equal(inserts.length,before);
 data=null;assert((await skip(fields({}))).error);assert.equal(inserts.length,before);
 accessible=[];assert.match((await skip(fields({}))).error,/permissão/);assert.equal(inserts.length,before);
 accessible=[trainer];assert.match((await skip(fields({date:'2026-02-30'}))).error,/dia válido/);assert.equal(inserts.length,before);
 data={id:rule,day_of_week:2};writeError={code:'23505'};assert.deepEqual(await skip(fields({})),{ok:true});
 writeError=null;const beforeMissing=inserts.length;assert.match((await skip(fields({recurringId:''}))).error,/regra/);assert.equal(inserts.length,beforeMissing);assert.equal(await api.skipRecurringDateAction(fields({recurringId:''})),undefined);assert.deepEqual(inserts.at(-1),{trainer_id:trainer,skip_date:'2026-12-15'});
});
