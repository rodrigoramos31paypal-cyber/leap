"use client";
import {useEffect} from "react";
import {useRouter} from "next/navigation";
import {enrollmentAccessApproved} from "@/app/aprovacao-pendente/actions";

// Keep an already-open application in sync when staff approves from another device.
// This never grants access: the dashboard independently checks approval on the server.
export function EnrollmentAccessSync(){
 const router=useRouter();
 useEffect(()=>{
  let stopped=false;let checking=false;
  async function check(){
   if(stopped||checking||document.visibilityState==="hidden")return;
   checking=true;
   try{if(await enrollmentAccessApproved()&&!stopped){stopped=true;router.replace("/app/dashboard");router.refresh();}}
   catch{/* Keep the form and entered answers during transient network failures. */}
   finally{checking=false;}
  }
  void check();
  const timer=window.setInterval(()=>{void check();},15000);
  const resume=()=>{void check();};
  window.addEventListener("focus",resume);
  document.addEventListener("visibilitychange",resume);
  return()=>{stopped=true;window.clearInterval(timer);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);};
 },[router]);
 return null;
}
