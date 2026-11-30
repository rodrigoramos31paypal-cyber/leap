"use client";
import Image from "next/image";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,ArrowUpRight,Copy,Instagram} from "lucide-react";
import styles from "./landing.module.css";
const ADDRESS="Av. Amália Rodrigues, 2620-520 Jardim da Amoreira, Ramada";
const PHOTOS=[
 {src:"sala-equipamento.webp",alt:"Vista geral da sala e do equipamento da LEAP"},
 {src:"treino-cordas.webp",alt:"Treino com cordas na sala da LEAP"},
 {src:"boxe-halteres.webp",alt:"Saco de boxe e halteres junto ao painel de madeira"},
 {src:"zona-forca.webp",alt:"Zona de treino de força com rack e discos"},
 {src:"cardio-entrada.webp",alt:"Zona de cardio e entrada do estúdio"},
];
export function LandingStudio(){
 const gallery=useRef<HTMLUListElement>(null),address=useRef<HTMLParagraphElement>(null);
 const reset=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [edges,setEdges]=useState({previous:false,next:true});
 const [copy,setCopy]=useState<"idle"|"copied"|"selected">("idle");
 useEffect(()=>{const el=gallery.current;if(!el)return;function sync(){if(el)setEdges({previous:el.scrollLeft>1,next:el.scrollLeft+el.clientWidth<el.scrollWidth-2});}sync();el.addEventListener("scroll",sync,{passive:true});const observer=new ResizeObserver(sync);observer.observe(el);return()=>{observer.disconnect();el.removeEventListener("scroll",sync);};},[]);
 useEffect(()=>()=>{if(reset.current)clearTimeout(reset.current);},[]);
 function move(direction:number){const el=gallery.current;if(!el)return;const first=el.children[0] as HTMLElement,second=el.children[1] as HTMLElement;el.scrollBy({left:direction*(second.offsetLeft-first.offsetLeft),behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
 async function copyAddress(){let copied=false;try{await navigator.clipboard.writeText(ADDRESS);copied=true;}catch{if(address.current){const range=document.createRange();range.selectNodeContents(address.current);const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);try{copied=document.execCommand("copy");}catch{}if(copied)selection?.removeAllRanges();}}setCopy(copied?"copied":"selected");if(reset.current)clearTimeout(reset.current);reset.current=setTimeout(()=>setCopy("idle"),3000);}
 return <section className={styles.studio} aria-labelledby="studio-title">
  <div className={styles.galleryHead}><h2 id="studio-title" className={styles.sectionTitle}>Conhece a LEAP</h2><a className={styles.instagram} href="https://www.instagram.com/leapfitnesstudio/" target="_blank" rel="noopener noreferrer" aria-label="Instagram da LEAP Fitness Studio, @leapfitnesstudio"><Instagram size={21} aria-hidden="true"/><span>Instagram<small>@leapfitnesstudio</small></span><ArrowUpRight size={16} aria-hidden="true"/></a></div>
  <p className={styles.studioIntro}>Estúdio de treino personalizado no Jardim da Amoreira, Ramada.</p>
  <ul id="studio-photos" ref={gallery} className={styles.gallery} aria-label="Fotografias do estúdio" tabIndex={0} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();move(e.key==="ArrowLeft"?-1:1);}else if(e.key==="Home"||e.key==="End"){e.preventDefault();gallery.current?.scrollTo({left:e.key==="Home"?0:gallery.current.scrollWidth,behavior:"instant"});}}}>{PHOTOS.map(photo=><li key={photo.src}><Image src={`/images/studio/${photo.src}`} width={780} height={520} sizes="(min-width: 900px) 360px, (min-width: 620px) 550px, 84vw" alt={photo.alt}/></li>)}</ul>
  <div className={styles.galleryFooter}><span>Desliza para ver mais</span><div className={styles.galleryControls}><button type="button" className={styles.galleryButton} aria-label="Fotografia anterior" aria-controls="studio-photos" disabled={!edges.previous} onClick={()=>move(-1)}><ArrowLeft size={18} aria-hidden="true"/></button><button type="button" className={styles.galleryButton} aria-label="Fotografia seguinte" aria-controls="studio-photos" disabled={!edges.next} onClick={()=>move(1)}><ArrowRight size={18} aria-hidden="true"/></button></div></div>
  <div className={styles.location}><h3>Jardim da Amoreira, Ramada</h3><p ref={address} className={styles.address}>{ADDRESS}</p><div className={styles.actions}><button type="button" className={styles.action} onClick={copyAddress}><Copy size={15} aria-hidden="true"/><span>{copy==="copied"?"Morada copiada":copy==="selected"?"Morada selecionada":"Copiar morada"}</span></button><a className={`${styles.action} ${styles.directions}`} href="https://www.google.com/maps/dir/?api=1&destination=LEAP+Fitness+Studio%2C+Jardim+da+Amoreira%2C+Ramada&destination_place_id=ChIJQfo_pDvTHg0RdzhSoIih5SE" target="_blank" rel="noopener noreferrer">Como chegar<ArrowUpRight size={15} aria-hidden="true"/></a></div><span className={styles.srOnly} role="status">{copy==="copied"?"Morada copiada.":copy==="selected"?"Morada selecionada. Usa a opção Copiar do dispositivo.":""}</span><div className={styles.review}><span>Já treinas na LEAP?</span><a href="https://search.google.com/local/writereview?placeid=ChIJQfo_pDvTHg0RdzhSoIih5SE" target="_blank" rel="noopener noreferrer">Avaliar no Google<ArrowUpRight size={15} aria-hidden="true"/></a></div></div>
 </section>;
}
