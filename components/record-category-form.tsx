"use client";
import {useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {saveRecordCategory} from "@/app/admin/recordes/actions";
import {recordUnits,type RecordDefinition} from "@/lib/record-categories";
export function RecordCategoryForm({definition}:{definition?:RecordDefinition}){
 const router=useRouter();const request=useRef<string|null>(null);const [message,setMessage]=useState("");const [pending,start]=useTransition();
 return <form className="space-y-4" onSubmit={event=>{event.preventDefault();const form=event.currentTarget;const data=new FormData(form);request.current??=crypto.randomUUID();data.set("id",definition?.id??request.current);start(async()=>{try{const result=await saveRecordCategory(data);if(result.error){setMessage(result.error);return;}setMessage("Prova guardada.");if(!definition){form.reset();request.current=null;}router.refresh();}catch{setMessage("Não foi possível guardar. Tenta novamente.");}});}}>
 <fieldset disabled={pending} className="min-w-0 space-y-4">
 <label className="block text-sm">Nome da prova<input className="input mt-1 w-full" name="title" required minLength={2} maxLength={80} defaultValue={definition?.title} placeholder="Ex.: Flexões"/></label>
 <label className="block text-sm">Regras e comprovativo<textarea className="input mt-1 min-h-28 w-full" name="description" required minLength={5} maxLength={1500} defaultValue={definition?.description} placeholder="Explica como fazer a prova e o que deve aparecer no comprovativo."/></label>
 {!definition?<><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Resultado<select aria-label="Unidade do resultado" name="unit" className="input mt-1 w-full">{Object.entries(recordUnits).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label className="text-sm">Vence quem tiver<select name="direction" className="input mt-1 w-full"><option value="higher">O maior resultado</option><option value="lower">O menor resultado</option></select></label></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="monthly"/>Competição mensal</label></>:<><p className="text-xs text-ink-500">{recordUnits[definition.unit]} · {definition.direction==="higher"?"Maior resultado":"Menor resultado"} · {definition.monthly?"Mensal":"De sempre"}</p><label className="flex items-center gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={definition.active}/>Prova ativa</label></>}
 <label className="block text-sm">Classificação<select name="division_mode" className="input mt-1 w-full" defaultValue={definition?.division_mode??"general"}><option value="general">Geral</option><option value="gendered">Masculino e feminino</option></select></label>
 <button className="btn-primary" disabled={pending}>{pending?"A guardar…":definition?"Guardar alterações":"Criar prova"}</button>
 </fieldset><p role="status" className="text-sm">{message}</p></form>;
}
