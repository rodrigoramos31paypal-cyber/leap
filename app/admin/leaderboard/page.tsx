import {visibleRecordHolderIds} from "@/lib/record-holders-data";
import {RecordHolderBadge} from "@/components/record-holder-badge";
import { pendingRecordCount } from "@/lib/record-admin";
import { RecordQueue } from "@/components/record-queue";
import Link from "next/link";
import { Trophy, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getAccessibleTrainerIds, getActiveTrainersPublic } from "@/lib/trainer";
import { ActivitiesAdmin } from "./activities-admin";
import { MedalBadges } from "@/components/medal-badges";
import { MonthSelect } from "@/app/app/leaderboard/month-select";
import { periodLabel, periodsDownTo, currentPeriodLisbon } from "@/lib/ranking-periods";

export const metadata = { title: "Ranking LEAP", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

type Tab = "ranking" | "atividades";

type Row = {
  client_id: string;
  full_name: string | null;
  pack_pct: number | null;
  pt_done_month: number;
  extra_month: number;
  activities_total: number;
  current_streak: number;
  rank: number;
};

const PODIUM = ["#F4ECC4", "#E7E7E2", "#FAECE7"];
const PODIUM_TEXT = ["#65540B", "#5F5E5A", "#993C1D"];

export default async function AdminLeaderboardPage(props: {
  searchParams: Promise<{ page?: string; tab?: string; atab?: string; month?: string; kind?: string }>;
}) {
  const sp = await props.searchParams;
  const tab: Tab = sp.tab === "atividades" ? "atividades" : "ranking";
  const recordView = sp.kind === "recordes";
  const recordPending = await pendingRecordCount() ?? 0;
  const sub = sp.atab === "historico" ? "historico" : "pendentes";
  const supabase = await createClient();

  // Meses disponíveis para o seletor (corrente → outubro/2026).
  const currentPeriod = currentPeriodLisbon();
  const periods = periodsDownTo(currentPeriod);
  const selectedPeriod = sp.month && periods.includes(sp.month) ? sp.month : currentPeriod;
  const isCurrent = selectedPeriod === currentPeriod;
  // Mesma resolução do leaderboard do cliente: o trainer ATIVO do estúdio
  // (o que tem as marcações), com fallback ao scope acessível do admin.
  const [actives, accessible] = await Promise.all([
    getActiveTrainersPublic(),
    getAccessibleTrainerIds(),
  ]);
  const trainerId = actives[0]?.id ?? accessible[0] ?? null;
  const trainerIds = accessible.length > 0 ? accessible : trainerId ? [trainerId] : [];

  // Contador de pendentes para o badge da aba "Atividades".
  let pendingCount = 0;
  if (trainerIds.length > 0) {
    const { count } = await (supabase as any)
      .from("activities")
      .select("id", { count: "exact", head: true })
      .in("trainer_id", trainerIds)
      .eq("status", "pending");
    pendingCount = count ?? 0;
  }

  const rankingPending = pendingCount;
  pendingCount += recordPending;
  let rows: Row[] = [];
  const medalsByClient = new Map<string, { gold: number; silver: number; bronze: number }>();
  if (tab === "ranking" && trainerId) {
    // Garante que os meses fechados estão gravados (captura lazy, sem cron).
    await (supabase as any).rpc("ensure_months_snapshotted", { p_trainer: trainerId });
    const [{ data }, { data: md }] = await Promise.all([
      (supabase as any).rpc("get_leaderboard_month", { p_trainer: trainerId, p_period: selectedPeriod }),
      (supabase as any).rpc("get_trainer_medals", { p_trainer: trainerId }),
    ]);
    rows = ((data ?? []) as Row[]).sort((a, b) => a.rank - b.rank);
    for (const m of (md ?? []) as any[]) {
      medalsByClient.set(m.client_id, { gold: m.gold ?? 0, silver: m.silver ?? 0, bronze: m.bronze ?? 0 });
    }
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(totalPages, Math.max(1, parseInt(sp.page ?? "1", 10) || 1));
  const from = (page - 1) * PAGE_SIZE;
  const pageRows = rows.slice(from, from + PAGE_SIZE);
  const recordHolders = await visibleRecordHolderIds();

  const monthQS = isCurrent ? "" : `month=${selectedPeriod}`;
  const href = (p: number) => {
    const parts = [monthQS, p > 1 ? `page=${p}` : ""].filter(Boolean);
    return `/admin/leaderboard${parts.length ? `?${parts.join("&")}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {tab==="ranking"&&recordHolders===null?<p role="status" className="text-xs text-ink-500">Não foi possível carregar os distintivos de recordista. Atualiza a página para tentar novamente.</p>:null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-tight">Ranking LEAP</h1>
          <p className="text-sm text-ink-500">
            {tab === "ranking"
              ? `${rows.length} ${rows.length === 1 ? "cliente" : "clientes"} · melhor pack e atividades do mês`
              : "Validação de atividades do ranking e recordes dos clientes"}
          </p>
        </div>
        {tab === "ranking" && (
          <div className="flex items-center gap-2">
            <MonthSelect
              selected={selectedPeriod}
              current={currentPeriod}
              options={periods.map((p) => ({ value: p, label: periodLabel(p) }))}
              basePath="/admin/leaderboard"
            />
            {isCurrent && (
              <span className="rounded-full border border-gold-400/60 bg-gold-50 px-2.5 py-1 text-xs font-semibold text-gold-700 dark:bg-gold-400/10 dark:text-gold-300">
                Novo mês
              </span>
            )}
          </div>
        )}
      </div>

      {/* Abas: Ranking · Atividades (com contador de pendentes) */}
      <div className="v2-segment flex gap-1 text-sm">
        <Link
          href="/admin/leaderboard"
          data-active={tab === "ranking"}
          className={`v2-seg-item flex flex-1 items-center justify-center px-3 py-2 text-center font-semibold ${
            tab === "ranking" ? "text-ink-900 dark:text-bone-50" : "text-ink-500 dark:text-bone-100"
          }`}
        >
          Ranking
        </Link>
        <Link
          href="/admin/leaderboard?tab=atividades"
          data-active={tab === "atividades"}
          className={`v2-seg-item flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-center font-semibold ${
            tab === "atividades" ? "text-ink-900 dark:text-bone-50" : "text-ink-500 dark:text-bone-100"
          }`}
        >
          Atividades
          {pendingCount > 0 && (
            <span className="grid min-w-[18px] place-items-center rounded-full bg-gold-400 px-1 text-[10px] font-bold text-ink-900">
              {pendingCount}
            </span>
          )}
        </Link>
      </div>

      {tab === "atividades" ? (
        <div className="space-y-4">
          <nav aria-label="Tipo de atividade" className="v2-segment flex gap-1 text-sm">
            <Link href="/admin/leaderboard?tab=atividades" data-active={!recordView} className="v2-seg-item flex min-h-11 flex-1 items-center justify-center gap-2 font-semibold">Ranking <span className="text-xs">{rankingPending}</span></Link>
            <Link href="/admin/leaderboard?tab=atividades&kind=recordes" data-active={recordView} className="v2-seg-item flex min-h-11 flex-1 items-center justify-center gap-2 font-semibold">Recordes <span className="text-xs">{recordPending}</span></Link>
          </nav>
          {recordView ? <>
            <nav aria-label="Estado dos recordes" className="v2-segment flex gap-1 text-sm">
              <Link href="/admin/leaderboard?tab=atividades&kind=recordes" data-active={sub === "pendentes"} className="v2-seg-item flex min-h-11 flex-1 items-center justify-center font-semibold">Pendentes</Link>
              <Link href="/admin/leaderboard?tab=atividades&kind=recordes&atab=historico" data-active={sub === "historico"} className="v2-seg-item flex min-h-11 flex-1 items-center justify-center font-semibold">Histórico</Link>
            </nav>
            <RecordQueue history={sub === "historico"}/>
          </> : <ActivitiesAdmin trainerIds={trainerIds} sub={sub} />}
        </div>
      ) : rows.length === 0 ? (
        <div className="card p-6 text-center text-sm text-ink-500">Ainda não há clientes no ranking.</div>
      ) : (
        <div className="space-y-1.5">
          {/* Cabeçalho das colunas */}
          <div className="flex items-center gap-3 px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-400">
            <span className="w-6 shrink-0 text-center">#</span>
            <span className="flex-1">Nome</span>
            <span title="Maior percentagem concluída num pack, incluindo packs antigos" className="w-16 shrink-0 whitespace-nowrap text-right">Pack %</span>
            <span className="w-9 shrink-0 text-right">Ativ.</span>
            <span className="w-10 shrink-0 text-right">Seq.</span>
          </div>
          {pageRows.map((r) => {
            const podium = r.rank <= 3;
            return (
              <div
                key={r.client_id}
                className="relative flex items-center gap-3 rounded-xl border border-ink-900/10 bg-white px-3 py-2.5 transition hover:border-gold-400 dark:border-white/10 dark:bg-ink-800"
              >
                <Link href={`/admin/clientes/${r.client_id}`} aria-label={`Ver perfil de ${r.full_name||"cliente"}`} className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500"/>
                {podium ? (
                  <span
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold"
                    style={{ background: PODIUM[r.rank - 1], color: PODIUM_TEXT[r.rank - 1] }}
                  >
                    {r.rank === 1 ? <Trophy size={13} /> : r.rank}
                  </span>
                ) : (
                  <span className="grid h-6 w-6 shrink-0 place-items-center text-[13px] font-medium text-ink-400">
                    {r.rank}
                  </span>
                )}

                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{r.full_name || "—"}</span>
                  {(() => {
                    const md = medalsByClient.get(r.client_id);
                    return md ? <MedalBadges gold={md.gold} silver={md.silver} bronze={md.bronze} /> : null;
                  })()}
                  {recordHolders?.has(r.client_id)&&<RecordHolderBadge href={`/admin/clientes/${r.client_id}?tab=perfil-publico#recordes`} name={r.full_name||"cliente"}/>}
                </div>

                <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">
                  {r.pack_pct == null ? "—" : `${r.pack_pct}%`}
                </span>
                <span className="w-9 shrink-0 text-right text-sm font-semibold tabular-nums text-gold-700 dark:text-gold-300">
                  {r.activities_total ?? 0}
                </span>
                <span className="flex w-10 shrink-0 items-center justify-end gap-0.5 text-sm font-medium tabular-nums text-ink-500 dark:text-bone-100/70">
                  <Flame size={12} className="text-gold-500" />
                  {r.current_streak ?? 0}
                </span>
              </div>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 pt-3">
              {page > 1 ? (
                <Link href={href(page - 1)} aria-label="Página anterior" className="grid h-9 w-9 place-items-center rounded-full border border-ink-900/15 text-ink-700 hover:bg-ink-900/5 dark:border-white/15 dark:text-bone-100">
                  <ChevronLeft size={18} />
                </Link>
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-full border border-ink-900/10 text-ink-300 dark:border-white/10">
                  <ChevronLeft size={18} />
                </span>
              )}
              <span className="text-xs text-ink-500">Página {page} de {totalPages}</span>
              {page < totalPages ? (
                <Link href={href(page + 1)} aria-label="Página seguinte" className="grid h-9 w-9 place-items-center rounded-full border border-ink-900 text-ink-900 hover:bg-ink-900/5 dark:border-bone-50 dark:text-bone-50">
                  <ChevronRight size={18} />
                </Link>
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-full border border-ink-900/10 text-ink-300 dark:border-white/10">
                  <ChevronRight size={18} />
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
