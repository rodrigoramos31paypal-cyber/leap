"use client";
import {useState} from "react";
export function GiftShare({name,email,phone,sessions}:{name:string;email:string;phone:string;sessions:number}){
 const [message,setMessage]=useState("");
 return <div><button type="button" className="btn-primary" onClick={async()=>{const text=`${name}, ofereci-te ${sessions} sessões na LEAP! Entra ou cria a tua conta em ${window.location.origin}/registar com o e-mail ${email} e telefone ${phone}. Depois de confirmares o e-mail e a conta ser aprovada, as sessões aparecem na tua conta.`;try{await navigator.clipboard.writeText(text);setMessage("Mensagem copiada. Já podes partilhar a oferta.");}catch{setMessage("Não foi possível copiar. Podes partilhar os dados apresentados acima.");}}}>Copiar mensagem para oferecer</button><p className="mt-2 text-xs" role="status">{message}</p></div>;
}
