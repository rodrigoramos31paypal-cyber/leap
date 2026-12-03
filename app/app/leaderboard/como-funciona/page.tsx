import Link from "next/link";
import { ArrowLeft, Trophy, CalendarCheck, Layers, Timer, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

export const metadata = { title: "Como funciona · Ranking LEAP", robots: { index: false, follow: false } };

function RuleDetails({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group border-t border-ink-900/10 dark:border-white/10">
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
      {title}<ChevronDown size={16} aria-hidden="true" className="shrink-0 text-gold-600 transition-transform group-open:rotate-180 dark:text-gold-400" />
    </summary>
    <div className="space-y-2 pb-4 text-sm leading-relaxed text-ink-600 dark:text-bone-100">{children}</div>
  </details>;
}

export default function ComoFuncionaPage() {
  return <div className="mx-auto max-w-xl space-y-5">
    <header>
      <Link href="/app/leaderboard" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-gold-600 dark:text-gold-400"><ArrowLeft size={14} />Voltar ao ranking</Link>
      <h1 className="flex items-center gap-2 font-display text-2xl font-bold tracking-tight"><Trophy size={22} className="shrink-0 text-gold-500" />Como ganhar pontos</h1>
      <p className="mt-1 text-sm text-ink-500">O essencial do Ranking LEAP.</p>
      <p className="mt-3 inline-block rounded-full bg-gold-100 px-2.5 py-1 text-xs font-medium text-gold-700 dark:bg-gold-400/10 dark:text-gold-300">Novas regras · desde 1 dez. 2026</p>
    </header>
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded-2xl border border-gold-500/30 bg-gold-100/60 p-3 dark:bg-gold-400/10"><p className="text-3xl font-bold text-gold-700 dark:text-gold-300">2 <span className="text-xs font-normal">pontos</span></p><h2 className="mt-1 text-sm font-semibold">Treino com o PT</h2><p className="mt-1 text-xs text-ink-500">Conta automaticamente</p></div>
      <div className="card p-3"><p className="text-3xl font-bold text-gold-700 dark:text-gold-300">1 <span className="text-xs font-normal">ponto</span></p><h2 className="mt-1 text-sm font-semibold">Atividade extra</h2><p className="mt-1 text-xs text-ink-500">Após validação</p></div>
    </div>
    <div className="space-y-4">
      {[
        { icon: CalendarCheck, title: "Regista no próprio dia", text: "Envia a foto na app. O PT pode validar depois." },
        { icon: Layers, title: "Até 2 atividades extra por dia", text: "Além do teu treino presencial com o PT." },
        { icon: Timer, title: "Cardio? Indica os minutos", text: "A duração é obrigatória. A distância é opcional." },
      ].map(({ icon: Icon, title, text }) => <div key={title} className="flex items-start gap-3"><Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-gold-600 dark:text-gold-400" /><div><h2 className="text-sm font-semibold">{title}</h2><p className="mt-0.5 text-xs text-ink-500">{text}</p></div></div>)}
    </div>
    <div>
      <RuleDetails title="O que posso registar no mesmo dia?" open>
        <p>Podes registar uma atividade extra ou combinar:</p>
        <ul className="space-y-2"><li>✓ Dois treinos autónomos</li><li>✓ Dois cardios</li><li>✓ Um treino autónomo + um cardio</li></ul>
        <p>As atividades extra não gastam sessões do pack. Cada atividade validada vale um ponto.</p>
      </RuleDetails>
      <RuleDetails title="O que não é permitido registar?">
        <ul className="space-y-2"><li>Mais de duas atividades extra no mesmo dia.</li><li>Atividades de dias anteriores.</li></ul>
      </RuleDetails>
      <RuleDetails title="Como se decide a classificação?">
        <ol className="list-decimal space-y-2 pl-5"><li>Maior percentagem de pack concluída</li><li>Mais pontos no mês</li><li>Maior Sequência LEAP</li><li>Mais minutos de cardio validados no mês, desde dezembro de 2026</li></ol>
        <p>Quem não tem PT no mês é ordenado pelas atividades. Pack % considera o melhor pack, incluindo antigos; 8/8 e 12/12 valem 100%. Um pack concluído pode manter este valor mesmo após uma pausa.</p>
        <p>Só sessões PT realizadas pontuam: marcações futuras, cancelamentos e faltas não contam.</p>
      </RuleDetails>
      <RuleDetails title="Como funciona a Sequência?">
        <p>↑ <strong>Sobe uma semana</strong> quando fazes pelo menos uma sessão PT nessa semana.</p>
        <p>→ <strong>Mantém-se</strong> com uma atividade extra validada numa semana sem PT.</p>
        <p>↺ <strong>Reinicia a zero</strong> com uma falta (não comparecer ou cancelar em cima da hora), ou uma semana inteira sem PT nem atividade extra validada.</p>
        <p>Semanas de segunda a domingo. A Sequência mantém as regras atuais.</p>
        <div className="grid grid-cols-2 gap-2 text-xs"><span>Bronze · 0–3 semanas</span><span>Silver · 4–11 semanas</span><span>Gold · 12–23 semanas</span><span>Elite · 24+ semanas</span></div>
      </RuleDetails>
      <RuleDetails title="Troféus e mudança de mês">
        <div className="flex flex-wrap gap-4 text-xs">{[["Ouro", "#B8860B"], ["Prata", "#6B7280"], ["Bronze", "#A96A33"]].map(([label, color], i) => <span key={label} className="inline-flex items-center gap-1"><Trophy size={14} style={{ color }} />{i + 1}.º · {label}</span>)}</div>
        <p>Os três primeiros de cada mês ganham uma medalha. Os troféus acumulam junto ao nome: repetir uma medalha aumenta a contagem; uma medalha diferente junta-se às anteriores.</p>
        <p>A competição encerra às 21h do último dia do mês. As atividades desse mês têm de estar aprovadas até essa hora. Depois do fecho, o pódio oficial fica fixo.</p>
        <p>Os pontos reiniciam no primeiro dia de cada mês, à hora de Portugal continental. O histórico mantém-se no seletor de mês do ranking. Novembro de 2026 mantém a pontuação anterior.</p>
      </RuleDetails>
      <RuleDetails title="Mais informações">
        <p>As regras de dezembro aplicam-se também aos meses seguintes. A duração real do cardio é obrigatória e a distância é opcional. A validação pelo PT pode acontecer depois do dia do registo.</p>
        <p>Apareces com o nome próprio e a inicial do apelido. Podes sair do ranking em Perfil → Definições.</p>
      </RuleDetails>
    </div>
    <p className="text-xs text-ink-500">Hora de Portugal continental · reinício mensal</p>
  </div>;
}
