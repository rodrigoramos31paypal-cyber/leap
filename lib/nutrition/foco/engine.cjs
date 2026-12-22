(function(root){
'use strict';
const tracks={geral:'Força Geral',gluteos:'Pernas e Glúteos',casa:'Treinar em Casa',inicio:'Iniciação'};
const experience={nunca:'base',parado:'intermedio',menos1:'intermedio',mais1:'avancado'};
const goalCode=p=>({perder:'gordura',ganhar:'massa'}[p.goal]||p.goal);
const equipmentOptions={
 casa:[
  ['dumbbells','Halteres'],['kettlebell','Kettlebell'],
  ['mat','Colchão ou tapete'],['band','Banda elástica']
 ],
 ginasio:[
  ['dumbbells','Halteres'],['barbell','Barra e discos'],
  ['flat_bench','Banco plano'],['incline_bench','Banco regulável'],
  ['cable','Polia alta e baixa'],['leg_press','Leg press'],
  ['leg_extension','Leg extension'],['leg_curl','Leg curl'],['band','Banda elástica']
 ]
};
const dumbbells=['halteres','dumbbells'];
const flatBench=['um banco plano ou regulável','flat_bench','incline_bench'];
const cable=['uma polia','cable'];
const freeWeights=['halteres ou uma barra com discos','dumbbells','barbell'];
const gymRequirements=new Map([
 ['Goblet squat',[dumbbells]],
 ['Dumbbell bench press',[dumbbells,flatBench]],
 ['Incline dumbbell press',[dumbbells,['um banco regulável','incline_bench']]],
 ['Single-arm dumbbell row',[dumbbells]],
 ['Romanian deadlift',[freeWeights]],['Hip thrust',[flatBench,freeWeights]],
 ['Shoulder press',[freeWeights]],['Lateral raise',[dumbbells]],['Biceps curl',[dumbbells]],
 ['Seated cable row',[cable]],['Lat pulldown',[cable]],
 ['Triceps pushdown',[cable]],['Face pull',[cable]],
 ['Cable fly',[cable]],['Cable kickback',[cable]],
 ['Leg press',[['a máquina de leg press','leg_press']]],
 ['Leg extension',[['a máquina de leg extension','leg_extension']]],
 ['Seated leg curl',[['a máquina de leg curl','leg_curl']]],
 ['Banded hip abduction',[['uma banda elástica','band']]]
]);
const homePackExercises=new Set([
 'Squat com mochila','Backpack row','Backpack row com maior carga','Backpack deadlift',
 'Supported backpack row','Step-up com mochila','Shoulder press com mochila'
]);
const homeFloorExercises=new Set([
 'Push-up no chão','Glute bridge','Single-leg glute bridge','Plank','Long-lever plank',
 'Dead bug','Dead bug com pernas estendidas','Bird dog','Bird dog com pausa',
 'Side-lying hip abduction','Side-lying hip abduction com banda'
]);
const bandVariant='Side-lying hip abduction com banda';
function homeEquipmentNote(equipment,name,withoutBand){
 const notes=[];
 const handWeight=equipment.includes('dumbbells')?'um halter':equipment.includes('kettlebell')?'um kettlebell':'';
 if(withoutBand)notes.push('Faz a versão sem banda.');
 if(name==='Bottle press'&&equipment.includes('dumbbells')){
  notes.push('Podes usar halteres em vez das garrafas, com uma carga que controles.');
 }else if(name==='Single-arm row'||name==='Single-arm row com maior carga'){
  notes.push('Usa '+(handWeight||'uma mochila fechada ou uma garrafa')+' e apoia a outra mão numa superfície firme.');
 }else if(handWeight&&['Single-leg Romanian deadlift','Bulgarian split squat'].includes(name)){
  notes.push('Podes acrescentar '+handWeight+' quando controlares o movimento.');
 }else if(homePackExercises.has(name)){
  const weight=name==='Shoulder press com mochila'&&handWeight==='um kettlebell'?'':handWeight;
  if(weight)notes.push('Podes usar '+weight+' em vez da mochila, com uma carga que controles.');
 }
 if(homeFloorExercises.has(name)){
  notes.push(equipment.includes('mat')?'Podes usar o colchão ou tapete neste exercício.':'Usa uma superfície firme e confortável.');
 }
 return notes.join(' ');
}
function gymEquipmentChoice(equipment,name,role,alternatives){
 const missing=(gymRequirements.get(name)||[]).filter(([, ...codes])=>!codes.some(code=>equipment.includes(code))).map(([label])=>label);
 if(!missing.length)return {name,note:''};
 const available=alternatives[name]?.find(({requires=[]})=>requires.every(codes=>codes.some(code=>equipment.includes(code))));
 if(available)return {...available,note:available.note||'Alternativa para o equipamento que tens disponível.'};
 const next=role==='X'?'Podes deixar este extra para outra sessão.':'Fala comigo para escolhermos uma alternativa.';
 return {name,note:'Este exercício usa '+missing.join(' e ')+'. '+next};
}
function recommendation(p){
 if(!p||!Object.hasOwn(experience,p.trainingExperience)||!p.trainingFocus||!p.trainingLimitation)return {pending:true};
 const age=p.age,bmi=p.weight/(p.height/100)**2,exp=p.trainingExperience;
 let level=experience[exp];
 if((age>=65||p.trainingLimitation==='dor')&&level==='avancado')level='intermedio';
 const individual=age<18||p.nutritionEligible!==true||p.trainingLimitation==='medica'||bmi<17;
 let track=null;
 if(!individual){
  if((exp==='nunca'&&(age>=65||p.activityLevel==='sedentary'||bmi>=35))||(bmi>=40&&exp!=='mais1'))track='inicio';
  else track=p.place==='casa'?'casa':p.trainingFocus==='gluteos'?'gluteos':'geral';
 }
 const ageBand=age<18?'menor':age<50?'a18':age<65?'a50':'a65';
 const reason=[p.place==='casa'?'Casa':'Ginásio',p.trainingFocus==='gluteos'?'pernas e glúteos':'corpo inteiro',{nunca:'a começar',parado:'regresso após pausa',menos1:'menos de 1 ano de treino',mais1:'mais de 1 ano de treino'}[exp],{gordura:'perder gordura',massa:'ganhar massa',manter:'manter e melhorar a forma'}[goalCode(p)]].join(' · ');
 return {track,level,bmi,ageBand,individual,reason,medical:age>=18&&p.nutritionEligible===true&&p.trainingLimitation==='medica'};
}
function prescription(p,track,day,exercise){
 const r=(p.derived??recommendation(p)),week=Math.ceil(day/7),role=exercise.role,advanced=r.level==='avancado',mass=goalCode(p)==='massa';
 if(role==='G'&&(track!=='casa'||p.trainingFocus!=='gluteos'))return null;
 if(role==='X'&&(!advanced||!mass||week===1))return null;
 let sets,rir;
 if(track==='inicio'){sets=week===1?'1':week===2?'1–2':'2';rir='3–4';}
 else if(p.trainingExperience==='parado'&&week===1){sets=2;rir='3';}
 else if(role==='G'){sets=advanced?3:2;rir=advanced?(mass||week===1?'2':'1'):(r.level==='base'?(week===1?'3':'2–3'):(week===1?'2–3':'1–2'));}
 else if(r.level==='base'){sets=role==='P'&&week>1?3:2;rir=week===1?'3':'2–3';}
 else if(r.level==='intermedio'){sets=role==='P'?3:2;rir=week===1?'2–3':role==='P'?'2':'1–2';}
 else if(mass){
  // A semana 2 introduz os extras. A série adicional dos principais entra na semana 3.
  sets=role==='P'?(week===3?4:3):2;rir='2';
 }else {sets=week===1?(role==='P'?3:2):(role==='P'?4:3);rir=week===1?'2':role==='P'?'1–2':'2';}
 if((p.derived?p.older:p.age>=50)&&role==='P')rir=String(rir).split('–').map(n=>Math.max(2,Number(n))).filter((v,i,a)=>a.indexOf(v)===i).join('–');
 return {sets,rir,reps:exercise.reps};
}
function exercises(program,p,track,kind,day,roles={},alternatives=root.FOCO_CONTENT?.exerciseAlternatives||{}){
 const slot=track+':'+kind;
 if(!program[slot])return null;
 const home=track==='casa'||(track==='inicio'&&p.place==='casa');
 const equipment=p.trainingEquipment?.[home||p.place==='casa'?'casa':'ginasio'];
 const known=Array.isArray(equipment);
 const advanced=(p.derived??recommendation(p)).level==='avancado';
 const hasLegPress=!home&&p.place!=='casa'&&(known?equipment.includes('leg_press'):p.legPressAvailable!==false);
 return program[slot].flatMap((item,index)=>{
  const exercise={...item,role:roles[slot+':'+index]||item.role};
  const dose=prescription(p,track,day,exercise);
  if(!dose)return [];
  let name=exercise.name;
  const withHardVariant=Boolean(track==='casa'&&exercise.hard&&exercise.hard!==exercise.name);
  const withoutBand=withHardVariant&&known&&exercise.hard===bandVariant&&!equipment.includes('band');
  if(advanced){
   if(name==='Goblet squat'&&hasLegPress)name='Leg press';
   if(track==='casa'&&!withoutBand)name=exercise.hard||name;
  }
  const choice=known&&!home?gymEquipmentChoice(equipment,name,exercise.role,alternatives):null;
  const equipmentNote=choice?.note??(home?homeEquipmentNote(known?equipment:[],name,advanced&&withoutBand):'');
  name=choice?.name??name;
  const harderAvailable=withHardVariant&&name===exercise.name&&!withoutBand&&(exercise.hard!==bandVariant||known);
  return [{...exercise,...dose,reps:choice?.reps??dose.reps,name,index,slot,baseName:exercise.name,key:name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),equipmentNote,harderAvailable}];
 });
}
function messages(p,track){
 const r=recommendation(p),out=[];
 if(goalCode(p)==='gordura')out.push((track||r.track)==='inicio'?'Nos dias de movimento leve, segue a caminhada do teu plano. São 10 min na semana 1, 15 min na semana 2 e 20 min na semana 3.':'Nos dias de recuperação, podes caminhar ou pedalar a um ritmo confortável. Se já estás habituado, 20–30 min pode ser uma boa opção.');
 if(goalCode(p)==='massa'&&p.place==='casa')out.push('Repete os movimentos do teu plano. Podes aumentar a carga ou escolher a versão mais difícil quando chegares ao topo das repetições com controlo.');
 if(p.age>=50)out.push('Aquece 8–10 min com 1–2 séries leves antes do primeiro exercício.');
 if(p.trainingLimitation==='dor')out.push('Se um exercício doer, salta-o ou troca-o e fala comigo. Para se a dor passar de 3 em 10.');
 if(r.bmi<18.5&&goalCode(p)==='gordura')out.push('Para o teu perfil, recomendo o objetivo Manter ou Ganhar massa muscular.');
 return out;
}
function progressTarget(dose){
 const reps=String(dose.reps).match(/^\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?(?:\s*(?:\/\s*lado|por lado|repetições|reps?))?\s*$/i);
 const sets=Number(String(dose.sets).split('–').at(-1));
 const rirText=String(dose.rir);
 if(!reps||!Number.isInteger(sets)||sets<1||sets>12||!/^\d{1,2}(?:–\d{1,2})?$/.test(rirText))return null;
 const rir=rirText.split('–').map(Number);
 if(rir.some(n=>n>10))return null;
 const maxReps=Number(reps[2]||reps[1]);
 return maxReps?{sets,maxReps,minRir:Math.min(...rir),maxRir:Math.max(...rir)}:null;
}
function progressHint(history,day,dose){
 if(!progressTarget(dose))return '';
 const previous=Object.keys(history||{}).map(Number).filter(n=>n<day).sort((a,b)=>b-a)[0];
 const record=history?.[previous],entries=record?.sets,target=record?.target;
 // Os registos antigos continuam disponíveis no histórico, sem assumir o objetivo desse dia.
 if(!target||!Number.isInteger(target.sets)||target.sets<1||!entries||entries.length<target.sets)return '';
 if(!entries.slice(0,target.sets).every(entry=>entry&&entry.reps>=target.maxReps&&Number.isFinite(entry.rir)&&entry.rir>=target.minRir&&entry.rir<=target.maxRir))return '';
 if(dose.harderAvailable)return 'Experimenta a versão mais difícil: '+displayName(dose.hard);
 return dose.slot?.startsWith('casa:')?'Mantém esta versão. Se o exercício permitir, experimenta uma carga ligeiramente maior.':'Sobe a carga';
}
// Translate only the visible label. Historical keys and media aliases stay stable.
const englishNames=new Map(Object.entries({
 'Single-leg stance com apoio':'Supported single-leg stance',
 'Step-up com mochila':'Backpack step-up',
 'Backpack row com maior carga':'Heavy backpack row',
 'Single-arm row com maior carga':'Heavy single-arm row',
 'Squat com mochila':'Backpack squat',
 'Shoulder press com mochila':'Backpack shoulder press',
 'Push-up no chão':'Floor push-up',
 'Side-lying hip abduction com banda':'Banded side-lying hip abduction',
 'Bird dog com pausa':'Bird dog with pause',
 'Dead bug com pernas estendidas':'Straight-leg dead bug',
 'Bicicleta · aquecimento':'Stationary bike warm-up',
 'Bicicleta · intervalos':'Stationary bike intervals',
 'Bicicleta · retorno à calma':'Stationary bike cool-down',
 'Aberturas na polia':'Cable fly',
 'Flexão de pernas sentada':'Seated leg curl',
 'Abdução deitada de lado':'Side-lying hip abduction'
}));
function displayName(name){return englishNames.get(name)??name;}
const api={displayName,tracks,equipmentOptions,recommendation,prescription,exercises,messages,progressHint,progressTarget,goalCode};
if(typeof module!=='undefined')module.exports=api;else root.FocoTraining=api;
})(typeof window==='undefined'?globalThis:window);
