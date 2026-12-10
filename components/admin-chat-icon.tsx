"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";


export function AdminChatIcon() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;
    let pending = false;
    const controller=new AbortController();
    async function refresh() {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const response=await fetch("/api/chat/unread",{credentials:"same-origin",cache:"no-store",signal:controller.signal});
        if(!response.ok)return;
        const data=await response.json();const count=typeof data.unread==="number"?data.unread:null;
        if (active && count !== null) setUnread(count);
      } catch {
        // Retém o último total se a ligação falhar.
      } finally {
        pending = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("leap:chat-update",refresh);
    return () => {
      active = false;controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("leap:chat-update",refresh);
    };
  }, [pathname]);

  return (
    <Link href="/admin/mensagens"
      aria-label={unread ? `Mensagens, ${unread} por ler` : "Mensagens"}
      className="relative rounded-md p-2 text-ink-500 hover:bg-ink-900/5 dark:text-bone-100 dark:hover:bg-white/10">
      <MessageCircle size={18} aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true" className="absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-gold-400 px-0.5 text-[9px] font-bold leading-none text-black">{unread > 9 ? "9+" : unread}</span>}
    </Link>
  );
}
