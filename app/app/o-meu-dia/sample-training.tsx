import {useState} from "react";
import Image from "next/image";
import type {Workout} from "./training";

export function SampleTraining({workout:w}:{workout:Workout}){
 const [open,toggle]=useState(false);
 const [summary,report]=useState("");
 return <section className="lp-preview">
  <div className="lp-cover">
   <Image src="/images/studio/treino-cordas.webp" unoptimized width={420} height={240} alt=""/>
   <h3>Treino A · {w.title}<small>No ginásio · {w.minutes} min · {w.exercises.length} exercícios</small></h3>
  </div>
  <button className="nl-line" aria-expanded={open} onClick={()=>toggle(!open)}>
   <b>01</b><span><strong>{w.exercises[0].name}</strong><small>{w.exercises[0].reps} repetições</small>
   <span className="nl-gold">{open?"Fechar demonstração":"▶ Ver vídeo e registar séries"}</span></span>
  </button>
  <div hidden={!open}>
   {open&&<video controls playsInline muted autoPlay aria-label="Supino com halteres" src="/leap-supino.mp4"/>}
   <form onChange={()=>report("")} onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const rows=[];
    for(const n of [1,2,3]){
     const kg=data.get("kg"+n), reps=data.get("rep"+n), rir=data.get("rir"+n);
     if(!kg&&!reps&&!rir)continue;
     if(!reps)return report("Indica as repetições da série "+n+".");
     rows.push([n+"ª série",kg&&kg+" kg",reps+" rep.",rir&&"RIR "+rir].filter(Boolean).join(" · "));
    }
    report(rows.length?"Registo de exemplo\n"+rows.join("\n"):"Preenche pelo menos uma série.");
   }}>
    {[1,2,3].map(n=><div key={n} className="flex items-center gap-2 my-2"><span>{n}.</span>
     {(["kg","rep","rir"] as const).map(k=><label key={k} className="min-w-0 flex-1 text-xs">
      {{kg:"Kg",rep:"Rep.",rir:"RIR"}[k]}
      <input aria-label={k+" série "+n} name={k+n} type="number" inputMode={k==="kg"?"decimal":"numeric"} min={k==="rep"?1:0} max={k==="rir"?10:1000} step={k==="kg"?0.1:1} placeholder="–"/>
     </label>)}
    </div>)}
    <p className="nl-sub mb-2">RIR indica quantas repetições ainda conseguias fazer. Este exemplo não fica no histórico.</p>
    <button className="nl-primary">Experimentar registo</button>
    <p role="status" className="whitespace-pre-line nl-gold">{summary}</p>
   </form>
  </div>
  {w.exercises.slice(1).map((ex,i)=><div className="nl-line" key={ex.name}><b>0{i+2}</b>{ex.name}</div>)}
 </section>
}
