import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { formatDateTime, BOOKING_STATUS } from "@/lib/utils";
import { cancelBookingAction, rebookAction } from "@/app/app/historico/actions";
import { CalendarPlus, RefreshCcw, X, MessageCircle, ChevronRight, Star, Users } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { getMyRatingForBooking } from "@/lib/ratings";
import { signBookingIcs } from "@/lib/calendar-token";

// Página de uma sessão específica (cliente). Opções: adicionar ao
// calendário, reagendar, cancelar, avaliar e contactar o PT.
export default async function SessaoPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  // `as any`: o embed do par (partner_profiles) não está nos tipos
  // gerados — lemos os dois nomes para mostrar com quem é a sessão duo.
  const { data: b } = await (supabase as any)
    .from("bookings")
    .select(
      "id, starts_at, ends_at, session_type, status, client_id, trainer_id, partner_client_id, partner2_client_id, profiles:client_id(full_name), partner_profiles:partner_client_id(full_name)",
    )
    .eq("id", params.id)
    // DUO: o parceiro também pode abrir a sessão partilhada.
    .or(`client_id.eq.${user.id},partner_client_id.eq.${user.id},partner2_client_id.eq.${user.id}`)
    .maybeSingle();
  if (!b) notFound();

  // Sessão duo: nome do OUTRO participante (relativo a quem está a ver).
  const sharedChat = (b.session_type === "dupla" && !!b.partner_client_id)
    || (b.session_type === "tripla" && !!b.partner_client_id && !!b.partner2_client_id);
  const duoPartnerName: string | null = b.partner_client_id
    ? (user.id === b.client_id ? b.partner_profiles?.full_name : b.profiles?.full_name) ?? null
    : null;

  const isFuture = new Date(b.starts_at).getTime() > Date.now();
  const canModify = isFuture && (b.status === "booked" || b.status === "confirmed");

  // Sessão "realizada": confirmed + já acabou. Só estas podem ser avaliadas.
  const isPast = new Date(b.ends_at).getTime() < Date.now();
  const canRate = isPast && b.status === "confirmed";
  const existingRating = canRate ? await getMyRatingForBooking(b.id) : null;

  // Janela de cancelamento é por trainer (default 12h). Mostramos o
  // valor real no botão para não desalinhar com a regra do servidor.
  // `as any`: reschedule_cutoff_hours ainda não está nos tipos gerados (0148).
  const { data: trainerSettings } = await (supabase as any)
    .from("trainer_settings")
    .select("cancellation_window_hours, reschedule_cutoff_hours")
    .eq("trainer_id", b.trainer_id)
    .maybeSingle();
  const cancelWindowHours = (trainerSettings as any)?.cancellation_window_hours ?? 12;
  // 0148: janela de reagendamento. Se faltam menos de X horas para a sessão,
  // o cliente não pode reagendar (o RPC também bloqueia; isto é o espelho na UI).
  const rescheduleCutoffHours = (trainerSettings as any)?.reschedule_cutoff_hours ?? 0;
  const hoursUntilStart = (new Date(b.starts_at).getTime() - Date.now()) / 3_600_000;
  const canReschedule = rescheduleCutoffHours <= 0 || hoursUntilStart >= rescheduleCutoffHours;

  const chipCls: Record<string, string> = {
    booked: "chip-gold",
    confirmed: "chip-ok",
    cancelled: "chip-mute",
    no_show: "chip-danger",
  };

  // Badge de data premium (dia + mês, cor por estado).
  const badgeCls: Record<string, string> = {
    booked: "bg-gold-100 text-gold-700 dark:bg-gold-400/15 dark:text-gold-300",
    confirmed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    cancelled: "bg-ink-900/[0.06] text-ink-400 dark:bg-white/10 dark:text-white/40",
    no_show: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  };
  const badgeDay = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit" }).format(new Date(b.starts_at));
  const badgeMon = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", month: "short" }).format(new Date(b.starts_at)).replace(/\./g, "");

  return (
    <div className="space-y-5">
      <BackLink />

      <div className="card flex items-center gap-4 p-4">
        <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl ${badgeCls[b.status] ?? "bg-ink-900/[0.06] text-ink-500"}`}>
          <span className="text-xl font-bold leading-none">{badgeDay}</span>
          <span className="text-[9px] font-semibold uppercase tracking-wide">{badgeMon}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[16px] font-semibold text-ink-900 dark:text-bone-50">{formatDateTime(b.starts_at)}</div>
          <div className="text-xs capitalize text-ink-500">Sessão {b.session_type}</div>
          {duoPartnerName && (
            <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-gold-100 px-2 py-0.5 text-[11px] font-semibold text-gold-700 dark:bg-gold-400/15">
              <Users size={11} /> Duo · com {duoPartnerName.split(" ")[0]}
            </div>
          )}
        </div>
        <span className={chipCls[b.status] ?? "chip-mute"}>
          {(BOOKING_STATUS as any)[b.status] ?? b.status}
        </span>
      </div>

      {canModify ? (
        <div className="space-y-2">
          <a
            href={`/api/bookings/${b.id}/ics?t=${signBookingIcs(b.id)}&view=start-only`}
            className="card flex items-center gap-3 p-4 hover:border-gold-400"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-bone-100 text-ink-700">
              <CalendarPlus size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Adicionar ao calendário</div>
              <div className="text-xs text-ink-500">Guarda esta sessão no teu calendário.</div>
            </div>
            <ChevronRight size={16} className="shrink-0 text-ink-500" />
          </a>

          {canReschedule ? (
            <form action={rebookAction}>
              <input type="hidden" name="bookingId" value={b.id} />
              <button className="card flex w-full items-center gap-3 p-4 text-left hover:border-gold-400">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-bone-100 text-ink-700">
                  <RefreshCcw size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">Reagendar</div>
                  <div className="text-xs text-ink-500">
                    Escolhe um novo horário — só confirmas no fim, sem perderes esta sessão.
                  </div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-ink-500" />
              </button>
            </form>
          ) : (
            <div
              aria-disabled="true"
              className="card flex w-full cursor-not-allowed items-center gap-3 p-4 text-left opacity-50"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-bone-100 text-ink-400">
                <RefreshCcw size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-ink-500">Reagendar</div>
                <div className="text-xs text-ink-500">
                  Já não é possível reagendar com menos de {rescheduleCutoffHours}h de antecedência.
                  Fala com o teu treinador.
                </div>
              </div>
            </div>
          )}

          <form action={cancelBookingAction}>
            <input type="hidden" name="bookingId" value={b.id} />
            <label className="mb-2 block text-xs">
              Justificação do cancelamento (opcional)
              <textarea name="reason" maxLength={1000} rows={2} className="mt-1 w-full rounded-lg border border-ink-500/30 bg-transparent p-2" />
            </label>
            <PendingSubmitButton
              className="card flex w-full items-center gap-3 p-4 text-left hover:border-red-300"
              pendingLabel="A cancelar…"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-red-50 text-red-600">
                <X size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-red-700">Cancelar sessão</div>
                <div className="text-xs text-ink-500">
                  Cancela a sessão e recebe-a de volta no teu saldo (se cancelares com mais
                  de {cancelWindowHours} horas de antecedência).
                </div>
              </div>
            </PendingSubmitButton>
          </form>
        </div>
      ) : canRate ? (
        <a
          href={`/app/sessao/${b.id}/avaliar`}
          className="card flex items-center gap-3 p-4 hover:border-gold-400"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gold-50 text-gold-600">
            <Star size={18} className={existingRating ? "fill-gold-400 text-gold-400" : ""} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">
              {existingRating ? `A tua avaliação: ${existingRating.stars}/5` : "Avaliar sessão"}
            </div>
            <div className="text-xs text-ink-500">
              {existingRating
                ? "Toca para editar a tua avaliação."
                : "Como correu? 1-5⭐ + comentário opcional."}
            </div>
          </div>
          <ChevronRight size={16} className="shrink-0 text-ink-500" />
        </a>
      ) : (
        <div className="card p-4 text-sm text-ink-500">
          Esta sessão já não pode ser alterada.
        </div>
      )}

      <Link href={`/app/mensagens?treino=${b.id}`} className="btn-primary min-h-11 gap-2">
        <MessageCircle size={16} aria-hidden="true" /> {sharedChat ? "Abrir conversa de grupo" : "Enviar mensagem ao PT"}
      </Link>
      {sharedChat && <Link href={`/app/mensagens?treino=${b.id}&privado=1`} className="btn-outline min-h-11 gap-2">
        Mensagem privada ao PT
      </Link>}

    </div>
  );
}
