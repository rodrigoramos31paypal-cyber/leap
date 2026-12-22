import {remindChanges} from "@/lib/change-requests";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendEmail, emailTemplates, emailEnabled } from "@/lib/email";
import { emailAllowed } from "@/lib/notifications-config";
import { formatDateTime } from "@/lib/utils";
import { verifyBearer } from "@/lib/secrets";
import { dispatchProspectEmails } from "@/lib/prospect-email";
import { dispatchGiftVoucherEmails } from "@/lib/pack-gift-voucher-email";
import { logError } from "@/lib/errors";

// ════════════════════════════════════════════════════════════════
// Cron · lembretes de sessão 24h antes — EMAIL + IN-APP/PUSH.
//
// Disparado por um scheduler externo (cron-job.org) ou Vercel Cron,
// com header `Authorization: Bearer ${CRON_SECRET}`.
//
// IDEMPOTENTE por canal: cada envio "reclama" uma linha em
// booking_reminders (channel='email' ou 'in_app'). Corre a qualquer
// cadência sem duplicar. Os dois canais são INDEPENDENTES — o email
// pode estar desactivado e o in-app/push continua a sair.
//
// Push: o webhook de Supabase em notifications INSERT dispara o push
// web automaticamente (ver /api/push/dispatch). Por isso o canal
// 'in_app' aqui implica também 'push' sem código extra.
// ════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  // QW-6: constant-time bearer check via helper partilhado.
  if (!verifyBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // Email é opcional. Se estiver desactivado, continuamos com in-app/push.
  await remindChanges().catch(()=>logError("remindChanges",new Error("Reminder failed")));
  const emailOn = emailEnabled();

  const supabase = createAdminClient();
  // Retry only emails explicitly requested by staff, even when there are no sessions due.
  await Promise.all([
    dispatchProspectEmails().catch(() => {}),
    dispatchGiftVoucherEmails().catch(() => {}),
  ]);
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const { data: bookings, error } = await supabase
    .from("bookings")
    .select("id, starts_at, session_type, client_id, partner_client_id, partner2_client_id, trainer_id")
    .in("status", ["booked", "confirmed"])
    .gt("starts_at", now.toISOString())
    .lte("starts_at", in24h.toISOString());

  // B5 (audit jul/2026): não devolver a mensagem crua do Postgres (nomes de
  // colunas/constraints). Logamos server-side e devolvemos erro genérico.
  if (error) {
    logError("cron/reminders", error);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
  if (!bookings || bookings.length === 0) {
    return NextResponse.json({ ok: true, processed: 0, emailSent: 0, inAppSent: 0 });
  }

  const participants = (b: any) => Array.from(new Set<string>(
    [b.client_id,b.partner_client_id,b.partner2_client_id].filter(Boolean)
  ));
  const clientIds = Array.from(new Set(bookings.flatMap(participants)));
  const trainerIds = Array.from(new Set(bookings.map((b: any) => b.trainer_id)));
  const SENTINEL = "00000000-0000-0000-0000-000000000000";

  const [{ data: clientProfiles }, { data: trainers }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").in("id", clientIds.length ? clientIds : [SENTINEL]),
    supabase.from("trainers").select("id, profile_id").in("id", trainerIds.length ? trainerIds : [SENTINEL]),
  ]);

  const trainerProfileIds = Array.from(
    new Set((trainers ?? []).map((t: any) => t.profile_id).filter(Boolean)),
  );
  const { data: trainerProfiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", trainerProfileIds.length ? trainerProfileIds : [SENTINEL]);

  const clientMap = new Map((clientProfiles ?? []).map((p: any) => [p.id, p]));
  const trainerProfMap = new Map((trainerProfiles ?? []).map((p: any) => [p.id, p]));
  const trainerToProfile = new Map((trainers ?? []).map((t: any) => [t.id, t.profile_id]));

  // Toda a equipa (owner + trainer) — para espalhar o EMAIL do lembrete
  // do dia a todos os admins, não só ao trainer da sessão. O in-app/push
  // já é espalhado pelo trigger fanout_staff_notifications (migration 0103).
  const { data: staffProfiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("role", ["owner", "trainer"]);

  // Gating por canal/categoria: o in-app é sempre enviado; o email é
  // filtrado por emailAllowed (cliente→'sessions', treinador→'reminders');
  // o push é filtrado no /api/push/dispatch.

  let emailSent = 0;
  let inAppSent = 0;

  async function release(id: string) {
    logError("reminder/delivery",new Error("Delivery failed"));
    const {error} = await (supabase as any).from("booking_reminders").delete().eq("id",id);
    if(error) logError("reminder/release",error);
  }

  async function claimAndSendEmail(
    bookingId: string,
    recipientId: string,
    to: string | undefined | null,
    category: string,
    tpl: { subject: string; html: string; text?: string },
  ) {
    if (!emailOn || !to) return;
    if (!(await emailAllowed(supabase as any, recipientId, category))) return;
    const { data: claimed, error: claimErr } = await (supabase as any)
      .from("booking_reminders")
      .upsert({ booking_id: bookingId, recipient_id: recipientId, channel: "email" },
        { onConflict: "booking_id,recipient_id,channel", ignoreDuplicates: true })
      .select("id")
      .maybeSingle();
    if (claimErr) { logError("reminder/claim", claimErr); return; }
    if (!claimed) return;
    const res = await sendEmail({ to, ...tpl, timeoutMs: 8000, idempotencyKey: `session-${bookingId}-${recipientId}` });
    if (res.ok) emailSent++;
    else await release(claimed.id);
  }

  async function claimAndPushInApp(
    bookingId: string,
    recipientId: string,
    title: string,
    body: string,
    link: string,
  ) {
    const {data,error} = await (supabase as any).rpc("leap_session_reminder",{
      p_booking:bookingId,p_recipient:recipientId,p_title:title,p_body:body,p_link:link
    });
    if(error) logError("reminder/in-app",error);
    else if(data===true) inAppSent++;
  }

  // Data-calendário LOCAL (Europe/Lisbon) para o `?d=` do deep-link do
  // admin. Usar UTC partia o dia em sessões noturnas. Igual ao padrão das
  // notas de cliente (app/app/agenda/actions.ts).
  const lisbonDate = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Lisbon",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));

  for (const b of bookings as any[]) {
    const when = formatDateTime(b.starts_at);
    const client = clientMap.get(b.client_id);
    const trainerProfileId = trainerToProfile.get(b.trainer_id);
    const trainerProf = trainerProfileId ? trainerProfMap.get(trainerProfileId) : null;

    for (const recipient of participants(b)) {
      const member = clientMap.get(recipient);
      await claimAndSendEmail(b.id,recipient,member?.email,"sessions",
        emailTemplates.sessionReminder({clientName:member?.full_name ?? "atleta",when}));
      await claimAndPushInApp(b.id,recipient,"Leap Fitness Studio",
        `Tens uma sessão a ${when}.`,`/app/sessao/${b.id}`);
    }

    if (trainerProfileId) {
      await claimAndSendEmail(
        b.id,
        trainerProfileId,
        trainerProf?.email,
        "reminders",
        emailTemplates.sessionReminderTrainer({
          trainerName: trainerProf?.full_name ?? "trainer",
          clientName: client?.full_name ?? "cliente",
          when,
        }),
      );
      await claimAndPushInApp(
        b.id,
        trainerProfileId,
        "Leap Fitness Studio",
        `Sessão com ${client?.full_name ?? "cliente"} a ${when}.`,
        // Deep-link: abre a agenda na semana da sessão e auto-abre o
        // popover dessa marcação (padrão lido em /admin/agenda/page.tsx).
        `/admin/agenda?view=week&d=${lisbonDate(b.starts_at)}&booking=${b.id}`,
      );

      // EMAIL do lembrete à restante equipa (owner/admins sem trainer
      // próprio). O in-app/push deles já vem do trigger da migration
      // 0103 ao inserir a notificação do trainer acima — aqui só falta
      // o email. Idempotente: claimAndSendEmail reclama uma linha por
      // destinatário; o trainer (já tratado) é saltado pelo claim.
      for (const s of staffProfiles ?? []) {
        if ((s as any).id === trainerProfileId) continue;
        await claimAndSendEmail(
          b.id,
          (s as any).id,
          (s as any).email,
          "reminders",
          emailTemplates.sessionReminderTrainer({
            trainerName: (s as any).full_name?.split(" ")[0] ?? "equipa",
            clientName: client?.full_name ?? "cliente",
            when,
          }),
        );
      }
    }
  }

  return NextResponse.json({
    ok: true,
    processed: bookings.length,
    emailSent,
    inAppSent,
  });
}
