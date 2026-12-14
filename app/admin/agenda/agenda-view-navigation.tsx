'use client';

import Link from 'next/link';
import { agendaHref } from '@/lib/agenda-navigation';
import { lisbonToday } from '@/lib/my-day-model';

/** A selected date and the expanded-hours preference travel with every view. */
export function AgendaViewNavigation({ day, view, expanded }: { day: string; view: string; expanded: boolean }) {
  return (
    <nav className="flex min-w-0 items-center gap-0.5" aria-label="Vista da agenda">
      {([['week', 'Semana'], ['day', 'Dia'], ['month', 'Mês']] as const).map(([key, label]) => (
        <Link key={key} href={agendaHref(key, day, expanded)} scroll={false}
          aria-current={view === key ? 'page' : undefined}
          className={'flex min-h-11 items-center rounded-lg px-2 text-xs ' + (view === key ? 'bg-gold-500/15 font-semibold text-gold-700 dark:text-gold-300' : 'text-ink-500')}>
          {label}
        </Link>
      ))}
      <Link href={agendaHref(view, lisbonToday(), expanded)} scroll={false} aria-label="Voltar a hoje"
        className="flex min-h-11 items-center rounded-lg px-2 text-xs font-medium text-ink-500 hover:bg-ink-900/5 dark:hover:bg-white/5">
        Hoje
      </Link>
    </nav>
  );
}
