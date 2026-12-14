export type AgendaView = 'week' | 'day' | 'month';

/** Date-only navigation is independent from the browser/server timezone. */
export function validAgendaDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function agendaHref(view: string, day: string, expanded = false) {
  const safeView: AgendaView = view === 'day' || view === 'month' ? view : 'week';
  const params = new URLSearchParams({ view: safeView, d: day });
  if (expanded) params.set('hours', 'all');
  return '/admin/agenda?' + params.toString();
}

export function agendaHrefWithHours(href: string, expanded: boolean) {
  const url = new URL(href, 'https://leap.invalid');
  if (expanded) url.searchParams.set('hours', 'all');
  else url.searchParams.delete('hours');
  return url.pathname + url.search;
}

/** Keep the selected day when moving months; clamp only impossible dates. */
export function shiftAgendaPeriod(day: string, view: AgendaView, amount: number) {
  if (!validAgendaDay(day)) return day;
  const date = new Date(day + 'T12:00:00Z');
  if (view === 'month') {
    const wantedDay = date.getUTCDate();
    const monthStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1, 12));
    const last = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0, 12)).getUTCDate();
    monthStart.setUTCDate(Math.min(wantedDay, last));
    return monthStart.toISOString().slice(0, 10);
  }
  date.setUTCDate(date.getUTCDate() + amount * (view === 'week' ? 7 : 1));
  return date.toISOString().slice(0, 10);
}

export function agendaScrollKey(view: string, anchor: string) {
  return `leap:agenda:scroll:v2:${view}:${anchor}`;
}

export function axisMinuteForY(axis: { stopsMin: number[]; stopsY: number[] }, y: number) {
  const { stopsMin: minutes, stopsY: pixels } = axis;
  if (!minutes.length || minutes.length !== pixels.length) return 420;
  let index = 0;
  while (index < pixels.length - 2 && pixels[index + 1] < y) index++;
  const span = pixels[index + 1] - pixels[index];
  return Math.max(0, Math.min(1440, minutes[index] + (span ? (y - pixels[index]) / span * (minutes[index + 1] - minutes[index]) : 0)));
}

export function axisYForMinute(axis: { stopsMin: number[]; stopsY: number[] }, minute: number) {
  const { stopsMin: minutes, stopsY: pixels } = axis;
  if (!minutes.length || minutes.length !== pixels.length) return 0;
  let index = 0;
  while (index < minutes.length - 2 && minutes[index + 1] < minute) index++;
  const span = minutes[index + 1] - minutes[index];
  return pixels[index] + (span ? (minute - minutes[index]) / span * (pixels[index + 1] - pixels[index]) : 0);
}
