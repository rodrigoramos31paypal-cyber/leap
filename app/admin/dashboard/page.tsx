import { lisbonToday, lisbonInstant, shiftDay } from "@/lib/my-day-model";
import {BookingRequests} from "@/components/booking-requests";
import { AnnouncementAdminLink } from "@/components/announcement-admin-link";
import { pendingRecordCount } from "@/lib/record-admin";
import { ReactivationDashboard } from "@/components/reactivation-dashboard";
import { loadProspects } from "@/lib/prospects";
import Link from "next/link";
import { Suspense } from "react";
import { requireOwner } from "@/lib/authz";
import { createAdminClient, createClient, getCurrentProfile } from "@/lib/supabase/server";
import { eur } from "@/lib/utils";
import { CreditCard, Users, TrendingUp, Activity, Package, ChevronLeft, ChevronRight } from "lucide-react";
import { getAccessibleTrainerIds, getActiveTrainersPublic, getClientCountInScope } from "@/lib/trainer";
import { KpiGridSkeleton } from "@/components/skeleton";
import { PushSubscribeCard } from "@/components/push-subscribe-card";

const MONTHS = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

function parseMonth(param?: string): { year: number; month: number } {
  if (param && /^\d{4}-\d{2}$/.test(param)) {
    const [y, m] = param.split("-").map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function monthParam(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

// ════════════════════════════════════════════════════════════════
// PERF: a pagina e agora um shell sincrono que renderiza header +
// month-switcher imediatamente. Os indicadores sao streamed
// em <Suspense>, com fallback proprio
// que cabe na mesma "shape" final - sem layout shift.
// ════════════════════════════════════════════════════════════════
export default async function AdminDashboard(props: { searchParams: Promise<{ m?: string }> }) {
  const searchParams = await props.searchParams;
  const { year, month } = parseMonth(searchParams.m);
  const prev = new Date(year, month - 1, 1);
  const next = new Date(year, month + 1, 1);
  const isCurrentMonth = (() => {
    const now = new Date();
    return now.getFullYear() === year && now.getMonth() === month;
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-ink-500">Vista geral do estúdio.</p>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href={`/admin/dashboard?m=${monthParam(prev.getFullYear(), prev.getMonth())}`}
            className="btn-outline px-2"
            aria-label="Mês anterior"
          >
            <ChevronLeft size={16} />
          </Link>
          <div className="px-3 text-sm font-semibold">
            {MONTHS[month]} {year} {isCurrentMonth && <span className="ml-1 text-xs text-ink-500">(actual)</span>}
          </div>
          <Link
            href={`/admin/dashboard?m=${monthParam(next.getFullYear(), next.getMonth())}`}
            className="btn-outline px-2"
            aria-label="Mês seguinte"
          >
            <ChevronRight size={16} />
          </Link>
          {!isCurrentMonth && (
            <Link href="/admin/dashboard" className="btn-outline ml-1">Hoje</Link>
          )}
        </div>
      </div>

      <PushSubscribeCard />

      <Suspense fallback={null}><BookingRequests staff dashboard/></Suspense>
      <Suspense fallback={<KpisSkeleton />}>
        <Kpis year={year} month={month} />
      </Suspense>

      <Suspense fallback={null}><AnnouncementAdminLink /></Suspense>

    </div>
  );
}

function KpisSkeleton() {
  return (
    <div className="space-y-3">
      <KpiGridSkeleton count={4} />
      <KpiGridSkeleton count={4} />
    </div>
  );
}

async function Kpis({ year, month }: { year: number; month: number }) {
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 1);

  const supabase = await createClient();
  const [trainerIds, actor] = await Promise.all([getAccessibleTrainerIds(), getCurrentProfile()]);
  const trainerScope = trainerIds.length > 0 ? trainerIds : [""];

  // PERF (P-05 audit jun/2026): KPIs agregados no Postgres via a RPC
  // get_dashboard_kpis — UM round-trip, zero linhas transferidas (antes
  // trazia todas as bookings/purchases do mes e agregava em JS). Scope
  // vazio devolve zeros. FALLBACK: se a RPC falhar (ex.: codigo deployed
  // antes da migracao 0084 ser aplicada), corre o caminho antigo para o
  // dashboard nao partir.
  const today = lisbonToday();
  const [kpiRes, totalClientsInScope, pendingActivities, pendingApprovalRes, prospects, pendingRecords, plus, todayResult] = await Promise.all([
    (supabase as any).rpc("get_dashboard_kpis", {
      p_trainer_ids: trainerIds,
      p_month_start: monthStart.toISOString(),
      p_month_end: monthEnd.toISOString(),
    }),
    getClientCountInScope(trainerIds),
    (async () => {
      const ids = trainerIds.length ? trainerIds : (await getActiveTrainersPublic()).slice(0, 1).map(trainer => trainer.id);
      if (!ids.length) return 0;
      const { count, error } = await (supabase as any).from("activities")
        .select("id", { count: "exact", head: true }).in("trainer_id", ids).eq("status", "pending");
      return error ? null : count ?? 0;
    })(),
    // Contas por aprovar (auto-registo pendente). Espelha a aba "Contas
    // pendentes" (que também não filtra por trainer — qualquer staff vê a
    // fila). Só o count; head:true não transfere linhas.
    (supabase as any)
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "client")
      .eq("approval_status", "pending"),
    loadProspects().catch(() => null),
    pendingRecordCount(),
    actor?.role === "owner" ? requireOwner().then(async owner => {
      const result = await (createAdminClient() as any).rpc("owner_leap_kpis", {
        p_actor: owner.id, p_trainers: trainerIds,
        p_month: year + "-" + String(month+1).padStart(2,"0") + "-01",
      });
      return result.error ? null : result.data;
    }) : Promise.resolve(undefined),
    trainerIds.length ? supabase.from("bookings").select("id", { count: "exact", head: true })
      .in("trainer_id", trainerIds).in("status", ["confirmed", "booked"])
      .gte("starts_at", lisbonInstant(today)).lt("starts_at", lisbonInstant(shiftDay(today, 1))) : null,
  ]);
  const activeProspects = prospects?.filter(row => row.disposition === "active");
  const pendingTotal = pendingActivities === null || pendingRecords === null ? null : pendingActivities + pendingRecords;
  const pendingApprovalCount = (pendingApprovalRes as any)?.count ?? 0;

  let revenue = 0;
  let pendingPaymentsCount: number | null = 0;
  let activeClients = 0;

  const kpi = (kpiRes?.data as any[] | null)?.[0];
  if (!kpiRes?.error && kpi) {
    revenue = Number(kpi.revenue_cents) || 0;
    pendingPaymentsCount = Number(kpi.pending_payments) || 0;
    activeClients = Number(kpi.active_clients) || 0;
  } else {
    // FALLBACK (caminho antigo): fetch + agregacao em JS. Mantido em
    // paridade com 0088 — sessions_booked = mirror da agenda (qualquer
    // status excepto cancelled); active_clients exclui staff (role !=
    // 'client') e contas anonimizadas. So corre se a RPC falhar.
    const [
      { count: pendingCount },
      { data: monthPurchases },
      { data: monthBookings },
    ] = await Promise.all([
      supabase
        .from("purchases")
        .select("id", { count: "exact", head: true })
        .in("status", ["awaiting_confirmation", "pending_payment"])
        .in("trainer_id", trainerScope),
      supabase
        .from("purchases")
        .select("amount_cents, sessions_total, confirmed_at")
        .eq("status", "confirmed")
        .neq("payment_method", "complimentary")
        .in("trainer_id", trainerScope)
        .gte("confirmed_at", monthStart.toISOString())
        .lt("confirmed_at", monthEnd.toISOString()),
      supabase
        .from("bookings")
        .select("status, client_id")
        .in("trainer_id", trainerScope)
        .gte("starts_at", monthStart.toISOString())
        .lt("starts_at", monthEnd.toISOString()),
    ]);
    revenue = ((monthPurchases ?? []) as any[]).reduce((acc: number, r: any) => acc + r.amount_cents, 0);
    pendingPaymentsCount = pendingCount ?? 0;
    // Conjunto candidato de client_ids para "Clientes ativos no mês":
    // SÓ sessões CONFIRMADAS (status = 'confirmed'), distinto, filtrado a
    // seguir contra profiles para excluir staff/anonimizados. Paridade com
    // get_dashboard_kpis (0095). "Sessões marcadas no mês" continua a
    // espelhar a agenda (qualquer status excepto cancelled).
    const candidateClientIds = new Set<string>();
    for (const b of ((monthBookings ?? []) as any[])) {
      if (b.status === "confirmed") {
        if (b.client_id) candidateClientIds.add(b.client_id);
      }
    }
    if (candidateClientIds.size > 0) {
      const { data: clientProfiles } = await supabase
        .from("profiles")
        .select("id, email")
        .in("id", Array.from(candidateClientIds))
        .eq("role", "client");
      const valid = new Set(
        ((clientProfiles ?? []) as any[])
          .filter((p) => !String(p.email ?? "").endsWith("@removido.invalid"))
          .map((p) => p.id),
      );
      activeClients = valid.size;
    } else {
      activeClients = 0;
    }
  }

  if (plus) {
    pendingPaymentsCount = Number(plus.pending);
    revenue += Number(plus.revenue);
  }
  const avgRevenuePerClient = activeClients > 0 ? Math.round(revenue / activeClients) : 0;

  return (
    <>
      {todayResult?.count != null && <Link href="/admin/agenda" className="card flex items-center justify-between gap-2 p-4">
        <strong>Hoje no estúdio</strong><span className="text-sm">{todayResult.count} {todayResult.count === 1 ? "sessão" : "sessões"} ›</span>
      </Link>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<TrendingUp size={16} />} label="Receita do mês" value={plus === null ? "—" : eur(revenue)} href="/admin/pagamentos?tab=confirmados" />
        <Stat icon={<Users size={16} />} label="Novos clientes" value={activeProspects?.length ?? "—"} hint={activeProspects?.length ? activeProspects.filter(p => p.completed_sessions > 0).length + " com sessão realizada" : undefined} href="/admin/novos-clientes" />
        <Stat
          icon={<Activity size={16} />}
          label="Atividades por validar"
          hint={pendingTotal ? pendingActivities + " de atividade · " + pendingRecords + (pendingRecords === 1 ? " recorde" : " recordes") : undefined}
          value={pendingTotal == null ? "—" : String(pendingTotal)}
          accent={pendingTotal && pendingTotal > 0 ? "gold" : undefined}
          href="/admin/leaderboard?tab=atividades&atab=pendentes"
        />
        <Stat
          icon={<CreditCard size={16} />}
          label="Pagamentos pendentes"
          value={plus === null ? "—" : <>{pendingPaymentsCount}{plus?.manual > 0 && <span className="ml-2 inline-block text-xs font-medium text-gold-700 dark:text-gold-300">LEAP+ · {eur(plus.amount)}</span>}</>}
          accent={pendingPaymentsCount && pendingPaymentsCount > 0 ? "gold" : undefined}
          href="/admin/pagamentos?tab=pendentes"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          icon={<Users size={16} />}
          label="Total de clientes"
          hint={pendingApprovalCount ? pendingApprovalCount + " por aprovar" : undefined}
          value={String(totalClientsInScope)}
          // Highlight amarelo quando há contas por aprovar — mesmo padrão
          // visual de "Pagamentos pendentes". Deep-link à fila de aprovação.
          accent={pendingApprovalCount > 0 ? "gold" : undefined}
          href={pendingApprovalCount > 0 ? "/admin/clientes?tab=pendentes" : "/admin/clientes?tab=todos"}
        />
        <ReactivationDashboard />
        <Stat icon={<TrendingUp size={16} />} label="Receita média por cliente ativo" value={plus === null ? "—" : eur(avgRevenuePerClient)} />
        <ProductInterestsShortcut />
      </div>
    </>
  );
}

function Stat({
  icon, label, value, accent, href, hint,
}: {
  icon: React.ReactNode; label: string; value: React.ReactNode; accent?: "gold"; href?: string; hint?: string;
}) {
  // Cartões alinhados (mesma altura mesmo quando o label ocupa 2 linhas).
  // • h-full + flex column → todos os cards numa linha esticam ao mais alto.
  // • Cabeçalho (label + icon) com min-height reserva espaço para 2 linhas
  //   de label, para que cards de label curto não fiquem com o número mais
  //   acima do que cards de label longo.
  // • mt-auto no valor → empurra-o sempre para o fundo do card.
  const inner = (
    <div
      className={`card flex h-full flex-col p-3 sm:p-4 ${
        accent === "gold" ? "border-gold-400 bg-gold-50" : ""
      }`}
    >
      <div className="flex min-h-[28px] items-start justify-between gap-2 text-ink-500 sm:min-h-[34px]">
        <span className="text-[10px] uppercase tracking-wide leading-tight sm:text-xs">{label}</span>
        <span className="shrink-0">{icon}</span>
      </div>
      <div className="mt-auto pt-1.5 font-display text-xl font-bold sm:pt-2 sm:text-2xl">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-500 dark:text-bone-200">{hint}</div>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{inner}</Link> : inner;
}

async function ProductInterestsShortcut() {
  const profile = await getCurrentProfile();
  if (!profile || !["owner", "trainer"].includes(profile.role)) return null;
  const supabase = await createClient();
  const { count, error } = await (supabase as any).from("store_product_interests")
    .select("id", { count: "exact", head: true });
  const hasInterests = !error && (count ?? 0) > 0;
  return (
    <Stat
      icon={<span className="inline-flex items-center gap-1.5"><Package size={16} aria-hidden="true" />{hasInterests && <span className="size-2 rounded-full bg-gold-500"><span className="sr-only">Interesses por consultar</span></span>}</span>}
      label="Produtos de interesse"
      value={error ? "—" : String(count ?? 0)}
      accent={hasInterests ? "gold" : undefined}
      href="/admin/produtos-de-interesse"
    />
  );
}
