"use client";

import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {Pencil,Trash2} from "lucide-react";
import {editRecord,deleteRecord} from "@/app/admin/recordes/actions";
import {type RecordDefinition,parseRecordInput,recordInputValue} from "@/lib/record-categories";

export function RecordEdit({id,value,performedOn,definition}:{id:string;value:number;performedOn:string|null;definition:RecordDefinition}) {
 const [open,setOpen]=useState(false);const [feedback,setFeedback]=useState("");const [pending,start]=useTransition();const router=useRouter();
 const [confirmDelete,setConfirmDelete]=useState(false);const [deleted,setDeleted]=useState(false);
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date());
 if(deleted)return <p role="status" className="mt-3 text-xs">Recorde apagado.</p>;
 return <div className="mt-3 border-t border-ink-900/10 pt-2 dark:border-white/10">
  <div className="flex flex-wrap justify-between gap-2"><button type="button" disabled={pending} className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-gold-700 dark:text-gold-300" aria-expanded={open} onClick={()=>{setOpen(!open);setConfirmDelete(false);setFeedback("");}}><Pencil size={14} aria-hidden="true"/>Editar resultado</button><button type="button" disabled={pending} className="inline-flex min-h-11 items-center gap-1.5 text-xs text-red-700 dark:text-red-300" aria-expanded={confirmDelete} onClick={()=>{setConfirmDelete(true);setOpen(false);setFeedback("");}}><Trash2 size={14} aria-hidden="true"/>Apagar recorde</button></div>
  {confirmDelete&&<div className="space-y-3 pb-3"><p className="text-sm">Apagar este resultado de {definition.title}? Vai desaparecer dos recordes e do perfil do cliente. Esta ação não pode ser desfeita.</p><div className="flex flex-wrap gap-2"><button type="button" className="btn-outline text-sm text-red-700 dark:text-red-300" disabled={pending} onClick={()=>{const form=new FormData();form.set("id",id);form.set("original_value",String(value));form.set("original_date",performedOn??"");form.set("confirm","delete");start(async()=>{try{const result=await deleteRecord(form);if(result.error){setFeedback(result.error);return;}setDeleted(true);router.refresh();}catch{setFeedback("Não foi possível apagar. Tenta novamente.");}});}}>{pending?"A apagar…":"Sim, apagar"}</button><button type="button" className="btn-outline text-sm" disabled={pending} onClick={()=>setConfirmDelete(false)}>Cancelar</button></div></div>}
  {open&&<form className="space-y-3 pb-2" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);form.set("id",id);form.set("original_value",String(value));form.set("original_date",performedOn??"");const measurement=definition.unit==="seconds"?Number(form.get("minutes"))*60+Number(form.get("seconds")):parseRecordInput(form.get("measurement"),definition.unit);form.set("value",String(measurement));start(async()=>{try{const result=await editRecord(form);if(result.error){setFeedback(result.error);return;}setFeedback("Alterações guardadas.");setOpen(false);router.refresh();}catch{setFeedback("Não foi possível guardar. Tenta novamente.");}});}}>
   <label className="block text-sm">Data de realização<input name="performed_on" type="date" className="input mt-1 w-full min-w-0" style={{fontSize:16}} required defaultValue={performedOn??""} max={today} disabled={pending}/></label>
   {definition.unit==="seconds"?<div className="grid grid-cols-2 gap-3"><label className="text-sm">Minutos<input name="minutes" type="number" className="input mt-1 w-full" style={{fontSize:16}} min="0" max="1440" defaultValue={Math.floor(value/60)} required disabled={pending}/></label><label className="text-sm">Segundos<input name="seconds" type="number" className="input mt-1 w-full" style={{fontSize:16}} min="0" max="59" defaultValue={value%60} required disabled={pending}/></label></div>:<label className="block text-sm">{definition.unit==="kilograms"?"Resultado (kg)":"Resultado"}<input name="measurement" type="number" className="input mt-1 w-full" style={{fontSize:16}} min={definition.unit==="kilograms"?0.001:1} step={definition.unit==="kilograms"?0.001:1} inputMode={definition.unit==="kilograms"?"decimal":"numeric"} max={recordInputValue(definition.max_value,definition.unit)} defaultValue={recordInputValue(value,definition.unit)} required disabled={pending}/></label>}
   <div className="flex gap-2"><button className="btn-primary text-sm" disabled={pending}>{pending?"A guardar…":"Guardar alterações"}</button><button type="button" className="btn-outline text-sm" onClick={()=>setOpen(false)}>Cancelar</button></div>
  </form>}
  {feedback&&<p role="status" className="pb-2 text-xs">{feedback}</p>}
 </div>;
}
