"use server";

import { createBooking, createRecurringBooking, type RecurringBookingResult } from "@/lib/credits";
import { bookingNoticeError, rescheduleCutoffError } from "@/lib/availability";
import { dispatchBookingCreated, dispatchRecurringBookingCreated, emailStudioStaff } from "@/lib/email-dispatch";
import { emailTemplates } from "@/lib/email";
import { pushBookingToCalendars, removeBookingFromCalendars } from "@/lib/calendar-sync";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { setFlash } from "@/lib/flash";
import { logError, clientBookingRpcError } from "@/lib/errors";
import { revalidateBookingViews } from "@/lib/revalidate";
import { formatDateTime } from "@/lib/utils";
import { logAudit } from "@/lib/audit";
import { pendingApprovalBlock } from "@/lib/authz";
import { CLIENT_SESSION_DURATION_MIN, getClientBookingContext } from "@/lib/client-booking-context";
import type { SessionType } from "@/types/database";

const NOTE_MAX_LEN = 5000;

/**
 * Guarda a nota opcional escrita pelo cliente no momento da marcação
 * (ligada à `booking_id`, autor = cliente) e dispara uma notificação
 * in-app para o trainer, separada da notificação da marcação em si.
 *
 * Falhas aqui NÃO devem fazer rollback à marcação — daí o try/catch
 * generoso e o `logError` em vez de `throw`. A marcação fica criada;
 * a nota é "best effort".
 */
async function persistClientBookingNote(
  bookingId: string,
  rawNote: string,
): Promise<void> {
  const body = rawNote.trim().slice(0, NOTE_MAX_LEN);
  if (!body) return;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Substitui qualquer nota anterior do mesmo autor para esta sessão
    // (delete-then-insert; o partial unique index não suporta upsert).
    await supabase
      .from("session_notes")
      .delete()
      .eq("booking_id", bookingId)
      .eq("author_id", user.id);
    const { error: insertErr } = await supabase
      .from("session_notes")
      .insert({ booking_id: bookingId, author_id: user.id, body });
    if (insertErr) {
      logError("persistClientBookingNote:insert", insertErr);
      return;
    }

    // Notifica o trainer (em separado da notificação da própria
    // marcação) que o cliente deixou uma nota. Deep-link: abre a
    // agenda no DIA da sessão (vista de dia) e auto-abre o popover
    // dessa sessão. O `?d=` é a data em hora-de-parede de Lisboa, o
    // `?booking=` é o id; ambos são lidos em `/admin/agenda/page.tsx`.
    try {
      const { data: bk } = await supabase
        .from("bookings")
        .select("trainer_id, starts_at")
        .eq("id", bookingId)
        .maybeSingle();
      if (!bk) return;
      const admin = createAdminClient();
      const [{ data: tr }, { data: prof }] = await Promise.all([
        admin
          .from("trainers")
          .select("profile_id")
          .eq("id", (bk as any).trainer_id)
          .maybeSingle(),
        admin
          .from("profiles")
          .select("full_name")
          .eq("id", user.id)
          .maybeSingle(),
      ]);
      const trainerProfileId = (tr as any)?.profile_id as string | undefined;
      if (!trainerProfileId) return;
      const name = ((prof as any)?.full_name ?? "").split(" ")[0] || "Um cliente";
      // Data-calendário LOCAL (Europe/Lisbon) da sessão para o `?d=` do
      // deep-link. Usar UTC partia o dia em sessões noturnas.
      const localDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Lisbon",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date((bk as any).starts_at));
      await (admin as any).from("notifications").insert({
        user_id: trainerProfileId,
        type: "client_note",
        title: "Nova nota de cliente",
        body: `${name} deixou uma nota na sessão marcada.`,
        // Vista de SEMANA com `?d=` no dia da sessão — o page computa
        // `startOfWeek(d)` e os 7 dias incluem o dia da sessão. O
        // `?booking=<id>` é matched contra cada BookingBlock e abre o
        // popover desse, igual ao que já fazíamos em vista de dia.
        link: `/admin/agenda?view=week&d=${localDate}&booking=${bookingId}`,
      });

      // Email a TODA a equipa (owner + trainers), best-effort, separado
      // do in-app/push (esse é espalhado pelo trigger da migration 0103).
      await emailStudioStaff(
        "notes",
        emailTemplates.clientNote({
          trainerName: "equipa",
          clientName: (prof as any)?.full_name ?? "Um cliente",
          when: formatDateTime((bk as any).starts_at),
        }),
      );
    } catch (e) {
      logError("persistClientBookingNote:notify", e);
    }
  } catch (e) {
    logError("persistClientBookingNote", e);
  }
}

