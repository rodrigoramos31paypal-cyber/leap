"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  Home,
  Calendar,
  Sun,
  Store,
  User,
  LayoutDashboard,
  Users,
  CreditCard,
  Settings,
  Package,
  CircleCheck,
  BarChart3,
  MoreHorizontal,
  Megaphone,
  Trophy,
  Medal,
  X,
  type LucideIcon,
} from "lucide-react";

// H4: usar `LucideIcon` em vez de `React.ComponentType<{ size?: number }>`
// — o tipo dos icons lucide-react inclui propTypes que não casam com
// um ComponentType genérico, causando TS2322 cascaded em todos os usos.
type Item = { href: string; label: string; icon: LucideIcon };

const clientItems: Item[] = [
  { href: "/app/dashboard", label: "Início", icon: Home },
  { href: "/app/agenda", label: "Agenda", icon: Calendar },
  { href: "/app/o-meu-dia", label: "O meu dia", icon: Sun },
  { href: "/app/loja", label: "Loja", icon: Store },
  { href: "/app/perfil", label: "Perfil", icon: User },
];

// As 4 mais frequentes ficam na barra; o resto fica no overflow "Mais".
// O meu dia is private to the owner; existing staff navigation remains available.
const adminItems: Item[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/agenda", label: "Agenda", icon: Calendar },
  { href: "/admin/clientes", label: "Clientes", icon: Users },
  { href: "/admin/definicoes", label: "Defin.", icon: Settings },
];

const adminOverflow: Item[] = [
  { href: "/admin/pagamentos", label: "Pagamentos", icon: CreditCard },
  { href: "/admin/packs", label: "Packs", icon: Package },
  { href: "/admin/definicoes", label: "Definições", icon: Settings },
  { href: "/admin/relatorios", label: "Relatórios", icon: BarChart3 },
  { href: "/admin/leaderboard", label: "Ranking", icon: Trophy },
  { href: "/admin/recordes", label: "Recordes", icon: Medal },
  { href: "/admin/loja", label: "Loja", icon: Store },
  { href: "/admin/premios", label: "Prémios", icon: Trophy },
  { href: "/admin/anunciar", label: "Vaga", icon: Megaphone },
];

