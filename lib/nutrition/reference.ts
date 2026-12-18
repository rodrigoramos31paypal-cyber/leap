import type { Reference } from "./planner";

/** Same indicative adult calculation and eligibility limits as the original
 * nutrition-targets.js. Only the resulting reference can leave the browser. */
export function estimate({age,height,weight,sex,activity,goal,eligible}:{
  age:number;height:number;weight:number;sex:string;activity:string;goal:string;eligible:boolean;
}):Reference|null {
  if(!eligible||!Number.isInteger(age)||!Number.isFinite(height)||!Number.isFinite(weight)||
    age<18||age>78||height<100||height>250||weight<25||weight>350||
    (sex!=="female"&&sex!=="male")||(goal!=="manter"&&goal!=="perder"&&goal!=="ganhar"))return null;
  const factor=activity==="low"?1.4:activity==="moderate"?1.6:activity==="high"?1.8:0;
  const bmi=weight/(height/100)**2;
  if(!factor||bmi<18.5||bmi>40)return null;
  const rest=10*weight+6.25*height-5*age+(sex==="male"?5:-161);
  const kcal=Math.round(rest*factor*({manter:1,perder:0.9,ganhar:1.05})[goal]/10)*10;
  if(kcal<(sex==="female"?1200:1500)||kcal>5000)return null;
  const protein=Math.round(1.6*weight),fat=Math.round(kcal*0.3/9),carbs=Math.round((kcal-protein*4-fat*9)/4);
  if(carbs<=0||protein*4/kcal>0.35)return null;
  return {goal,kcal,protein,carbs,fat};
}
