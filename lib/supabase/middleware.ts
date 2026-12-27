import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

// ────────────────────────────────────────────────────────────────
// PERF (CB-2 audit jun/2026): cache do resultado de getClaims() por
// fingerprint do cookie de auth durante 30 s. Sem isto, cada prefetch
// RSC (5+ por página com nav) dispara um getClaims() — e mesmo sendo
// "local" para tokens assimétricos, em HS256 (default) faz round-trip
// ao auth server.
//
// Segurança: o cookie é o input — se mudar (logout, refresh do token
// pelo cookie adapter), a chave de cache muda automaticamente. O TTL
// curto (30 s) é mais um cap defensivo do que necessário.
//
// Estado por instância edge (V8 isolate). Sem partilha entre instâncias
// — está OK porque é só um cache de hot path com TTL minúsculo.
// ────────────────────────────────────────────────────────────────
type ClaimsCacheEntry = { claims: any; expiresAt: number };
const claimsCache = new Map<string, ClaimsCacheEntry>();
const CLAIMS_TTL_MS = 30_000;

function claimsKey(request: NextRequest): string | null {
  const parts: string[] = [];
  for (const c of request.cookies.getAll()) {
    if (c.name.startsWith("sb-") && c.name.includes("auth-token")) {
      parts.push(`${c.name}=${c.value}`);
    }
  }
  if (parts.length === 0) return null;
  return parts.sort().join("|");
}

function pruneClaimsCache(now: number) {
  if (claimsCache.size <= 500) return;
  for (const [k, v] of claimsCache) if (v.expiresAt <= now) claimsCache.delete(k);
}

