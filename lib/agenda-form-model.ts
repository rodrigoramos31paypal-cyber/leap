import { validDay } from "./my-day-model";

export function agendaMinute(value: unknown): number | null {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

export function agendaTime(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function selectedAgendaInterval(time: unknown, duration: number, end?: unknown) {
  const from = agendaMinute(time);
  if (from === null) return null;
  const selectedEnd = agendaMinute(end);
  const to = selectedEnd !== null && selectedEnd > from ? selectedEnd : Math.min(1439, from + Math.max(1, duration));
  return to > from ? { from: agendaTime(from), to: agendaTime(to) } : null;
}

export function validateAgendaInterval(input: { date: unknown; from: unknown; to: unknown; dateTo?: unknown; freeFrom?: unknown; freeTo?: unknown; weekdays?: number[]; needsWeekdays?: boolean }) {
  if (!validDay(input.date)) return "Indica um dia válido.";
  const from = agendaMinute(input.from), to = agendaMinute(input.to);
  if (from === null || to === null) return "Indica horas válidas de início e fim.";
  if (to <= from) return "A hora de fim tem de ser depois do início.";
  if (input.dateTo != null && (!validDay(input.dateTo) || String(input.dateTo) < String(input.date))) return "A data de fim tem de ser igual ou depois da de início.";
  if (input.needsWeekdays && !input.weekdays?.length) return "Escolhe pelo menos um dia da semana.";
  if (input.freeFrom != null || input.freeTo != null) {
    const freeFrom = agendaMinute(input.freeFrom), freeTo = agendaMinute(input.freeTo);
    if (freeFrom === null || freeTo === null || freeTo <= freeFrom) return "A pausa livre: o fim tem de ser depois do início.";
    if (freeFrom < from || freeTo > to) return "A pausa livre tem de estar dentro do intervalo ocupado.";
    if (freeFrom === from && freeTo === to) return "A pausa livre não pode cobrir todo o intervalo.";
  }
  return null;
}

/** Read-only audit: do not consolidate sources, skips, groups or their private details. */
export function auditAgendaRules<T extends { id: string; trainer_id?: string; day_of_week: number; start_time: string; end_time: string; active?: boolean }>(rules: T[]) {
  return rules.flatMap((rule,index)=>rules.slice(index+1)
    .filter(other=>rule.active!==false&&other.active!==false&&rule.trainer_id===other.trainer_id&&Number(rule.day_of_week)===Number(other.day_of_week)&&rule.start_time<other.end_time&&rule.end_time>other.start_time)
    .map(other=>({first:rule,second:other,kind:rule.start_time===other.start_time&&rule.end_time===other.end_time?'duplicate' as const:'overlap' as const})));
}
