import { AdminChatIcon } from "@/components/admin-chat-icon";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient, getSessionUser, getCurrentProfile } from "@/lib/supabase/server";
import { TopBar } from "@/components/top-bar";
import { BottomNav } from "@/components/bottom-nav";
import { AdminNavItem } from "@/components/admin-nav-item";
import { Toaster } from "@/components/toaster";
import { AppUpdater } from "@/components/app-updater";
import { PushAutoHeal } from "@/components/push-auto-heal";
import { SwNavigator } from "@/components/sw-navigator";
import { ViewportKeyboard } from "@/components/viewport-keyboard";
import { AppHeight } from "@/components/app-height";
import { consumeFlash } from "@/lib/flash";
import { ViewerModeProvider } from "@/components/viewer-mode";
import { getAalInfo, isDeviceTrusted } from "@/lib/mfa";
import { LayoutDashboard, Calendar, Users, CreditCard, BarChart3, Settings, Package, NotebookPen, CircleCheck, Megaphone, Store, Medal, Trophy } from "lucide-react";

import type { Metadata } from "next";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // PERF: getSessionUser/getCurrentProfile sao cached por request, leem
  // apenas cookie (sem round-trip ao auth server). Middleware ja validou.
  const user = await getSessionUser();
  if (!user) redirect("/");

  const supabase = await createClient();

  // se esta na pagina de notificacoes, marca tudo como lido ANTES de contar
  const path = (await headers()).get("x-pathname") ?? "";
  if (path.startsWith("/admin/notificacoes")) {
    await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("read_at", null);
  }

  // PERF (QW-9 audit jun/2026): query de notificações removida — ver
  // app/app/layout.tsx para o racional. NotificationBell auto-popula.
  const profile = await getCurrentProfile();

  // 0120: lockout total (ban / conta apagada). Gate por-request → uma
  // sessão de staff bloqueada cai aqui no próximo request. Corre ANTES
  // do gate de 2FA — uma conta bloqueada nem chega ao desafio.
  if ((profile as any)?.access_blocked) {
    redirect("/auth/force-logout");
  }

  // viewer = papel só-de-consulta: entra na área de admin (lê tudo), mas
  // todas as escritas são recusadas no backend (RLS/RPCs exigem is_admin()).
  if (
    profile?.role !== "trainer" &&
    profile?.role !== "owner" &&
    (profile?.role as string) !== "viewer"
  ) {
    redirect("/app/dashboard");
  }

  // 2FA gate para o admin: se tem factor verificado e o device ainda
  // não está confiado nem a sessão em AAL2, manda para o desafio.
  // Mantém o path actual em ?next para retornar depois da verificação.
  //
  // PERF (audit #1): este gate corre em CADA navegação e CADA prefetch RSC
  // dos links do admin. Antes chamava listVerifiedFactors() ->
  // mfa.listFactors() -> getUser(), um round-trip ao GoTrue por request.
  // Agora lemos o estado MFA do JWT/cookie localmente (getAalInfo) e só
  // tocamos na BD (isDeviceTrusted) quando é mesmo preciso: o user TEM 2FA
  // mas a sessão ainda não está em AAL2. Sessões já em AAL2 e users sem 2FA
  // não pagam qualquer query.
  const { currentLevel, hasMfa } = await getAalInfo();
  if (hasMfa && currentLevel !== "aal2" && !(await isDeviceTrusted(user.id))) {
    const target = path || "/admin/dashboard";
    redirect(`/login/2fa?next=${encodeURIComponent(target)}`);
  }

  const flash = await consumeFlash();

  // viewer = papel só-de-consulta. Esconde os controlos de escrita na UI
  // (o backend já recusa qualquer escrita; isto é só para a área ficar
  // visualmente só-de-leitura e não haver botões que iam falhar).
  const isViewer = (profile?.role as string) === "viewer";

  return (
    <ViewerModeProvider isViewer={isViewer}>
    <div id="admin-app-shell" className="flex h-[var(--app-height,100dvh)] flex-col overflow-hidden bg-bone-50 dark:bg-ink-900 md:block md:h-auto md:min-h-[100dvh] md:overflow-visible">
      <AppHeight />
      <ViewportKeyboard />
      <TopBar
        right={profile?.role === "owner" || profile?.role === "trainer" ? <AdminChatIcon /> : undefined}
        title="Admin"
        unread={0}
        notifLink="/admin/notificacoes"
        userId={user.id}
        homeHref="/admin/dashboard"
        wide
      />
      <Toaster initial={flash} />
      <SwNavigator />
      <AppUpdater />
      <PushAutoHeal />
      <div className="mx-auto flex w-full min-h-0 max-w-7xl flex-1 overflow-y-auto overflow-x-hidden md:flex-none md:overflow-visible md:gap-6 md:px-4 md:py-6">
        <aside className="hidden md:block md:w-56 md:shrink-0 md:sticky md:top-20 md:self-start md:max-h-[calc(100dvh-6rem)] md:overflow-y-auto">
          <nav className="space-y-1">
            <AdminNavItem href="/admin/dashboard" icon={<LayoutDashboard size={16} />} label="Dashboard" />
            <AdminNavItem href="/admin/agenda" icon={<Calendar size={16} />} label="Agenda" />
            <AdminNavItem href="/admin/clientes" icon={<Users size={16} />} label="Clientes" />
            {profile?.role === "owner" && <AdminNavItem href="/admin/o-meu-dia" icon={<CircleCheck size={16} />} label="O meu dia" />}
            <AdminNavItem href="/admin/pagamentos" icon={<CreditCard size={16} />} label="Pagamentos" />
            <AdminNavItem href="/admin/packs" icon={<Package size={16} />} label="Packs" />
            <AdminNavItem href="/admin/notas" icon={<NotebookPen size={16} />} label="Notas" />
            <AdminNavItem href="/admin/relatorios" icon={<BarChart3 size={16} />} label="Relatórios" />
            <AdminNavItem href="/admin/leaderboard" icon={<Trophy size={16} />} label="Ranking" />
            <AdminNavItem href="/admin/recordes" icon={<Medal size={16} />} label="Recordes" />
            <AdminNavItem href="/admin/anunciar" icon={<Megaphone size={16} />} label="Anunciar vaga" />
            <AdminNavItem href="/admin/loja" icon={<Store size={16} />} label="Loja" />
            <AdminNavItem href="/admin/premios" icon={<Trophy size={16} />} label="Prémios" />
            <AdminNavItem href="/admin/definicoes" icon={<Settings size={16} />} label="Definições" />
          </nav>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-5 pb-6 md:px-0 md:py-0 md:pb-6">{children}</main>
      </div>
      <BottomNav variant="admin" personal={profile?.role === "owner"} />
    </div>
    </ViewerModeProvider>
  );
}
