/* Indicative adult references; independent from recipe portions and completion. */
(function(root){
'use strict';
const activity={sedentary:1.2,low:1.4,moderate:1.6,high:1.8};
const adjustment={perder:0.9,manter:1,ganhar:1.05};
function estimate(p){
 if(!p)return {status:'missing'};
 const {age,weight,height,energySex,activityLevel,nutritionEligible,goal}=p;
 if([age,weight,height].some(v=>typeof v!=='number'||!Number.isFinite(v))||!['female','male'].includes(energySex)||!Object.hasOwn(activity,activityLevel)||!Object.hasOwn(adjustment,goal))return {status:'missing'};
 if(nutritionEligible!==true||age<18||age>78||weight<25||weight>350||height<100||height>250)return {status:'individual'};
 const bmi=weight/(height/100)**2;
 if(bmi<18.5||bmi>40)return {status:'individual'};
 const resting=10*weight+6.25*height-5*age+(energySex==='male'?5:-161);
 const maintenance=Math.round(resting*activity[activityLevel]/10)*10;
 const kcal=Math.round(resting*activity[activityLevel]*adjustment[goal]/10)*10;
 // Do not turn unsuitable estimates into apparently valid targets by clamping.
 if(kcal<(energySex==='female'?1200:1500)||kcal>5000)return {status:'individual'};
 const protein=Math.round(1.6*weight),fat=Math.round(kcal*0.3/9),carbs=Math.round((kcal-protein*4-fat*9)/4);
 if(carbs<=0||protein*4/kcal>0.35)return {status:'individual'};
 return {status:'ready',maintenance,kcal,protein,carbs,fat,factor:activity[activityLevel],adjustment:adjustment[goal]};
}
function markup(profile,{showValues=true}={}){
 const r=estimate(profile);const missing=[];if(!Number.isFinite(profile?.age))missing.push('idade');if(!Number.isFinite(profile?.height))missing.push('altura');if(!Number.isFinite(profile?.weight))missing.push('peso');if(!['female','male'].includes(profile?.energySex))missing.push('sexo');if(!Object.hasOwn(activity,profile?.activityLevel))missing.push('atividade diária');if(profile?.nutritionEligible!==true)missing.push('confirmação de elegibilidade');
 if(r.status!=='ready')return `<div class="nutrition-missing"><div><strong>${r.status==='missing'?'Dados em falta':'Estimativa indisponível'}</strong><p>${r.status==='missing'?'Falta preencher: '+missing.join(', ')+'. Abre os teus dados para mostrar a estimativa de kcal e macronutrientes.':'As referências automáticas não se aplicam aos dados indicados. Confirma as tuas metas com um nutricionista.'}</p></div><button type="button" class="text-button" data-nutrition-profile>${r.status==='missing'?'Completar dados':'Rever dados'} →</button></div>`;
 const fmt=n=>n.toLocaleString('pt-PT'),goalNote=r.adjustment===1?'Manutenção':r.adjustment<1?'Perder gordura · −10% face à manutenção':'Ganhar massa muscular · +5% face à manutenção';
 const goal=`<div class="nutrition-heading"><div><span>Objetivo</span><strong>${goalNote}</strong></div>${showValues?'<span>Estimativa</span>':''}</div>`;
 const values=showValues?`<dl class="nutrition-values"><div><dt>Energia</dt><dd>≈ ${fmt(r.kcal)} <small>kcal</small></dd></div><div><dt>Proteína</dt><dd>${fmt(r.protein)} <small>g</small></dd></div><div><dt>Hidratos</dt><dd>${fmt(r.carbs)} <small>g</small></dd></div><div><dt>Lípidos</dt><dd>${fmt(r.fat)} <small>g</small></dd></div></dl>`:'';
 return `${showValues?goal+values:''}<details class="nutrition-method"><summary>Como calculamos</summary>${showValues?'':goal}<p>Manutenção estimada (TDEE): ≈ ${fmt(r.maintenance)} kcal/dia. Equação de Mifflin–St Jeor com idade, altura, peso e sexo indicado, multiplicada por ${String(r.factor).replace('.',',')} para a tua atividade diária.</p><p>Proteína: 1,6 g/kg; lípidos: cerca de 30% da energia; hidratos: energia restante. Os valores são arredondados.</p><p>É um ponto de partida para adultos saudáveis, não uma prescrição nem o total das refeições. As receitas e porções não são ajustadas automaticamente a estas metas. Revê com o teu nutricionista conforme a evolução e as tuas necessidades.</p><div class="nutrition-sources"><a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noopener noreferrer">Equação de energia ↗</a><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/" target="_blank" rel="noopener noreferrer">Referência de proteína ↗</a></div><button type="button" class="text-button" data-nutrition-profile>Atualizar os meus dados →</button></details>`;
}
const api={estimate,markup};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FocoNutrition=api;
})(typeof window!=='undefined'?window:globalThis);
