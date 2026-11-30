import type {Metadata} from "next";
import Image from "next/image";
import Link from "next/link";
import {ArrowRight} from "lucide-react";
import {LandingStudio} from "@/components/landing-studio";
import styles from "@/components/landing.module.css";

export const metadata:Metadata={title:{absolute:"LEAP Fitness Studio · Treino personalizado no Jardim da Amoreira, Ramada"},description:"Estúdio de treino personalizado no Jardim da Amoreira, Ramada. Treina com um personal trainer em sessões individuais, em dupla ou em trio. Envia a tua pré-inscrição.",openGraph:{title:"LEAP Fitness Studio",description:"Ganha força. Treina com direção. Estúdio de treino personalizado no Jardim da Amoreira, Ramada.",images:[{url:"/images/studio/treino-barra.webp",width:780,height:690,alt:"Treino na barra com o logótipo LEAP na sala"}]}};
export default function HomePage(){return <div className={styles.landing}>
 <div className={styles.page}>
  <header className={styles.header}>
   <Link href="/" aria-label="LEAP Fitness Studio — início" className={styles.brand}><Image className={styles.crest} src="/images/studio/escudo.png" alt="LEAP" width={126} height={130} priority/><Image className={styles.wordmark} src="/images/studio/lettering.png" alt="Fitness Studio" width={654} height={53} priority/></Link>
   <Link className={styles.login} href="/login">Entrar na app</Link>
  </header>
  <main>
   <section className={styles.hero} aria-labelledby="landing-title">
    <div className={styles.heroMedia}><Image className={styles.heroImage} src="/images/studio/treino-barra.webp" width={780} height={690} alt="Treino na barra com o logótipo LEAP na sala" sizes="(min-width: 900px) 600px, (min-width: 620px) 900px, 100vw" priority/></div>
    <div className={styles.heroCopy}><p className={styles.eyebrow}>Treino personalizado <span aria-hidden="true">/</span> Jardim da Amoreira, Ramada</p><h1 id="landing-title" className={styles.title}><span>Ganha força.</span><span>Treina com direção.</span></h1><p className={styles.lede}>Acompanhamento de um personal trainer, em sessões individuais, em dupla ou em trio.</p><Link className={styles.cta} href="/registar">Quero começar a treinar<ArrowRight size={21} aria-hidden="true"/></Link><p className={styles.caption}>Começa por enviar a tua pré-inscrição.</p></div>
   </section>
   <section className={styles.formatsSection} aria-labelledby="formats-title"><h2 id="formats-title" className={styles.sectionTitle}>Escolhe como treinar</h2><ul className={styles.formats}>{[{title:"Individual",text:"Uma sessão só para ti e para os teus objetivos."},{title:"Em dupla",text:"Treina com alguém da tua escolha."},{title:"Em trio",text:"Junta duas pessoas e treinem em grupo."}].map((format,i)=><li key={format.title}><span className={styles.count} aria-hidden="true">{i+1}</span><div><h3>{format.title}</h3><p>{format.text}</p></div></li>)}</ul></section>
   <LandingStudio/>
  </main>
  <footer className={styles.footer}><Image className={styles.wordmark} src="/images/studio/lettering.png" alt="LEAP Fitness Studio" width={654} height={53}/><Link href="/login">Entrar na app</Link></footer>
 </div>
 </div>;}
