const fs=require("fs"),assert=require("node:assert/strict"),test=require("node:test");
test("LEAP+ · componentes móveis com ações simuladas",async()=>{
 const es=require(process.env.LEAP_ESBUILD||"esbuild");
 const code=(await es.build({stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
 import React from "react";import {createRoot} from "react-dom/client";
 import {ClientDay} from "./app/app/o-meu-dia/client-day";
 import {Assign,Library} from "./app/admin/leap-mais/editor";
 import {initial} from "./lib/nutrition/coaching";
 import workouts from "./lib/nutrition/leap-workouts.json";
 import {bookRecipes as recipes} from "./lib/nutrition/recipes";
 import {buildPlan} from "./lib/nutrition/planner";
 const days=Array.from({length:7},(_,i)=>"2026-12-"+(21+i)),today=days[1],activity={days,today,byDay:days.map(()=>[])};
 const coach={prefs:{payload:initial,revision:'fixture'},assignments:[],logs:[]};
 const root=createRoot(document.querySelector("main"));window.calls=[];
 window.view=(v)=>root.render((v==="client"||v==="first")?<ClientDay key={v} activity={activity} workouts={workouts} access={{status:"active",expiresAt:null}} coach={v==="first"?{assignments:[],logs:[]}:coach} recipes={recipes} saved={{plan:buildPlan(recipes,days[0]),revision:null}}/>:<div className="coach"><Assign workouts={workouts} today={today} client="fixture" assignments={[]}/><Library key={v} food={v==="food"} lib={{recipes,workouts,revisions:{}}}/></div>);window.view("first");
 `},bundle:true,jsx:"automatic",write:false,define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"offline",setup(b){
 b.onResolve({filter:/^(next\/|server-only$|\.\/(coach-)?actions$)/},a=>({path:a.path,namespace:"mock"}));
 b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:'export default ()=>null;export const useRouter=()=>({refresh(){}});export const saveNutritionPlan=async()=>({revision:"mock"});export const renewalChoice=async()=>"saved";export const saveCoach=async x=>{window.calls.push(x);return "revision"};export const publishItem=async x=>{window.calls.push(x);return ""}'}))
 }}]})).outputFiles[0].text;
 const {chromium}=require(process.env.HOME+"/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
 const b=await chromium.launch({executablePath:process.env.LEAP_BROWSER});
 try{
 const p=await b.newPage({offline:true,viewport:{width:440,height:956},hasTouch:true});
 p.setDefaultTimeout(2500);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 const css=".next/static/css/";
 await p.setContent('<html class="dark"><style>'+fs.readdirSync(css).map(x=>fs.readFileSync(css+x,"utf8")).join("")+'</style><body class="bg-black text-white"><main class="p-4"></main></body></html>');
 await p.addScriptTag({content:code});
 const click=t=>p.getByText(t,{exact:true}).first().click();
 const pick=async t=>p.getByRole("dialog").getByText(t,{exact:true}).first().click();
 const dialog=await p.getByRole("dialog").elementHandle();
 await pick("Continuar →");
 await p.getByRole("button",{name:"Voltar",exact:true}).click();
 await pick("Continuar →");
 assert.ok(await dialog.evaluate(el=>el.isConnected&&el===document.querySelector('[role="dialog"]')));await pick("Continuar →");await pick("Sugestões rápidas");await pick("Força");await pick("Intermédio");await pick("Em casa");await pick("Sem material");
 await p.getByRole("dialog").getByText("Quanto tempo tens para treinar?").waitFor();
 for(const n of [20,30,45,60])assert.equal(await p.getByRole("dialog").getByText(n+" min",{exact:true}).count(),1);
 await pick("30 min");await pick("2 treinos");
 assert.equal(await p.locator('input:checked').count(),0);
 await pick("Partilhar com o João e guardar");assert.ok(await p.evaluate(()=>["history","performance","feedback","food","reference"].every(k=>window.calls[0].prefs[k]===true)));
 await p.getByRole("dialog").waitFor({state:"hidden"});
 assert.equal(await p.evaluate(()=>window.calls[0].prefs.minutes),30);
 assert.equal(await p.evaluate(()=>window.calls[0].prefs.experience),"Intermédio");
 await p.evaluate(()=>window.view("client"));
 await p.getByLabel("Preferências LEAP+").waitFor();
 assert.equal(await p.getByRole("dialog").count(),0);
 await p.getByLabel("Preferências LEAP+").click();await p.getByText("Que refeições fazes por dia?").waitFor();
 await p.getByRole("button",{name:"Fechar",exact:true}).click();
 await click("Começar treino");
 for(let i=0;i<3;i++)await click("Seguinte");await click("Terminar treino");
 await p.locator('select[name=state]').selectOption("part");await click("Guardar treino");
 await p.getByText(/Core curto · Parcial/).first().waitFor();
 assert.equal(await p.evaluate(()=>window.calls[1].full),false);
 for(const width of [440,375]){
 await p.setViewportSize({width,height:956});
 for(const v of ["admin","food"]){
 await p.evaluate(v=>window.view(v),v);
 await click(v==="admin"?"+ Novo treino":"+ Nova receita");
 await p.getByText("Guardar",{exact:true}).first().waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 await click("← Biblioteca");
 }}
 await click("Atribuir treino");await p.getByLabel("Modo de treino").selectOption("free");await p.getByRole("button",{name:"Atribuir treino",exact:true}).click();
 assert.equal(await p.evaluate(()=>window.calls.at(-1).value.mode),"free");assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
