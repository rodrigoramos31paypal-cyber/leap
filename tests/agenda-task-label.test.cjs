const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const exportsObject={};new Function('exports',ts.transpileModule(fs.readFileSync('lib/agenda-task-label.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(exportsObject);
const {agendaTaskTitle,agendaTaskLabel,agendaTaskWordLines}=exportsObject;
const measure=text=>Array.from(text).length*4.5;
const input={title:'Gravar receita para a semana',time:'12:00',duration:'45 min',rail:false,point:false,available:46,height:58,emojiWidth:13,timeWidth:21,durationWidth:24,measure};
test('agenda abbreviations identify the work while keeping the saved full title intact',()=>{
 const pairs=[['[TESTE] Resolver edição no AirBrush e exportar vídeos','AirBrush'],['Gravar receita para a semana','Gravar receita'],['Preparar capa e descrição do Reel','Preparar Reel'],['Organizar ficheiros de dezembro','Organizar ficheiros'],['Publicar 4 stories · 10:45, 11:40, 16:30 e 17:30','Story'],['Publicar Reel às 18:00','Publicar Reel']];
 for(const [title,expected]of pairs){assert.equal(agendaTaskTitle(title),expected);assert.equal(title,pairs.find(pair=>pair[1]===expected)[0]);}
 assert.equal(agendaTaskTitle('  Rever   orçamento mensal '),'Rever orçamento mensal');
 assert.equal(agendaTaskTitle('Tarefa · 10:00 e 11:00'),'Tarefa');
 assert.equal(agendaTaskTitle('Gravar para o almoço','Receitas'),'Gravar receita');
 assert.equal(agendaTaskTitle('Gravar wrap para o almoço'),'Gravar receita');
 assert.deepEqual(agendaTaskLabel({...input,title:'Gravar para o almoço',category:'Receitas'}).lines,['Gravar','receita']);
});
test('a real narrow day fits complete words on separate lines instead of reducing every task to an icon',()=>{
 const label=agendaTaskLabel(input);assert.equal(label.display,'card');assert.deepEqual(label.lines,['Gravar','receita']);assert.equal(label.showTime,true);assert.equal(label.showDuration,true);
 assert.deepEqual(agendaTaskWordLines('Preparar capa e descrição do Reel',46,3,measure),['Preparar','Reel']);
 assert.deepEqual(agendaTaskWordLines('Organizar ficheiros',46,3,measure),['Organizar','ficheiros']);
});
test('word fitting never slices, hyphenates or uses ellipses and respects actual available height',()=>{
 assert.deepEqual(agendaTaskWordLines('Supercalifragilisticamente relatório',20,3,measure),[]);
 assert.deepEqual(agendaTaskWordLines('Gravar receita',46,1,measure),['Gravar']);
 assert.deepEqual(agendaTaskWordLines('Gravar receita',46,0,measure),[]);
 const short=agendaTaskLabel({...input,height:38});assert.equal(short.display,'card');assert.deepEqual(short.lines,['Gravar']);assert.equal(short.showDuration,false);
 const compact=agendaTaskLabel({...input,height:26});assert.equal(compact.display,'time');assert.deepEqual(compact.lines,[]);
});
test('point publications are horizontal emoji and time; rails preserve the specific emoji',()=>{
 const point=agendaTaskLabel({...input,point:true,height:0});assert.equal(point.display,'time');assert.equal(point.marker,'12:00');assert.deepEqual(point.lines,[]);assert.equal(point.showDuration,false);
 assert.equal(agendaTaskLabel({...input,rail:true}).display,'emoji');
 assert.equal(agendaTaskLabel({...input,point:true,available:28}).display,'emoji');
});
test('wide compact markers may show a complete short title without word breaking',()=>{
 const label=agendaTaskLabel({...input,point:true,available:160});assert.equal(label.display,'title');assert.equal(label.marker,'Gravar receita · 12:00');assert(!/[\n…]/.test(label.marker));
});
test('untimed tasks have no agenda bar, while a failed private read stays visible',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync('app/admin/agenda/agenda-task-overlay.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 new Function('module','exports','require',code)(module,module.exports,name=>name==='./agenda-task-sheet'?{AgendaTaskSheetProvider:({children})=>children,useAgendaTaskUpdates:tasks=>tasks,AgendaTaskLink:({taskId,prefetch,...props})=>React.createElement('a',props)}:name==='./agenda-task-overlay.css'?{}:name==='@/lib/agenda-task-label'?exportsObject:name==='@/lib/agenda-task-layout'?{}:name==='next/link'?{default:()=>null}:require(name));
 const {AgendaTaskVisibility,AgendaTaskUntimed}=module.exports;
 const render=error=>renderToStaticMarkup(React.createElement(AgendaTaskVisibility,null,React.createElement(AgendaTaskUntimed,{plans:[{untimed:[{title:'[TESTE] Sem horário'}]}],error})));
 assert(!render(false).includes('Sem horário'));assert(!render(false).includes('agenda-task-untimed'));
 assert(render(true).includes('role="alert"'));assert(render(true).includes('Não foi possível carregar as tarefas privadas'));
});
test('manual availability conflicts have a discrete visible indicator and accessible full interval; scheduled points do not',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync('app/admin/agenda/agenda-task-overlay.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const Link=({prefetch,...props})=>React.createElement('a',props);
 new Function('module','exports','require',code)(module,module.exports,name=>name==='./agenda-task-sheet'?{AgendaTaskSheetProvider:({children})=>children,useAgendaTaskUpdates:tasks=>tasks,AgendaTaskLink:({taskId,prefetch,...props})=>React.createElement('a',props)}:name==='./agenda-task-overlay.css'?{}:name==='@/lib/agenda-task-label'?exportsObject:name==='@/lib/agenda-task-layout'?{}:name==='next/link'?Link:require(name));
 const {AgendaTaskVisibility,AgendaTaskDayOverlay}=module.exports;
 const base={id:'[TESTE]-manual',key:'manual',day:'2026-12-14',title:'[TESTE] Preparar Reel',emoji:'🎬',category:'Conteúdo',time:'09:15',endTime:'10:00',duration:'45 min',href:'/admin/o-meu-dia/tarefas/test-manual',point:false,rail:true,completed:false,top:720,height:58,visualHeight:58,hitHeight:44,lane:0,availabilityConflict:true};
 const scheduled={...base,id:'[TESTE]-scheduled',key:'scheduled',point:true,time:'18:00',endTime:'',duration:'',href:'/admin/o-meu-dia/tarefas/test-scheduled',availabilityConflict:false};
 const html=renderToStaticMarkup(React.createElement(AgendaTaskVisibility,null,React.createElement(AgendaTaskDayOverlay,{plan:{day:base.day,timed:[base,scheduled]}})));
 assert.equal((html.match(/data-task-conflict-indicator=/g)||[]).length,1);assert(html.includes('09:15–10:00'));assert(html.includes('Conflito de disponibilidade'));assert(html.includes('🎬'));
 const scheduledHtml=html.slice(html.indexOf('data-private-task="[TESTE]-scheduled"'));assert(!scheduledHtml.includes('data-task-conflict-indicator'));assert(!scheduledHtml.includes('Conflito de disponibilidade'));assert(!scheduledHtml.includes('18:00–'));
 const css=fs.readFileSync('app/admin/agenda/agenda-task-overlay.css','utf8');assert(/\.agenda-task-conflict-indicator\{[^}]*width:4px[^}]*background:#c3482d/.test(css));
});
test('task visibility never wraps or compresses session geometry and its toggle is inline only',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync('app/admin/agenda/agenda-task-overlay.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 new Function('module','exports','require',code)(module,module.exports,name=>name==='./agenda-task-sheet'?{AgendaTaskSheetProvider:({children})=>children,useAgendaTaskUpdates:tasks=>tasks,AgendaTaskLink:({taskId,prefetch,...props})=>React.createElement('a',props)}:name==='./agenda-task-overlay.css'?{}:name==='@/lib/agenda-task-label'?exportsObject:name==='@/lib/agenda-task-layout'?{}:name==='next/link'?()=>null:require(name));
 const {AgendaTaskFrame,AgendaTaskVisibility,AgendaTaskToggle}=module.exports,session=React.createElement('div',{'data-event-block':true,style:{position:'absolute',left:2,right:2,top:100,height:58}},'[TESTE] Session');
 assert.equal(renderToStaticMarkup(React.createElement(AgendaTaskFrame,{columns:3},session)),renderToStaticMarkup(session));
 assert.equal(renderToStaticMarkup(React.createElement(AgendaTaskToggle)), '');
 const provider=renderToStaticMarkup(React.createElement(AgendaTaskVisibility,null,session));assert(!provider.includes('role="switch"'),'provider adds no extra toolbar row');
 const withToggle=renderToStaticMarkup(React.createElement(AgendaTaskVisibility,null,React.createElement(AgendaTaskToggle)));assert(withToggle.includes('role="switch"'));assert(withToggle.includes('aria-label="Tarefas privadas"'));assert(withToggle.includes('aria-checked="true"'));
});
