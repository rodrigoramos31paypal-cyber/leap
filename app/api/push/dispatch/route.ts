import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendPush, pushConfigured } from "@/lib/push";
import { verifyBearer } from "@/lib/secrets";
import { categoryForType, getChannelPref, unreadBadgeCount } from "@/lib/notifications-config";

// ════════════════════════════════════════════════════════════════
// Web Push dispatch · alvo de um Supabase Database Webhook em
// INSERT na tabela `notifications`. Para cada notificação criada
// (por triggers, RPCs ou crons), envia push a todas as subscrições
// do utilizador. Subscrições expiradas (404/410) são apagadas.
//
// Segurança: header `Authorization: Bearer ${CRON_SECRET}` (configurado
// no próprio webhook). Sem isto, 401.
// ════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  // QW-6: constant-time bearer check via helper partilhado.
  if (!verifyBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!pushConfigured()) {
    return NextResponse.json({ ok: true, skipped: "push_not_configured" });
  }

  let payload: any;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: true, skipped: "no_body" });
  }

  // Supabase webhook envia { type, table, record, old_record, schema }.
  const record = payload?.record ?? payload;
  const userId = record?.user_id;
  if (!userId) return NextResponse.json({ ok: true, skipped: "no_user" });

  const supabase = createAdminClient();

  // Gating de push por categoria. O in-app (a linha em `notifications`)
  // fica sempre; aqui só decidimos se enviamos o PUSH. Fail-open.
  const notifType = record?.type as string | undefined;
  if (notifType) {
    const { data: prof } = await (supabase as any)
      .from("profiles")
      .select(notifType === "announcement" ? "role,approval_status,access_blocked" : "role")
      .eq("id", userId)
      .maybeSingle();
    if (notifType === "announcement" &&
        (prof?.role !== "client" || prof.approval_status !== "approved" || prof.access_blocked)) {
      return NextResponse.json({ ok: true, skipped: "not_eligible" });
    }
    const role = ((prof as any)?.role ?? "client") as "client" | "trainer" | "owner";
    const category = categoryForType(notifType, role);
    const pref = await getChannelPref(supabase, userId, category);
    if (!pref.push) {
      return NextResponse.json({ ok: true, skipped: "push_disabled" });
    }
  }

  const { data: subs } = await (supabase as any)
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (!subs || subs.length === 0) {
    return NextResponse.json({ ok: true, sent: 0 });
  }

  // Reescrita de títulos do PUSH (só o que aparece no ecrã de bloqueio; o
  // título guardado in-app mantém-se). Mapa por título exato → fácil de crescer.
  const TITLE_REWRITE_MAP: Record<string, string> = {
    "Sessão marcada pelo treinador": "Treino marcado 💪",
  };
  const rawTitle = (record.title as string | undefined) || "LEAP Fitness Studio";
  let title = TITLE_REWRITE_MAP[rawTitle] ?? rawTitle;
  if (notifType === "announcement") {
    const id = /^\/app\/comunicados\?aviso=([a-f0-9-]{36})$/i.exec(record.link ?? "")?.[1];
    if (!id) return NextResponse.json({ ok: true, skipped: "invalid_announcement" });
    const now = new Date().toISOString();
    const { data: notice } = await (supabase as any).from("leap_announcements")
      .select("title").eq("id", id).eq("active", true)
      .lte("published_at", now).gt("expires_at", now).maybeSingle();
    if (!notice) return NextResponse.json({ ok: true, skipped: "unavailable_announcement" });
    title = notice.title;
  }

  const notif = {
    badgeCount: await unreadBadgeCount(supabase, userId),
    title,
    body: record.body || "",
    url: record.link || "/",
    // id da notificação in-app → o service worker usa-o no clique para a
    // marcar como lida (/api/notifications/read), mantendo push e in-app
    // sincronizados.
    id: record.id as string | undefined,
  };

  // B4 (audit jul/2026): envia a todas as subscrições do utilizador EM
  // PARALELO (um utilizador costuma ter 1-3 dispositivos). Antes era um loop
  // sequencial com um await de rede por subscrição. Subscrições expiradas
  // (410/404) são apagadas.
  const results = await Promise.all(
    (subs as any[]).map(async (s) => {
      const r = await sendPush(s, notif);
      if (r.gone) {
        await (supabase as any).from("push_subscriptions").delete().eq("id", s.id);
      }
      return r.ok;
    }),
  );
  const sent = results.filter(Boolean).length;

  return NextResponse.json({ ok: true, sent });
}
