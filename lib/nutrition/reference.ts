import {estimate as estimateFoco} from "./foco/nutrition.cjs";
import type { Reference } from "./planner";

/** Same indicative adult calculation and eligibility limits as the original
 * nutrition-targets.js. Only the resulting reference can leave the browser. */
export function estimate({age,height,weight,sex,activity,goal,eligible}:{
  age:number;height:number;weight:number;sex:string;activity:string;goal:string;eligible:boolean;
}):Reference|null {
  if(!Number.isInteger(age)||!["ganhar","manter","perder"].includes(goal))return null;
  const r=estimateFoco({age,height,weight,energySex:sex,activityLevel:activity,goal,nutritionEligible:eligible});
  if(r.status!=="ready")return null;
  const {kcal,protein,carbs,fat}=r;
  if(kcal==null||protein==null||carbs==null||fat==null)return null;
  return {goal:goal as Reference["goal"],kcal,protein,carbs,fat};
}
