const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const load=(file,mocks={})=>{const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,name=>name in mocks?mocks[name]:require(name));return exports};
const calendar=load('lib/my-day-model.ts'),model=load('lib/task-details-model.ts',{'./my-day-model':calendar}),relations=load('lib/task-dependencies.ts',{'./task-details-model':model,'./my-day-model':calendar});
const record='c733e62c-2a86-40b4-a5c7-b80bfa931c47',files='4134a128-35fc-4749-93a5-0a50808bfbb6',third='00000000-0000-4000-8000-000000000033';
const pair=()=>[{id:record,title:'Gravar conteúdos para o Instagram — wrap crocante de frango na air fryer',planned_on:'2026-12-16',completed_at:null,details:{planned_start:'12:00',duration_min:90}},{id:files,title:'Organizar os ficheiros da gravação do wrap crocante de frango',planned_on:'2026-12-14',completed_at:null,details:{planned_start:'13:30',duration_min:20}}];
test('existing recipe/files titles yield a suggestion and chronology warning without linking, moving or completing records',()=>{
 const tasks=pair(),before=JSON.stringify(tasks),suggestions=relations.taskDependencySuggestions(tasks[1],tasks);
 assert.equal(suggestions.length,1);const suggestion=suggestions[0];assert.equal(suggestion.relation,'suggested');assert.equal(suggestion.predecessor_id,record);assert.equal(suggestion.predecessor_status,'pending');assert.equal(suggestion.chronology_conflict,true);assert.equal(suggestion.suggested_on,'2026-12-16');assert.equal(suggestion.requires_approval,true);assert.equal(JSON.stringify(tasks),before);
 assert.equal(relations.taskDependencySuggestions({...tasks[1],title:'Organizar ficheiros'},tasks).length,0);
 assert.equal(relations.taskDependencySuggestions({...tasks[1],title:'Organizar os ficheiros da gravação de outra receita'},tasks).length,0);
});
test('saved relations distinguish pending, completed, cancelled and unavailable without cascading completion',()=>{
 const tasks=pair(),task={...tasks[1],details:{...tasks[1].details,depends_on:[record]}};
 assert.equal(relations.taskDependencySuggestions(task,tasks)[0].relation,'saved');
 const done={...tasks[0],completed_at:'2026-12-13T10:00:00Z'};const suggestion=relations.taskDependencySuggestions(task,[done]);assert.equal(suggestion[0].predecessor_status,'completed');assert.equal(suggestion[0].chronology_conflict,false);assert.equal(task.completed_at,null);
 assert.equal(relations.taskDependencySuggestions(task,[{...tasks[0],cancelled_at:'2026-12-13T10:00Z'}])[0].predecessor_status,'cancelled');
 assert.equal(relations.taskDependencySuggestions(task,[])[0].predecessor_status,'unavailable');
});
test('opening a moved predecessor identifies the affected downstream task and never targets the current task for rescheduling',()=>{
 const tasks=pair(),before=JSON.stringify(tasks),suggestions=relations.taskDependentSuggestions(tasks[0],tasks);
 assert.equal(suggestions.length,1);assert.equal(suggestions[0].direction,'dependent');assert.equal(suggestions[0].task_id,files);assert.equal(suggestions[0].task_title,tasks[1].title);assert.equal(suggestions[0].predecessor_id,record);assert.equal(suggestions[0].chronology_conflict,true);assert.equal(suggestions[0].relation,'suggested');assert.equal(JSON.stringify(tasks),before);
 tasks[1].details.depends_on=[record];assert.equal(relations.taskDependentSuggestions(tasks[0],tasks)[0].relation,'saved');
 tasks[1].completed_at='2026-12-14T16:00Z';assert.equal(relations.taskDependentSuggestions(tasks[0],tasks)[0].chronology_conflict,false);assert.equal(tasks[0].completed_at,null);
});
test('same-day dependency compares real end/start and editor guards self/cycles',()=>{
 const tasks=pair();tasks[0].planned_on=tasks[1].planned_on;tasks[0].details={planned_start:'13:00',duration_min:90};tasks[1].details.depends_on=[record];
 assert.equal(relations.taskDependencySuggestions(tasks[1],tasks)[0].chronology_conflict,true);
 assert.match(relations.taskDependencySelectionError(files,files,tasks),/si própria/);
 assert.match(relations.taskDependencySelectionError(record,files,tasks),/ciclo/);
 assert.match(relations.taskDependencySelectionError(files,third,tasks),/disponível/);
 assert.equal(relations.taskDependencySelectionError(files,record,tasks),null);
});
test('dependency metadata rejects invalid, duplicated and excessive IDs while old metadata remains readable',()=>{
 assert.deepEqual(model.normalizeTaskDetails({instructions:'Original'}).depends_on,[]);
 assert.equal(model.validateTaskDetails({depends_on:[record]}),null);
 for(const depends_on of [null,'id',['invalid'],[record,record.toUpperCase()],Array.from({length:21},(_,i)=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'))])assert(model.validateTaskDetails({depends_on}));
 assert.deepEqual(model.normalizeTaskDetails({depends_on:[record,record,'invalid']}).depends_on,[record]);
 assert.deepEqual(model.taskSummaryDetails({depends_on:[record],instructions:'Not in summary'}).depends_on,[record]);
 assert.equal('instructions' in model.taskSummaryDetails({depends_on:[record],instructions:'Not in summary'}),false);
});
