import Link from "next/link";
import { ArrowLeft, Trophy, Percent, Activity, ListOrdered, Flame, Check, X, Minus } from "lucide-react";

export const metadata = { title: "Como funciona · Ranking LEAP", robots: { index: false, follow: false } };

const LEVELS: { label: string; range: string; bg: string; text: string }[] = [
  { label: "Bronze", range: "0–3 semanas", bg: "bg-[#FAECE7] dark:bg-[#F0997B]/10", text: "text-[#993C1D] dark:text-[#F0997B]" },
  { label: "Silver", range: "4–11 semanas", bg: "bg-ink-900/[0.06] dark:bg-white/10", text: "text-ink-600 dark:text-bone-100" },
  { label: "Gold", range: "12–23 semanas", bg: "bg-gold-100 dark:bg-gold-400/15", text: "text-gold-700 dark:text-gold-300" },
  { label: "Elite", range: "24+ semanas", bg: "bg-[#EEEDFE] dark:bg-[#7F77DD]/15", text: "text-[#3C3489] dark:text-[#AFA9EC]" },
];

export default function ComoFuncionaPage() {
  return (
    <div className="space-y-5">
      <div>
        <Link href="/app/leaderboard" className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-gold-600 hover:text-gold-700 dark:text-gold-400">
          <ArrowLeft size={14} /> Voltar ao ranking
        </Link>
        <h1 className="mt-2 flex items-center gap-2 font-display text-2xl font-bold tracking-tight">
          <Trophy size={22} className="shrink-0 text-gold-500" /> Ranking LEAP
        </h1>
        <p className="text-sm text-ink-500">Baseado em cumprires o teu pack e continuares ativo — não em quem compra o maior pack.</p>
      </div>

      <div className="card space-y-3 p-4 text-sm">
        <h2 className="font-semibold">Regras a partir de 1 de dezembro de 2026</h2>
        <p>Aplicam-se a dezembro e aos meses seguintes. Novembro mantém a pontuação anterior. Todos os dias e meses seguem a hora de Portugal continental.</p>
        <p><strong>Sessões presenciais PT: 2 pontos.</strong> Contam automaticamente depois da sessão; marcações futuras, cancelamentos e faltas não pontuam.</p>
        <p><strong>Atividades extra validadas: 1 ponto cada.</strong> Máximo de duas por dia, além do PT: dois cardios ou um treino autónomo e um cardio. Não são permitidos dois treinos autónomos no mesmo dia.</p>
        <p><strong>Regista no próprio dia.</strong> Não podes acumular atividades para enviar mais tarde nem registar dias passados. Envia o comprovativo na app. A validação pelo PT pode acontecer mais tarde.</p>
        <p><strong>Cardio: minutos obrigatórios.</strong> Indica a duração real; a distância continua opcional. Em igualdade de percentagem do pack, pontos e Sequência, vence quem tiver mais minutos de cardio validados nesse mês.</p>
        <p>O contador mensal reinicia no primeiro dia de cada mês; os registos anteriores mantêm-se. As regras da Sequência continuam iguais.</p>
      </div>
      <div className="card space-y-3 p-4 text-sm">
        <div className="flex items-start gap-2.5">
          <Percent size={16} className="mt-0.5 shrink-0 text-gold-600 dark:text-gold-400" />
          <p><span className="font-medium">Percentagem do pack.</span> Quanto do teu pack atual já usaste (ex.: 6 de 8 = 75%). Coloca packs diferentes no mesmo pé — 8/8 e 12/12 são ambos 100%.</p>
        </div>
        <div className="flex items-start gap-2.5">
          <Activity size={16} className="mt-0.5 shrink-0 text-gold-600 dark:text-gold-400" />
          <p><span className="font-medium">Atividades do mês.</span> Pontos de sessões PT realizadas + treinos autónomos + cardio, todos <span className="font-medium">validados</span>. Os treinos/cardio fora do PT precisam de validação (envia o comprovativo na app).</p>
        </div>
        <div className="flex items-start gap-2.5">
          <ListOrdered size={16} className="mt-0.5 shrink-0 text-gold-600 dark:text-gold-400" />
          <p><span className="font-medium">Ordem:</span> 1.º maior % do pack · 2.º mais atividades no mês · 3.º maior Sequência LEAP · 4.º mais minutos de cardio validados (desde dezembro de 2026). Quem num mês só treina fora do PT é ordenado pelas atividades.</p>
        </div>
        <p className="border-t border-ink-900/[0.06] pt-3 text-[12px] text-ink-500 dark:border-white/[0.07]">
          As atividades extra contam para o ranking, mas <span className="font-medium">não gastam sessões</span> do teu pack.
        </p>
      </div>

      <div>
        <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-ink-500">
          <Trophy size={14} className="text-gold-500" /> Troféus mensais
        </h2>
        <div className="card space-y-3 p-4 text-sm">
          <p><strong>Pack %</strong> é a maior percentagem concluída num pack, incluindo packs antigos. Um pack concluído pode manter este valor a 100% mesmo após uma pausa.</p>
          <p><strong>Ativ.</strong> soma as sessões PT e as atividades validadas do mês. Serve de desempate entre atletas com a mesma percentagem de pack.</p>
          <p className="text-[12px] text-ink-500">O ranking reinicia todos os meses. No fim de cada mês, os 3 primeiros ganham uma medalha.</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
            <span className="inline-flex items-center gap-1"><Trophy size={14} style={{ color: "#B8860B" }} /> 1.º · Ouro</span>
            <span className="inline-flex items-center gap-1"><Trophy size={14} style={{ color: "#6B7280" }} /> 2.º · Prata</span>
            <span className="inline-flex items-center gap-1"><Trophy size={14} style={{ color: "#A96A33" }} /> 3.º · Bronze</span>
          </div>
          <p><span className="font-medium">As medalhas acumulam</span> e aparecem ao lado do teu nome com a contagem. Ganhar a mesma medalha outra vez aumenta o número (ex.: duas pratas); uma medalha diferente junta-se às que já tens (ex.: um ouro e uma prata).</p>
          <p className="border-t border-ink-900/[0.06] pt-3 text-[12px] text-ink-500 dark:border-white/[0.07]">
            Usa o seletor de mês no topo do ranking para veres os meses anteriores.
          </p>
        </div>
      </div>

      <div>
        <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-ink-500">
          <Flame size={14} className="text-gold-500" /> Sequência LEAP
        </h2>
        <div className="card space-y-3 p-4 text-sm">
          <p className="text-[12px] text-ink-500">O número de semanas seguidas em que treinas sem faltas (critério de desempate no ranking).</p>
          <div className="flex items-start gap-2.5">
            <Check size={16} className="mt-0.5 shrink-0 text-emerald-600" />
            <p><span className="font-medium">Sobe +1</span> em cada semana em que treinas pelo menos uma sessão PT.</p>
          </div>
          <div className="flex items-start gap-2.5">
            <Minus size={16} className="mt-0.5 shrink-0 text-ink-400" />
            <p><span className="font-medium">Mantém-se</span> se numa semana não treinares PT mas fizeres uma atividade proativa validada (treino autónomo ou cardio).</p>
          </div>
          <div className="flex items-start gap-2.5">
            <X size={16} className="mt-0.5 shrink-0 text-red-500" />
            <p><span className="font-medium">Reinicia a 0</span> com uma falta (não comparecer ou cancelar em cima da hora) — ou se passares uma semana inteira sem treinar nem fazer uma atividade validada.</p>
          </div>
          <p className="border-t border-ink-900/[0.06] pt-3 text-[12px] text-ink-500 dark:border-white/[0.07]">
            As semanas contam de segunda a domingo.
          </p>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-500">Níveis</h2>
        <div className="grid grid-cols-2 gap-2">
          {LEVELS.map((l) => (
            <div key={l.label} className="card flex items-center justify-between gap-2 p-3">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${l.bg} ${l.text}`}>{l.label}</span>
              <span className="text-[11px] text-ink-500">{l.range}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[12px] text-ink-500">
        Apareces no ranking com o nome próprio e a inicial do apelido. Podes sair do ranking em Perfil → Definições.
      </p>
    </div>
  );
}
