"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {confirmRecordDivision,correctClientRecordDivision,correctRecordDivision} from "@/app/admin/recordes/actions";
import {type RecordDivision} from "@/lib/record-divisions";

export function RecordDivisionConfirm({id,client=false,correction=false,division=null}:{id:string;client?:boolean;correction?:boolean;division?:RecordDivision|null}){
 const [value,setValue]=useState(division??"");const [message,setMessage]=useState("");const [pending,start]=useTransition();const router=useRouter();
 return <div className="space-y-2">
  <label className="block text-xs text-ink-500">{client?"Categoria para novos envios":correction?"Categoria deste resultado":"Confirmar categoria deste resultado"}
   <select className="input mt-1 w-full" value={value} onChange={event=>setValue(event.target.value)} disabled={pending}><option value="">Selecionar categoria</option><option value="male">Masculino</option><option value="female">Feminino</option></select>
  </label>
  {client&&<p className="text-xs text-ink-500">Esta escolha aplica-se aos próximos envios. Corrige os resultados anteriores individualmente, se necessário.</p>}
  <button className="btn-outline text-xs" disabled={!value||pending||value===division} onClick={()=>start(async()=>{try{
   let result;
   if(client)result=await correctClientRecordDivision(id,value,division);
   else if(correction){const form=new FormData();form.set("id",id);form.set("division",value);form.set("original_division",division??"");result=await correctRecordDivision(form);}
   else result=await confirmRecordDivision(id,value);
   setMessage(result.error??"Categoria guardada.");if(!result.error)router.refresh();
  }catch{setMessage("Não foi possível guardar.");}})}>{pending?"A guardar…":"Guardar categoria"}</button>
  <p role="status" className="text-xs">{message}</p>
 </div>;
}
