import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { verifyBookingIcs } from "@/lib/calendar-token";

function toIcsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Converte um instante (UTC) para a hora-de-parede de Europe/Lisbon no
// formato ICS local (YYYYMMDDTHHMMSS, sem Z) — usado com TZID=Europe/Lisbon.
function toLisbonLocalIcs(d: Date) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Lisbon",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(d)) p[part.type] = part.value;
  return `${p.year}${p.month}${p.day}T${p.hour}${p.minute}${p.second}`;
}

// VTIMEZONE Europe/Lisbon (regras UE: WEST = UTC+1 no verão, WET = UTC+0).
// Permite que iOS/Android resolvam DTSTART;TZID=Europe/Lisbon sem
// ambiguidade — corrige sessões a aparecer 1h/1 dia ao lado.
const LISBON_VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Lisbon",
  "X-LIC-LOCATION:Europe/Lisbon",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0000",
  "TZOFFSETTO:+0100",
  "TZNAME:WEST",
  "DTSTART:19700329T010000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0000",
  "TZNAME:WET",
  "DTSTART:19701025T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];


function escapeIcs(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;

  // Dois caminhos de acesso:
  //  (A) Token HMAC na URL (?t=…): o iOS/Calendário busca o .ics SEM
  //      cookies, por isso a página assina o id e mete o token na URL.
  //      O token é a capability → usamos o admin client (sem RLS) para
  //      ler a marcação, sem precisar de sessão.
  //  (B) Sessão (cookie): fluxo normal in-app — valida ownership.
  const token = new URL(req.url).searchParams.get("t");
  const tokenOk = verifyBookingIcs(params.id, token);

  let db: any;
  let user: { id: string } | null = null;
  if (tokenOk) {
    db = createAdminClient();
  } else {
    const supabase = await createClient();
    const auth = await supabase.auth.getUser();
    user = auth.data.user;
    if (!user) return new NextResponse("Unauthorized", { status: 401 });
    db = supabase;
  }

  const { data: booking } = await db
    .from("bookings")
    .select("id, starts_at, ends_at, session_type, status, client_id, trainer_id, profiles:client_id(full_name)")
    .eq("id", params.id)
    .single();

  if (!booking) return new NextResponse("Not found", { status: 404 });

  // No caminho de sessão, valida acesso (cliente próprio ou trainer).
  // No caminho de token, o próprio token já autoriza esta marcação.
  let includeEnd = false;
  if (!tokenOk && user && booking.client_id !== user.id) {
    const { data: trainer } = await db
      .from("trainers")
      .select("id")
      .eq("profile_id", user.id)
      .eq("id", booking.trainer_id)
      .maybeSingle();
    if (!trainer) return new NextResponse("Forbidden", { status: 403 });
    includeEnd = true;
  }

  const start = new Date(booking.starts_at);
  const summary = `LEAP Fitness Studio · Sessão ${booking.session_type}`;
  const description = `Sessão de treino com ${(booking as any).profiles?.full_name ?? "cliente"} · Status: ${booking.status}`;
  const location = "LEAP Fitness Studio";
  const uid = `${booking.id}@leap-fitness.pt`;

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LEAP Fitness Studio//Portal//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...LISBON_VTIMEZONE,
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART;TZID=Europe/Lisbon:${toLisbonLocalIcs(start)}`,
    // Client exports are start-only reminders. The internal appointment
    // interval remains available only to the authenticated trainer.
    ...(includeEnd ? [`DTEND;TZID=Europe/Lisbon:${toLisbonLocalIcs(new Date(booking.ends_at))}`] : []),
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    `LOCATION:${escapeIcs(location)}`,
    `STATUS:${booking.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "TRIGGER:-PT1H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  // Client reminders are not cached so a saved interval cannot be reused
  // by a later client request. Staff retain the existing private cache.
  const isPast = new Date(booking.starts_at).getTime() < Date.now();
  const cacheControl = !includeEnd ? "private, no-store" : isPast
    ? "private, max-age=86400, immutable"
    : "private, max-age=300";

  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // `inline` (não `attachment`): entrega pelo TIPO DE CONTEÚDO ao
      // Calendário (iOS abre logo "Adicionar ao Calendário"; Android abre o
      // Calendário/seletor), em vez de depender do subsistema de DOWNLOAD —
      // que falha em silêncio dentro de uma PWA standalone no iOS. O filename
      // mantém-se para quando o Android/desktop de facto descarrega.
      "Content-Disposition": `inline; filename="leap-session-${booking.id.slice(0, 8)}.ics"`,
      "Cache-Control": cacheControl,
    },
  });
}