export function BottomNav({ variant, invite, personal = false }: { invite?:string; variant: "client" | "admin"; personal?: boolean }) {
  const path = usePathname();
  const [unseen,setUnseen]=useState<string>();
  useEffect(()=>{
    if(!invite||variant!=="client")return;
    const key="leap:day-invite:v1:"+invite;
    try{
      if(path?.startsWith("/app/o-meu-dia"))localStorage.setItem(key,"1");
      setUnseen(localStorage.getItem(key)?undefined:invite);
    }catch{setUnseen(undefined);}
  },[path,invite,variant]);
  const items = variant === "client" ? clientItems : personal ? adminItems.map(it => it.href === "/admin/definicoes" ? {href:"/admin/o-meu-dia",label:"O meu dia",icon:CircleCheck} : it) : adminItems;
  const [moreOpen, setMoreOpen] = useState(false);
  // Tap na nav "Agenda" quando JÁ se está na Agenda → popover com
  // Dia / Semana / Mês. (Antes era long-press, que disparava selecção
  // de texto acidental no telemóvel.)
  const [viewMenuOpen, setViewMenuOpen] = useState(false);

  function onAgendaClick(e: React.MouseEvent) {
    // Só intercepta quando já estamos na Agenda: aí o tap abre/fecha o
    // selector de vista em vez de (re)navegar. Fora da Agenda, o Link
    // navega normalmente para /admin/agenda.
    if (path?.startsWith("/admin/agenda")) {
      e.preventDefault();
      setViewMenuOpen((o) => !o);
    }
  }

  // Fecha o overflow / view-menu ao mudar de pagina.
  useEffect(() => {
    setMoreOpen(false);
    setViewMenuOpen(false);
  }, [path]);

  // Permite fechar com ESC.
  useEffect(() => {
    if (!moreOpen && !viewMenuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setViewMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen, viewMenuOpen]);

  const moreActive =
    variant === "admin" && (adminOverflow.some((it) => path?.startsWith(it.href)) || (personal && path?.startsWith("/admin/leap-mais")));

  return (
    <>
      {/* Sheet de overflow para admin - so visivel em mobile */}
      {variant === "admin" && moreOpen && (
        <>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 bg-ink-900/40 backdrop-blur-sm md:hidden"
          />
          <div
            role="dialog"
            aria-label="Mais opções"
            className="safe-bottom fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl border-t border-ink-900/10 bg-white px-4 pt-3 pb-6 shadow-2xl dark:border-white/10 dark:bg-ink-800 md:hidden"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold uppercase tracking-wide text-ink-500">
                Mais
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Fechar"
                className="rounded-md p-1.5 text-ink-500 hover:bg-ink-900/5 dark:text-bone-100 dark:hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>
            <ul className="grid grid-cols-3 gap-1">
              {[...adminOverflow,...(personal?[{href:"/admin/leap-mais",label:"LEAP+",icon:Trophy}]:[])].map((it) => {
                const active = path?.startsWith(it.href);
                const Icon = it.icon;
                return (
                  <li key={it.href} className="min-w-0 flex-1">
                    <Link
                      href={it.href}
                      onNavigate={() => setMoreOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-md px-2 py-3 text-[11px] font-medium transition",
                        active
                          ? "bg-ink-900/10 text-ink-900 dark:bg-white/10 dark:text-bone-50"
                          : "text-ink-600 hover:bg-ink-900/5 hover:text-ink-900 dark:text-bone-100 dark:hover:bg-white/5 dark:hover:text-bone-50",
                      )}
                    >
                      <Icon size={20} />
                      <span>{it.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}

      {/* PERF: prefetch default (auto) - pre-carrega apenas o shell estatico
          + loading.tsx das rotas vizinhas quando os links entram em viewport.
          Nao definir prefetch={true} (forcaria correr as queries RSC de cada
          vizinho no mount, gastando bateria).
          NOTA (C1): o middleware corre getClaims() TAMBEM nos prefetches. Com
          signing keys ASSIMETRICAS no Supabase, getClaims valida o JWT
          localmente (sem round-trip); em HS256 cada prefetch custa uma chamada
          ao GoTrue. Migrar as keys e o que torna este prefetch barato. */}
      {/* iOS Safari: `position: fixed` + `backdrop-filter` (backdrop-blur) é um
          bug conhecido do WebKit — a barra "descola" e flutua a meio do ecrã
          durante o scroll com inércia, em vez de ficar colada em baixo. Por
          isso usamos um fundo OPACO (sem backdrop-blur) aqui. */}
      <nav id="app-bottom-nav" className="safe-bottom z-40 shrink-0 border-t border-ink-900/10 bg-white dark:border-white/10 dark:bg-ink-900 md:hidden">
        <ul className="mx-auto flex max-w-md items-stretch justify-around px-2 py-1.5">
          {items.map((it) => {
            const isClientDay = it.href === "/app/o-meu-dia";
            const active = path?.startsWith(it.href) || (isClientDay && path === "/app/historico");
            const Icon = it.icon;
            const isAdminAgenda =
              variant === "admin" && it.href === "/admin/agenda";
            return (
              <li key={it.href} className="min-w-0 flex-1">
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  // Tap no item "Agenda" do admin nav: se já estamos na
                  // Agenda, abre o selector Dia/Semana/Mês; caso contrário
                  // navega para /admin/agenda (vista por defeito).
                  onClick={isAdminAgenda ? onAgendaClick : undefined}
                  aria-haspopup={isAdminAgenda ? "menu" : undefined}
                  aria-expanded={isAdminAgenda ? viewMenuOpen : undefined}
                  className={cn(
                    "flex w-full min-w-0 flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-[10px] font-medium transition",
                    isClientDay && !active && invite && unseen===invite && "leap-invite",
                    active && isClientDay
                      ? "bg-gold-400/10 text-gold-700 dark:bg-gold-400/10 dark:text-gold-300"
                      : active
                      ? "bg-ink-900/10 text-ink-900 dark:bg-white/10 dark:text-bone-50"
                      : "text-ink-500 hover:bg-ink-900/5 hover:text-ink-900 dark:text-bone-100/70 dark:hover:bg-white/5 dark:hover:text-bone-50",
                  )}
                  style={
                    isAdminAgenda
                      ? { touchAction: "manipulation", userSelect: "none" }
                      : undefined
                  }
                >
                  <Icon size={20} />
                  {isClientDay&&invite&&unseen===invite&&!active&&<span className="sr-only">Novidade · </span>}
                  <span>{it.label}</span>
                </Link>
              </li>
            );
          })}
          {variant === "admin" && (
            <li className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                aria-expanded={moreOpen}
                aria-label="Mais opções"
                className={cn(
                  "flex w-full min-w-0 flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-[10px] font-medium transition",
                  moreActive || moreOpen
                    ? "bg-ink-900/10 text-ink-900 dark:bg-white/10 dark:text-bone-50"
                    : "text-ink-500 hover:bg-ink-900/5 hover:text-ink-900 dark:text-bone-100/70 dark:hover:bg-white/5 dark:hover:text-bone-50",
                )}
              >
                <MoreHorizontal size={20} />
                <span>Mais</span>
              </button>
            </li>
          )}
        </ul>
      </nav>

      {/* View-switcher popover (Agenda · long-press) — só admin, mobile. */}
      {variant === "admin" && viewMenuOpen && (
        <>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => setViewMenuOpen(false)}
            className="fixed inset-0 z-40 bg-ink-900/40 backdrop-blur-sm md:hidden"
          />
          <div
            role="menu"
            aria-label="Vista da Agenda"
            className="safe-bottom fixed bottom-[68px] left-1/2 z-50 w-[200px] -translate-x-1/2 overflow-hidden rounded-xl border border-ink-900/10 bg-white shadow-2xl dark:border-white/10 dark:bg-ink-800 md:hidden"
          >
            <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-ink-500">
              Vista da Agenda
            </div>
            {(["day", "week", "month"] as const).map((v) => (
              <Link
                key={v}
                href={`/admin/agenda?view=${v}`}
                onClick={() => setViewMenuOpen(false)}
                className="block px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-ink-900/5 dark:text-bone-100 dark:hover:bg-white/5"
              >
                {v === "day" ? "Dia" : v === "week" ? "Semana" : "Mês"}
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
