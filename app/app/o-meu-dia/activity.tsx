"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity as Pulse, CalendarDays, ChevronRight, Dumbbell, Footprints, History,
  ShoppingBag, type LucideIcon,
} from "lucide-react";
import { RecordSubmissionModal } from "@/components/record-submission-modal";
import type { ClientWeekActivity } from "@/lib/nutrition/activity";

const shortWeek = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const dateLabel = new Intl.DateTimeFormat("pt-PT", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Lisbon",
});
const gold = "text-gold-700 dark:text-gold-300";
const muted = "text-ink-500 dark:text-bone-100/70";
const iconBox = `grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-gold-400/10 ${gold}`;

function dayLabel(day: string) {
  const date = dateLabel.format(new Date(day + "T12:00:00Z"));
  return date[0].toLocaleUpperCase("pt-PT") + date.slice(1);
}

function Row({ icon: Icon, href, title, detail }: {
  icon: LucideIcon; href?: string; title: string; detail: string;
}) {
  const contents = (
    <>
      <span className={iconBox}><Icon size={18} aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-semibold">{title}</strong>
        {detail && <span className={`mt-0.5 block text-[13px] ${muted}`}>{detail}</span>}
      </span>
      {href && <ChevronRight className="shrink-0" size={17} aria-hidden />}
    </>
  );
  const style = "flex items-center gap-3 py-3";
  return href ? <Link href={href} className={style}>{contents}</Link> : <div className={style}>{contents}</div>;
}

export function Activity({ settings, activity, day, onDay, children, plus, overview=true }: {
  settings?: React.ReactNode; children?: React.ReactNode; plus?:boolean; overview?:boolean; activity: ClientWeekActivity; day: number; onDay: (index: number) => void;
}) {
  const [sheet, setSheet] = useState<"history" | "activity" | null>(null);
  const date = activity.days[day];
  const title = dayLabel(date);
  const items = activity.byDay[day];
  const first = items[0];
  const noSession = !first && !activity.unavailable;
  const tip = !noSession || date < activity.today ? null : day === 6
    ? { title: "Dia de descanso", detail: "Aproveita para descansar. Se te der jeito, deixa o saco pronto para o próximo treino." }
    : { title: "Passeio de 15 min", detail: "Depois do almoço, apetece-te dar uma volta? Caminha 15 minutos ao teu ritmo." };
  const Icon = first?.kind === "cardio" || tip ? Footprints : Dumbbell;
  const summary = first
    ? [first.title, first.detail, first.pending && "Pendente", items.length > 1 && `+${items.length - 1}`].filter(Boolean).join(" · ")
    : activity.unavailable ? "Não foi possível consultar a atividade." : "Sem atividade registada.";
  const register = `/app/historico?tab=registos&month=${date.slice(0, 7)}`;

  return (
    <header className="pt-1">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-[clamp(24px,6.65vw,30px)] font-bold leading-tight tracking-[-0.035em]">O meu dia</h1>
        <div className="flex items-center gap-1">
          {plus&&<span className="rounded-md bg-gold-400 px-2 py-1 text-[13px] font-bold text-ink-900">LEAP+</span>}
          {settings}
        <button type="button" aria-haspopup="dialog" className={`flex min-h-11 items-center gap-1.5 text-[13px] font-medium ${gold}`} onClick={() => setSheet("history")}>
          <History size={18} aria-hidden /><span className="sr-only">Histórico</span>
        </button></div>
      </div>
      <p className={`text-[13px] ${muted}`} aria-live="polite">{title}</p>
      <div className="my-2 grid grid-cols-7 gap-1" role="group" aria-label="Dias da semana">
        {activity.days.map((iso, i) => (
          <button key={iso} type="button" aria-label={dayLabel(iso)} aria-pressed={i === day}
            aria-current={iso === activity.today ? "date" : undefined} onClick={() => onDay(i)}
            className={`flex min-h-[clamp(45px,11vw,49px)] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[11px] ${i === day ? "bg-gold-400 text-ink-900" : "bg-bone-100 dark:bg-[#151515]"}`}>
            <span className={`text-[clamp(11px,3vw,13px)] ${i === day ? "font-semibold" : muted}`}>{shortWeek[i]}</span>
            <span className="text-[clamp(16px,4vw,18px)] font-medium leading-tight">{Number(iso.slice(-2))}</span>
          </button>
        ))}
      </div>
      {children}
      {overview&&<button type="button" aria-haspopup="dialog" onClick={() => setSheet("activity")}
        className="flex min-h-14 w-full items-center gap-2.5 rounded-[14px] border border-ink-900/10 bg-white px-2.5 py-2 text-left dark:border-white/10 dark:bg-[#141413]">
        <span className={iconBox}><Icon size={19} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-1">
            <strong className="text-sm font-semibold">A minha atividade</strong>
            {noSession && !children && <span className={`text-[11px] ${muted}`}>Sem sessão</span>}
          </span>
          <span className={`mt-0.5 block text-[clamp(12px,3.05vw,13px)] leading-snug ${muted}`}>
            {tip && children ? (date===activity.today?"Hoje não tens sessão com o João.":"Não tens sessão neste dia.") : tip ? <><span className={gold}>Sugestão do teu PT</span> · {tip.title}</> : summary}
          </span>
        </span>
        <ChevronRight size={17} className="shrink-0" aria-hidden />
      </button>}

      {sheet && (
        <RecordSubmissionModal compact variant="sheet" heading={sheet === "history" ? "Histórico" : "A minha atividade"}
          closeLabel="Fechar" onClose={() => setSheet(null)}>
          {sheet === "history" ? (
            <nav aria-label="Histórico" className="divide-y divide-ink-900/10 dark:divide-white/10">
              <Row href={register} icon={Pulse} title="Os meus registos" detail="Treinos, cardio e recordes" />
              <Row href="/app/historico?tab=sessoes" icon={CalendarDays} title="Sessões com o PT" detail="Próximas e anteriores" />
              <Row href="/app/historico?tab=compras" icon={ShoppingBag} title="Compras" detail="Packs, ofertas e pagamentos" />
            </nav>
          ) : (
            <>
              <p className={`text-sm font-medium ${gold}`}>{title}</p>
              {activity.unavailable && <p className="my-3 text-sm">Não foi possível consultar toda a atividade. Tenta novamente mais tarde.</p>}
              {noSession && <p className="my-3 text-sm">{tip ? "Não tens sessão marcada para este dia." : "Não há atividade registada neste dia."}</p>}
              <div className="divide-y divide-ink-900/10 dark:divide-white/10">
                {tip && <Row icon={Footprints} title="Sugestão do teu PT" detail={tip.detail} />}
                {items.map(item => (
                  <Row key={item.kind + item.id} icon={item.kind === "cardio" ? Footprints : Dumbbell} title={item.title}
                    detail={[item.detail, item.pending && "A aguardar validação"].filter(Boolean).join(" · ")}
                    href={item.kind === "pt" ? `/app/sessao/${item.id}` : register + "&kind=" + (item.kind === "cardio" ? "cardio" : "treino")} />
                ))}
              </div>
            </>
          )}
        </RecordSubmissionModal>
      )}
    </header>
  );
}
