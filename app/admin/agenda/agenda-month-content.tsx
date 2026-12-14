'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { DayTask } from '@/lib/my-day-model';
import { agendaTaskLayout } from '@/lib/agenda-task-layout';
import { agendaHref } from '@/lib/agenda-navigation';
import { AgendaTaskLink, useAgendaTaskUpdates } from './agenda-task-sheet';
import { useAgendaTaskVisibility } from './agenda-task-overlay';
import { PrivateBusyBlock } from './private-block';

export function AgendaMonthTasks({ tasks, day }: { tasks: DayTask[]; day: string }) {
  const current = useAgendaTaskUpdates(tasks);
  const visible = useAgendaTaskVisibility();
  const [expanded, setExpanded] = useState(false);
  if (!visible) return null;
  const plan = agendaTaskLayout(current, [day], { stopsMin: [0, 1440], stopsY: [0, 1440] })[0];
  const unique = new Map<string, { first: typeof plan.timed[number]; times: string[] }>();
  for (const occurrence of plan.timed) {
    const existing = unique.get(occurrence.id);
    if (existing) existing.times.push(occurrence.time);
    else unique.set(occurrence.id, { first: occurrence, times: [occurrence.time] });
  }
  const entries = Array.from(unique.values());
  return <div data-month-task-list={day} className="relative z-10 space-y-0.5">
    {(expanded ? entries : entries.slice(0, 2)).map(({ first, times }) => (
      <AgendaTaskLink key={first.id} taskId={first.id} href={first.href} data-month-private-task={first.id}
        aria-label={`${first.title} · ${day} · ${times.join(', ')} · tarefa privada`}
        title={`${first.title} · ${times.join(', ')}`}
        className={'pointer-events-auto flex min-h-7 min-w-0 items-center gap-0.5 overflow-hidden rounded border border-gold-500/30 bg-gold-500/15 px-0.5 text-[9px] leading-tight text-gold-800 dark:text-gold-200 ' + (first.completed ? 'opacity-50' : '')}>
        {first.emoji && <span aria-hidden="true" className="shrink-0 text-[11px]">{first.emoji}</span>}
        <time className="shrink-0 tabular-nums">{first.time}</time>
        <span className="hidden min-w-0 truncate sm:inline">{first.title}</span>
        {times.length > 1 && <span className="shrink-0 text-[8px]">+{times.length - 1}</span>}
      </AgendaTaskLink>
    ))}
    {entries.length > 2 && <button type="button" className="pointer-events-auto min-h-7 w-full rounded text-[9px] text-gold-800 dark:text-gold-200"
      aria-label={expanded ? `Recolher tarefas de ${day}` : `Ver mais ${entries.length - 2} tarefas de ${day}`}
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Recolher' : '+' + (entries.length - 2) + ' tarefas'}</button>}
  </div>;
}

/** A quiet 24-hour strip retains each original rule; it never becomes a new block. */
export function AgendaMonthUnavailable({ blocks, day, canEdit, expanded = false }: { blocks: any[]; day: string; canEdit: boolean; expanded?: boolean }) {
  if (!blocks.length) return null;
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const minutes = (value: string) => { const [hour, minute] = formatter.format(new Date(value)).split(':').map(Number); return hour * 60 + minute; };
  const source = blocks.length === 1 ? blocks[0] : {
    ...blocks[0],
    starts_at: blocks.reduce((value, block) => block.starts_at < value ? block.starts_at : value, blocks[0].starts_at),
    ends_at: blocks.reduce((value, block) => block.ends_at > value ? block.ends_at : value, blocks[0].ends_at),
    members: blocks,
  };
  return <div data-month-unavailable={day} className="relative mt-1 h-7">
    <div className="pointer-events-none absolute inset-x-0 top-2 h-1.5 overflow-hidden rounded-sm bg-ink-900/[.03] dark:bg-white/[.025]" aria-hidden="true">
      {blocks.map(block => {
        const start = minutes(block.starts_at);
        const rawEnd = minutes(block.ends_at);
        const end = rawEnd <= start ? 1440 : rawEnd;
        return <span key={block.id} className="absolute inset-y-0 bg-ink-900/15 dark:bg-white/15" style={{ left: start / 1440 * 100 + '%', width: (end - start) / 1440 * 100 + '%' }}/>;
      })}
    </div>
    {source.private_owner ? <PrivateBusyBlock b={source} canEdit={canEdit} style={{ top: 0, height: 28, backgroundColor: 'transparent' }}/> :
      <Link href={agendaHref('day', day, expanded)} scroll={false} aria-label={`Consultar indisponibilidades de ${day}`} className="absolute inset-0 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500"/>}
  </div>;
}
