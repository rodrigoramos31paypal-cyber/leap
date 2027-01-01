"use client";

import { ChevronDown, Eye, RefreshCw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Reader = { id: string; name: string; at: string };
const when = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit",
});

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function AnnouncementReaders({ readers }: { readers: Reader[] | null }) {
  const [query, setQuery] = useState("");
  const [busy, start] = useTransition();
  const router = useRouter();
  const search = normalize(query);
  const matches = readers?.filter(r => normalize(r.name).includes(search)) ?? [];
  const count = readers?.length;
  return (
    <details className="card group overflow-hidden" open={readers === null || undefined}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <Eye size={18} aria-hidden="true" className="shrink-0 text-gold-700 dark:text-gold-300" />
        <span className="flex-1 text-sm font-semibold">Quem abriu</span>
        <span className="rounded-full bg-gold-400/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-gold-700 dark:text-gold-300">
          {count == null ? "—" : count === 1 ? "1 cliente" : count + " clientes"}
        </span>
        <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
      </summary>
      <div className="border-t border-ink-900/10 px-4 pb-3 dark:border-white/10">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-ink-500">Primeiro registo · Hora de Lisboa</span>
          <button type="button" className="inline-flex min-h-11 items-center gap-1 font-semibold text-gold-700 dark:text-gold-300"
            onClick={()=>start(()=>router.refresh())} disabled={busy}>
            <RefreshCw size={13} aria-hidden="true" className={busy ? "animate-spin" : ""} />
            {busy ? "A atualizar" : "Atualizar"}
          </button>
        </div>
        {readers === null ? <p role="alert" className="text-sm">Não foi possível carregar as aberturas. Tenta atualizar.</p> :
          !count ? <p className="text-sm">Ainda não há aberturas registadas.</p> :
          <>
            <label className="relative block">
              <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input type="search" aria-label="Procurar por nome" placeholder="Procurar por nome" value={query}
                onChange={event=>setQuery(event.target.value)} className="input min-h-11 w-full pl-9 text-base" />
            </label>
            <ul aria-label="Clientes que abriram" className="mt-1 max-h-[42dvh] divide-y divide-ink-900/10 overflow-y-auto overscroll-contain dark:divide-white/10">
              {matches.map(r=><li key={r.id} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words text-sm font-medium">{r.name}</span>
                <time dateTime={r.at} className="shrink-0 text-right text-xs tabular-nums text-ink-500 dark:text-bone-100/70">{when.format(new Date(r.at))}</time>
              </li>)}
            </ul>
            {!matches.length && <p role="status" className="py-2 text-sm">Nenhum nome encontrado.</p>}
            <p className="mt-2 text-xs leading-relaxed text-ink-500 dark:text-bone-100/70">A abertura pode ser automática. Não confirma a leitura do texto completo.</p>
          </>}
      </div>
    </details>
  );
}
