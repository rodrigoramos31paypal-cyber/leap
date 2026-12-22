import {Check} from "lucide-react";
import {activeSlots,labels,mealOrder,toggle,type Preferences} from "@/lib/nutrition/planner";

export function MealPicker({prefs,change}:{prefs:Preferences;change:(p:Preferences)=>void}){
 const selected=activeSlots(prefs);
 return <div className="lp-picker">
 <p className="nl-sub">Escolhe as refeições que fazem parte do teu dia. Os horários são opcionais.</p>
 {mealOrder.map(k=>{
  const on=selected.includes(k);
  return <div key={k} className="lp-choice" data-active={on}>
   <button type="button" aria-pressed={on} onClick={()=>{
    const meals=toggle(selected,k),times={...prefs.times};
    if(on)delete times[k];
    change({...prefs,meals,count:meals.length,times});
   }}><span>{on&&<Check size={15}/>}</span>{labels[k]}</button>
   {on&&<div className="lp-clock">
   {!prefs.times?.[k]&&<span aria-hidden="true">+ Hora</span>}
   <input type="time" data-empty={!prefs.times?.[k]} aria-label={"Hora de "+labels[k]} value={prefs.times?.[k]??""} onChange={e=>{
    const times={...prefs.times};
    if(e.target.value)times[k]=e.target.value;else delete times[k];
    change({...prefs,times});
   }}/>
   {prefs.times?.[k]&&<button type="button" aria-label={"Remover hora de "+labels[k]} onClick={()=>{
     const times={...prefs.times};delete times[k];change({...prefs,times});
   }}>×</button>}
   </div>}
  </div>
 })}
 {!selected.length&&<p role="alert">Escolhe pelo menos uma refeição.</p>}
 </div>
}
