import Link from "next/link";

export function PackRenewalNotice({remaining,hasUpcoming=false}:{remaining:number;hasUpcoming?:boolean}){
 if(remaining<0||remaining>2)return null;
 const title=remaining===0?"Renova o teu pack":remaining===1?"Resta 1 sessão":"Restam 2 sessões";
 const text=remaining===0
  ?hasUpcoming?"As tuas sessões já marcadas mantêm-se. Renova para marcares novas sessões.":"Mantém o ritmo. Renova o pack para marcares as próximas sessões."
  :"Mantém o ritmo. Prepara as próximas sessões.";
 return <section aria-label="Renovação do pack" className="rounded-xl border border-gold-500/30 bg-gold-500/5 p-4">
  <h2 className="text-sm font-semibold text-gold-700 dark:text-gold-300">{title}</h2>
  <p className="mt-1 text-sm text-ink-500">{text}</p>
  <Link href="/app/comprar" className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gold-400 px-4 py-3 text-sm font-semibold text-ink-900 hover:bg-gold-300">Renovar pack →</Link>
 </section>;
}