// Série recorrente: guarda a MESMA nota em TODAS as sessões (para o
// trainer a ver em cada uma), mas envia UMA só notificação + UM só email
// à equipa — em vez de um por sessão. Poupa quota Resend. O deep-link da
// notificação aponta para a 1ª sessão da série.
async function persistClientSeriesNote(bookingIds: string[], rawNote: string): Promise<void> {
  const body = rawNote.trim().slice(0, NOTE_MAX_LEN);
  if (!body || bookingIds.length === 0) return;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // 1) Persiste em cada sessão (delete-then-insert por sessão).
    for (const id of bookingIds) {
      await supabase
        .from("session_notes")
        .delete()
        .eq("booking_id", id)
        .eq("author_id", user.id);
      const { error: insErr } = await supabase
        .from("session_notes")
        .insert({ booking_id: id, author_id: user.id, body });
      if (insErr) logError("persistClientSeriesNote:insert", insErr);
    }

    // 2) Notifica a equipa UMA só vez (âncora na 1ª sessão).
    try {
      const firstId = bookingIds[0];
      const { data: bk } = await supabase
        .from("bookings")
        .select("trainer_id, starts_at")
        .eq("id", firstId)
        .maybeSingle();
      if (!bk) return;
      const admin = createAdminClient();
      const [{ data: tr }, { data: prof }] = await Promise.all([
        admin.from("trainers").select("profile_id").eq("id", (bk as any).trainer_id).maybeSingle(),
        admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      ]);
      const trainerProfileId = (tr as any)?.profile_id as string | undefined;
      if (!trainerProfileId) return;
      const name = ((prof as any)?.full_name ?? "").split(" ")[0] || "Um cliente";
      const localDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Lisbon",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date((bk as any).starts_at));
      await (admin as any).from("notifications").insert({
        user_id: trainerProfileId,
        type: "client_note",
        title: "Nova nota de cliente",
        body: `${name} deixou uma nota em ${bookingIds.length} sessões marcadas.`,
        link: `/admin/agenda?view=week&d=${localDate}&booking=${firstId}`,
      });
      await emailStudioStaff(
        "notes",
        emailTemplates.clientNote({
          trainerName: "equipa",
          clientName: (prof as any)?.full_name ?? "Um cliente",
          when: formatDateTime((bk as any).starts_at),
        }),
      );
    } catch (e) {
      logError("persistClientSeriesNote:notify", e);
    }
  } catch (e) {
    logError("persistClientSeriesNote", e);
  }
}

// NOTA (C3): a leitura de slots passou a Route Handler GET /api/slots
// (cacheável + paralelizável). A antiga `getSlotsAction` foi removida.

export async function bookAction({
  trainerId,
  startsAtIso,
  sessionType,
  note,
}: {
  trainerId: string;
  startsAtIso: string;
  /** Ignored for older clients: scheduling length is resolved server-side. */
  durationMin?: number;
  sessionType: SessionType;
  /** Nota opcional do cliente para o trainer (≤5000 chars). */
  note?: string;
}): Promise<{ ok?: true; error?: string; pending?: boolean }> {
  try {
    const blocked = await pendingApprovalBlock();
    if (blocked) {
      await setFlash(blocked, "error");
      return { error: blocked };
    }
    const noticeErr = await bookingNoticeError(trainerId, startsAtIso);
    if (noticeErr) {
      await setFlash(noticeErr, "error");
      return { error: noticeErr };
    }
    const durationMin = CLIENT_SESSION_DURATION_MIN;
    const bookingId = await createBooking({
      trainerId,
      startsAt: new Date(startsAtIso),
      durationMin,
      sessionType,
    });
    // SEC: createBooking (RPC) já validou ownership/regras acima. As
    // chamadas abaixo usam service role mas só sobre um bookingId
    // server-generated — não devolvem dados ao caller.
    //
    // PERF (C2): email + calendário são best-effort e NÃO afectam o registo
    // da marcação (a RPC já fez commit). Disparamo-los em PARALELO — e em
    // paralelo com a leitura do status — em vez de sequencialmente, por isso
    // o utilizador espera max(email, calendário, status) em vez da soma.
    // (Em serverless não podemos "fire-and-forget" de forma fiável sem os
    // perder, por isso aguardamos o batch antes de devolver.)
    const sideEffects = Promise.allSettled([
      dispatchBookingCreated(bookingId),
      pushBookingToCalendars(bookingId),
      // Nota opcional do cliente + notificação para o trainer.
      // Best effort: se falhar, a marcação fica na mesma (a função
      // já trata os próprios erros internamente).
      note ? persistClientBookingNote(bookingId, note) : Promise.resolve(),
    ]);

    // Verifica o status final para a UI mostrar mensagem correcta
    const supabase = await createClient();
    const { data: b } = await supabase
      .from("bookings")
      .select("status")
      .eq("id", bookingId)
      .single();

    await sideEffects;

    // Auditoria: marcação criada pelo PRÓPRIO cliente (actor = auth.uid()).
    await logAudit("booking_create_client", {
      targetTable: "bookings",
      targetId: bookingId,
      payload: { trainerId, sessionType, durationMin },
    });

    const pending = (b as any)?.status === "booked";
    await setFlash(pending ? "Marcação criada — a aguardar aprovação" : "Marcação confirmada");
    revalidateBookingViews();
    return { ok: true, pending };
  } catch (err) {
    logError("bookAction", err);
    const friendly = clientBookingRpcError(err);
    await setFlash(friendly ?? "Não foi possível marcar", "error");
    return { error: friendly ?? "Não foi possível marcar. Tenta novamente." };
  }
}