export async function updateSession(
  request: NextRequest,
  extraRequestHeaders?: Record<string, string>,
) {
  // expose pathname para server components que precisem dele (e.g. layouts).
  // BUG-FIX: tem de ser setado como REQUEST header para `headers()` em server
  // components o ver. Setar em `response.headers` só aparece no browser.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);
  // H2: o nonce CSP é propagado via header para o layout poder lê-lo
  // através de `headers()` e aplicar ao `<script>` inline do SW.
  if (extraRequestHeaders) {
    for (const [k, v] of Object.entries(extraRequestHeaders)) {
      requestHeaders.set(k, v);
    }
  }

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-pathname", request.nextUrl.pathname);

  let rotated = false;
  function redirectWithSession(url: URL) {
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          rotated = true;
          const previousCookies = response.cookies.getAll();
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          requestHeaders.set("cookie", request.cookies.toString());
          response = NextResponse.next({ request: { headers: requestHeaders } });
          response.headers.set("x-pathname", request.nextUrl.pathname);
          response.headers.set("Cache-Control", "private, no-store");
          for (const cookie of previousCookies) response.cookies.set(cookie);
          // H2: re-aplica nonce também aqui — `NextResponse.next` reseta
          // os response headers, portanto temos de re-setar tudo.
          if (extraRequestHeaders?.["x-nonce"]) {
            response.headers.set("x-nonce", extraRequestHeaders["x-nonce"]);
          }
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const path = request.nextUrl.pathname;

  // PERF (C1): rotas públicas autenticadas por segredo/token NO PRÓPRIO
  // handler (CRON_SECRET, assinatura de webhook, token UUID do feed iCal)
  // nunca trazem sessão de utilizador. Saltamos getClaims() por completo —
  // em HS256 cada invocação de cron/webhook/push custava um round-trip ao
  // GoTrue sem qualquer benefício. (Estas rotas já estavam em `isPublic`,
  // por isso o comportamento de auth não muda; só deixamos de pagar a call.)
  if (
    path.startsWith("/api/cron") ||
    path.startsWith("/api/push") ||
    path.startsWith("/api/webhooks") ||
    path.startsWith("/api/calendar/feed") ||
    // Server-to-server: this exact handler validates a private, expiring LEAP proof.
    path === "/api/leap-discount/verify"
  ) {
    return response;
  }

  // PERF (audit #1 + CB-2 jun/2026): verificação de sessão local +
  // memoização por cookie. `getClaims()` valida o JWT em processo (ou
  // faz fallback para getUser em HS256 legacy). O cache por
  // fingerprint do cookie evita N round-trips quando há N prefetches
  // RSC com o mesmo cookie.
  //
  // SEGURANÇA: o cookie é a chave; se for revogado/refrescado, a chave
  // muda automaticamente. TTL de 30 s é um cap defensivo extra.
  //
  // SESSÃO: getClaims() → getSession() → __loadSession() continua a
  // refrescar tokens expirados; o cache não previne o refresh, só
  // evita re-validar a mesma chave dentro do TTL.
  const now = Date.now();
  const key = claimsKey(request);
  let user: any = null;
  if (key) {
    const cached = claimsCache.get(key);
    if (cached && cached.expiresAt > now) {
      user = cached.claims;
    } else {
      const { data: claimsData } = await supabase.auth.getClaims();
      user = claimsData?.claims ?? null;
      if (user && !rotated) {
        // Nunca prolongar a validação para lá da expiração da sessão.
        const expiresAt = Math.min(now + CLAIMS_TTL_MS, Number(user.exp) * 1000);
        if (expiresAt > now) claimsCache.set(key, { claims: user, expiresAt });
        pruneClaimsCache(now);
      }
    }
  } else {
    const { data: claimsData } = await supabase.auth.getClaims();
    user = claimsData?.claims ?? null;
  }

  // Public paths
  const isPublic =
    path === "/" ||
    path.startsWith("/login") ||
    path.startsWith("/registar") ||
    path.startsWith("/recuperar") ||
    path.startsWith("/auth") ||
    path.startsWith("/api/webhooks") ||
    // Cron de lembretes: protegido por CRON_SECRET no próprio route, não
    // por sessão. Sem isto o middleware redirecionava-o para /login.
    path.startsWith("/api/cron") ||
    // Push dispatch (Supabase webhook) — protegido por CRON_SECRET no route.
    path.startsWith("/api/push") ||
    // iCal subscription feeds: autenticados pelo token UUID na URL.
    // iOS Calendar / Google Calendar não enviam cookies de sessão, e
    // o redirect para /login do middleware faz a validação falhar.
    path.startsWith("/api/calendar/feed") ||
    // .ics de UMA marcação ("Adicionar ao calendário"): o iOS busca o
    // ficheiro sem cookies → sem isto era redirecionado para /login. A
    // rota valida um token HMAC na URL (ver lib/calendar-token).
    (path.startsWith("/api/bookings/") && path.endsWith("/ics")) ||
    // Página pública do trainer (/t/<slug>) — indexável e partilhável.
    // Sem isto, utilizadores anónimos eram redirecionados para /login.
    path.startsWith("/t/") ||
    path.startsWith("/manifest.json") ||
    path.startsWith("/sw.js") ||
    path.startsWith("/icons");

  if (!user && !isPublic) {
    // Sem sessão → manda para a LANDING (/), não para o formulário de login.
    // O utilizador vê a página inicial e clica "Entrar" quando quiser. Antes
    // ía direto a /login (ex.: arranque a frio da PWA caía logo no login).
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return redirectWithSession(url);
  }

  // M1 (0141): defesa em profundidade — enforce de role no BOUNDARY do
  // middleware para a área /admin. Os layouts já validam o role, mas uma
  // rota nova sob /admin que se esqueça do gate (ou um RSC payload obtido
  // por prefetch) ficava exposta a qualquer utilizador autenticado. Só
  // corre para paths /admin (tráfego baixo, exclusivamente staff), por
  // isso o custo da query extra é aceitável e NÃO afeta o hot path /app.
  if (user && path.startsWith("/admin")) {
    const sub = (user as any).sub as string | undefined;
    const { data: prof } = sub
      ? await supabase
          .from("profiles")
          .select("role, access_blocked")
          .eq("id", sub)
          .single()
      : { data: null };

    // Conta bloqueada → força logout (rota same-origin, ver force-logout).
    if (!prof) {
      const failure = new NextResponse("Não foi possível validar o perfil. Tenta novamente.", { status: 503, headers: { "Cache-Control": "no-store" } });
      for (const cookie of response.cookies.getAll()) failure.cookies.set(cookie);
      return failure;
    }
    if ((prof as any).access_blocked) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/force-logout";
      url.search = "";
      return redirectWithSession(url);
    }
    // Não-staff a tentar /admin → manda para a app de cliente.
    // 'viewer' (só-consulta) é permitido na área de admin; as escritas são
    // bloqueadas no backend (RLS/RPCs continuam a exigir is_admin()).
    if (prof.role !== "trainer" && prof.role !== "owner" && (prof.role as string) !== "viewer") {
      const url = request.nextUrl.clone();
      url.pathname = "/app/dashboard";
      url.search = "";
      return redirectWithSession(url);
    }
  }

  // PERF: para /app, o role continua a ser enforced no layout
  // (app/app/layout.tsx) para não pagar uma query por prefetch RSC no
  // caminho mais quente da aplicação.

  return response;
}
