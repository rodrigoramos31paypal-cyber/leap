'use client';

import { useEffect, useRef } from 'react';
import { agendaScrollKey, axisMinuteForY, axisYForMinute } from '@/lib/agenda-navigation';

type Axis = { stopsMin: number[]; stopsY: number[] };

/** Preserve each view/date's position; mutations never reset it to the morning. */
export function AgendaScrollTo7am({ top = 0, anchor = '', view = anchor.includes(',') ? 'week' : 'day', axis }: { top?: number; anchor?: string; view?: string; axis?: Axis }) {
  const axisRef = useRef(axis);
  axisRef.current = axis;
  const initialTop = useRef(top);
  initialTop.current = top;
  useEffect(() => {
    const element = document.getElementById('agenda-week-scroll');
    if (!element) return;
    const key = agendaScrollKey(view, anchor);
    let restored = false;
    try {
      const saved = sessionStorage.getItem(key);
      if (saved !== null && Number.isFinite(Number(saved))) {
        element.scrollTop = Math.max(0, Number(saved));
        restored = true;
      } else {
        const last = JSON.parse(sessionStorage.getItem('leap:agenda:visible-time:v2') || 'null');
        if (axisRef.current && typeof last?.minute === 'number' && last?.view !== view) {
          element.scrollTop = axisYForMinute(axisRef.current, last.minute);
          restored = true;
        }
      }
    } catch { /* Private browsing can disable session storage. */ }
    if (!restored) element.scrollTop = initialTop.current;
    const remember = () => {
      try {
        sessionStorage.setItem(key, String(element.scrollTop));
        if (axisRef.current) sessionStorage.setItem('leap:agenda:visible-time:v2', JSON.stringify({ view, minute: axisMinuteForY(axisRef.current, element.scrollTop) }));
      } catch { /* Scroll itself remains functional without persistence. */ }
    };
    element.addEventListener('scroll', remember, { passive: true });
    // React removes an unmounted DOM node before passive cleanup; its scrollTop
    // can already be zero. Keep the last real scroll event instead of losing it.
    return () => { if (element.isConnected) remember(); element.removeEventListener('scroll', remember); };
  }, [anchor, view]);
  return null;
}