export async function rescheduleAction({
  oldBookingId,
  startsAtIso,
  note,
}: {
  oldBookingId: string;
  startsAtIso: string;
  /** Ignored for older clients: scheduling length is resolved server-side. */
  durationMin?: number;
  /** Nota opcional do cliente para o trainer (ligada à NOVA marcação). */
  note?: string;
}): Promise<{ ok?: true; error?: string; pending?: boolean }> {
  const blocked = await pendingApprovalBlock();
  if (blocked) {
    await setFlash(blocked, "error");
    return { error: blocked };
  }
  const supabase = await createClient();
  // Ownership and private interval are resolved on the server, never from browser data.
  const context = await getClientBookingContext({ bookingId: oldBookingId });
  if (!context) {
    const message = "Não foi possível encontrar uma sessão disponível para reagendar.";
    await setFlash(message, "error");
    return { error: message };
  }
  const fromStartsAt = context.startsAt;
  const fromEndsAt = context.endsAt;
  const durationMin = context.durationMin;
  {
    const ob = { trainer_id: context.trainerId };
    const noticeErr = ob
      ? await bookingNoticeError((ob as any).trainer_id, startsAtIso)
      : null;
    if (noticeErr) {
      await setFlash(noticeErr, "error");
      return { error: noticeErr };
    }
    // Janela de reagendamento: bloqueia se a sessão ANTIGA está demasiado
    // próxima (espelha o RPC 0148). Defesa server-side — não depende da UI.
    const cutoffErr = ob && fromStartsAt
      ? await rescheduleCutoffError((ob as any).trainer_id, fromStartsAt)
      : null;
    if (cutoffErr) {
      await setFlash(cutoffErr, "error");
      return { error: cutoffErr };
    }
  }
  // RPC atómica (0143): reagendamento IN-PLACE — muda só o horário e
  // preserva a mesma marcação (incluindo o par duo). Devolve o MESMO id.
  const { data: newId, error } = await (supabase as any).rpc("reschedule_booking", {
    p_old_booking_id: oldBookingId,
    p_starts_at: new Date(startsAtIso).toISOString(),
    p_duration_min: durationMin,
  });
  if (error) {
    logError("rescheduleAction", error);
    const friendly = clientBookingRpcError(error);
    await setFlash(
      friendly ?? "Não foi possível reagendar. O horário pode já estar ocupado.",
      "error",
    );
    return {
      error: friendly ?? "Não foi possível reagendar. O horário pode já estar ocupado.",
    };
  }

  // Best effort: emails + calendários. Com o reagendamento IN-PLACE (0143)
  // newId === oldBookingId, por isso a sincronização de calendário externo
  // tem de ser SEQUENCIAL — remover o evento antigo e só depois recriar com
  // o novo horário (o push cria sempre um evento novo). Corrê-los em
  // paralelo no MESMO id era uma corrida (podia apagar o recém-criado).
  const sideEffects = Promise.allSettled([
    dispatchBookingCreated(newId as string),
    (async () => {
      await removeBookingFromCalendars(oldBookingId);
      await pushBookingToCalendars(newId as string);
    })(),
    // Nota opcional do cliente — ligada à marcação reagendada.
    note ? persistClientBookingNote(newId as string, note) : Promise.resolve(),
  ]);

  const { data: b } = await supabase
    .from("bookings")
    .select("status")
    .eq("id", newId as string)
    .single();

  await sideEffects;

  // Auditoria: reagendamento feito pelo PRÓPRIO cliente. In-place (0143):
  // o id não muda; guardamos o horário antigo no payload para o "de → para".
  // actor = auth.uid() + IP.
  await logAudit("booking_reschedule_client", {
    targetTable: "bookings",
    targetId: newId as string,
    payload: { from: oldBookingId, fromStartsAt, fromEndsAt },
  });

  const pending = (b as any)?.status === "booked";
  await setFlash(pending ? "Sessão reagendada — a aguardar aprovação" : "Sessão reagendada");
  revalidateBookingViews();
  return { ok: true, pending };
}

