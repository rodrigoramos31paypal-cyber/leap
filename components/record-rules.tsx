import { ChevronDown, Timer, Footprints, Route, CalendarDays } from "lucide-react";
import type {ReactNode} from "react";
function Detail({title,children}:{title:string;children:ReactNode}){return <details className="group border-t border-ink-900/10 dark:border-white/10"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">{title}<ChevronDown size={16} aria-hidden="true" className="shrink-0 text-gold-600 transition-transform group-open:rotate-180 dark:text-gold-400"/></summary><div className="space-y-3 pb-4 text-sm leading-relaxed text-ink-600 dark:text-bone-100">{children}</div></details>}
export function RecordRules(){return <section><h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-500">Regras e comprovativos</h2>
<Detail title="Como funciona cada prova?"><div className="space-y-3">{[
 {Icon:Timer,title:"Prancha",text:"Duração contínua, com técnica e tempo confirmados pelo PT."},
 {Icon:Footprints,title:"1 km",text:"Passadeira com inclinação de 1%. Conta o menor tempo."},
 {Icon:Route,title:"5 km",text:"Corrida no exterior. Conta o menor tempo."},
 {Icon:CalendarDays,title:"Passos no mês",text:"Maior total aprovado no mês atual."},
].map(({Icon,title,text})=><div key={title} className="flex items-start gap-3"><Icon size={16} aria-hidden="true" className="mt-1 shrink-0 text-gold-600 dark:text-gold-400"/><div><h3 className="font-medium text-ink-900 dark:text-bone-50">{title}</h3><p className="mt-0.5 text-xs">{text}</p></div></div>)}</div></Detail>
<Detail title="Que comprovativo devo enviar?"><ul className="space-y-2"><li>✓ Foto ou captura legível da tua marca.</li><li>✓ Corrida: distância completa e tempo decorrido visíveis.</li><li>✓ Passos: resumo com o mês e o total visíveis.</li></ul><p className="text-xs text-ink-500">O PT pode rejeitar comprovativos insuficientes.</p></Detail>
<Detail title="Como contam os passos do mês?"><p><strong className="font-medium">Conta o maior total aprovado.</strong> Cada atualização substitui o anterior se for superior.</p><p>Não somamos capturas repetidas.</p><p>Envia até ao último dia do mês, à hora de Portugal continental. O PT pode validar depois.</p></Detail>
<Detail title="Aprovação, privacidade e pontuação"><p>Só marcas aprovadas aparecem na lista. As provas sem recordes aprovados continuam disponíveis no envio e nas regras.</p><p>A foto é apagada após a decisão; o resultado fica guardado.</p><p>Recordes não dão pontos extra nem alteram a Sequência. Empates partilham a marca.</p><p>A visibilidade segue a tua opção de participação no ranking. Prancha e corridas mantêm as melhores marcas de sempre; passos contam por mês.</p></Detail>
</section>}
