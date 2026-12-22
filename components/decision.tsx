"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {respondChange,alternatives} from "@/lib/change-actions";
export function Decision({id,staff,turn}:{id:string;staff:boolean;turn:boolean}){
 const [pending,run]=useTransition(),[error,set]=useState(""),[date,choose]=useState(false),[slots,list]=useState<string[]>([]),router=useRouter();
 function send(action:string,start?:string){run(async()=>{try{const e=await respondChange(id,action,start);set(e);router.refresh()}catch{set("Atualiza a conversa para confirmar o estado.")}})}
 return <fieldset disabled={pending} className="flex flex-wrap gap-2">
 {turn?<><button className="btn-primary" onClick={()=>send("accept")}>Aceitar</button><button className="btn-outline" onClick={()=>send("decline")}>Recusar</button>
 {!staff&&<button className="underline" onClick={()=>choose(!date)}>Propor outro horário</button>}</>:staff?<button className="underline" onClick={()=>send("withdraw")}>Retirar pedido</button>:<span>A aguardar o PT</span>}
 {date&&<><input aria-label="Dia alternativo" className="input" type="date" onChange={e=>{const day=e.target.value;list([]);run(async()=>{try{const s=await alternatives(id,day);list(s);set(s.length?"":"Sem horários disponíveis.")}catch{set("Não foi possível consultar a agenda.")}})}}/>
 {slots.map(s=><button key={s} className="btn-outline" onClick={()=>send("counter",s)}>Propor {new Date(s).toLocaleTimeString("pt-PT",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Lisbon"})}</button>)}</>}
 {error&&<p role="alert">{error}</p>}</fieldset>
}