export async function bookRecurringAction({
  trainerId,
  startsAtIso,
  sessionType,
  sessionsCount,
  note,
}: {
  trainerId: string;
  startsAtIso: string;
  /** Ignored for older clients: scheduling length is resolved server-side. */
  durationMin?: number;
  sessionType: SessionType;
  sessionsCount: number;
  /** Nota opcional do cliente — aplicada a TODAS as sessões criadas. */
  note?: string;
}): Promise<{ ok?: true; error?: string; result?: RecurringBookingResult }> {
  try {
    const blocked = await pendingApprovalBlock();
    if (blocked) {
      await setFlash(blocked, "error");
      return { error: blocked };
    }
    const noticeErr = await bookingNoticeError(trainerId, startsAtIso);
    if (noticeErr) {
      await setFlash(noticeErr, "error");
      return { error: noticeErr };
    }
    const durationMin = CLIENT_SESSION_DURATION_MIN;
    const result = await createRecurringBooking({
      trainerId,
      startsAt: new Date(startsAtIso),
      durationMin,
      sessionsCount,
      sessionType,
    });

    // PARCIAL: a RPC marca as semanas livres e devolve as restantes em
    // `conflicts`. Disparamos side-effects (email/calendário) só para as
    // marcações criadas — em PARALELO (um único batch). Se houver nota,
    // anexa-a a CADA marcação (mesmo conteúdo); o trainer recebe UMA
    // notificação por sessão (paridade com o caminho single-shot).
    if (result.booking_ids.length > 0) {
      const tasks: Promise<unknown>[] = [
        // UM único email para toda a série (poupa quota Resend) — lista
        // todas as datas/horas escolhidas, em vez de 1 email por sessão.
        dispatchRecurringBookingCreated(result.booking_ids),
        // Calendário continua por sessão (eventos individuais).
        ...result.booking_ids.map((id) => pushBookingToCalendars(id)),
      ];
      if (note && note.trim()) {
        // Nota guardada em TODAS as sessões + UMA só notificação/email.
        tasks.push(persistClientSeriesNote(result.booking_ids, note));
      }
      await Promise.allSettled(tasks);

      // Auditoria: série marcada pelo próprio cliente. Um único evento
      // (target = 1ª marcação) com a contagem no payload, para não encher
      // o registo com uma linha por sessão.
      await logAudit("booking_create_client", {
        targetTable: "bookings",
        targetId: result.booking_ids[0],
        payload: {
          trainerId,
          sessionType,
          durationMin,
          series: true,
          count: result.booking_ids.length,
        },
      });

      revalidateBookingViews();
    }

    // Nenhuma semana disponível → nada marcado (devolvemos os conflitos
    // na mesma para a UI poder sugerir alternativas).
    if (result.booked_count === 0) {
      await setFlash("Nenhuma semana disponível para a série", "error");
      return { error: "Nenhuma semana disponível.", result };
    }

    await setFlash(
      result.conflicts.length > 0
        ? `Marcadas ${result.booked_count} de ${result.requested_count} sessões`
        : `Criadas ${result.booked_count} marcações`,
    );
    return { ok: true, result };
  } catch (err) {
    logError("bookRecurringAction", err);
    const friendly = clientBookingRpcError(err);
    await setFlash(friendly ?? "Não foi possível marcar a série", "error");
    return { error: friendly ?? "Não foi possível marcar a série. Tenta novamente." };
  }
}
