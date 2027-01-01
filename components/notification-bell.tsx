"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { unreadBadgeCount } from "@/lib/notifications-config";

// PERF: realtime channel ja apanha eventos quase instantaneamente.
// Polling e so um fallback para casos em que o canal falha (free tier,
// rede instavel, etc.). Q3: subimos 30s -> 120s — realtime + o refresh
// no visibilitychange ja cobrem o essencial; isto corta ~4x as queries
// em idle por pagina aberta, sem perda real de UX.
const chatEvents = new Set(["chat_message", "group_chat_message", "booking_rescheduled", "booking_change_requested"]);
const POLL_MS = 120000;

export function NotificationBell({
  userId,
  initialUnread,
  notifLink,
}: {
  userId: string;
  initialUnread: number;
  notifLink: string;
}) {
  // O zero inicial do layout é apenas um placeholder. Nunca o enviar ao
  // iPhone antes de carregar a contagem real da sessão.
  const [unread, setUnread] = useState(initialUnread);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    let disposed = false;
    let version = 0;
    let timer: number | undefined;

    async function refresh() {
      const current = ++version;
      const count = await unreadBadgeCount(supabase, userId);
      if (disposed || current !== version || count === undefined ||
          document.visibilityState !== "visible") return;
      setUnread(count);
      try {
        if (!navigator.setAppBadge) return;
        if (!count && navigator.clearAppBadge) await navigator.clearAppBadge();
        else await navigator.setAppBadge(count);
      } catch { /* O sino continua disponível sem emblemas. */ }
    }

    // Uma leitura em lote pode produzir vários eventos. Recontar uma vez
    // evita duplicações entre o push e o realtime e respeita a poda a 10.
    function schedule() {
      if (disposed || document.visibilityState !== "visible") return;
      ++version;
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 100);
    }
    function onWorkerMessage(event: MessageEvent) {
      if (event.data?.type === "notifications-update") schedule();
    }
    function onLogout() {
      disposed = true;
      window.clearTimeout(timer);
    }
    function onChange(payload: { new: { type?: string } }) {
      if (chatEvents.has(payload.new?.type ?? "")) window.dispatchEvent(new Event("leap:chat-update"));
      schedule();
    }

    if (document.visibilityState === "visible") void refresh();
    const filter = { schema: "public", table: "notifications", filter: `user_id=eq.${userId}` };
    const channel = supabase
      .channel(`notif-${userId}`)
      .on("postgres_changes", { ...filter, event: "INSERT" }, onChange)
      .on("postgres_changes", { ...filter, event: "UPDATE" }, onChange)
      .on("postgres_changes", { ...filter, event: "DELETE" }, schedule)
      .subscribe();

    const interval = window.setInterval(schedule, POLL_MS);
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("online", schedule);
    window.addEventListener("leap:notifications-update", schedule);
    window.addEventListener("leap:logout", onLogout);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);

    return () => {
      onLogout();
      supabase.removeChannel(channel);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("online", schedule);
      window.removeEventListener("leap:notifications-update", schedule);
      window.removeEventListener("leap:logout", onLogout);
      navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
    };
  }, [userId]);

  return (
    <Link
      href={notifLink}
      prefetch={false}
      className="relative rounded-md p-2 text-ink-500 hover:bg-ink-900/5 dark:text-bone-100 dark:hover:bg-white/10"
      aria-label="Notificações"
      >
      <Bell size={18} />
      {unread > 0 && (
        <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-gold-400 text-[10px] font-bold text-ink-900">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}
