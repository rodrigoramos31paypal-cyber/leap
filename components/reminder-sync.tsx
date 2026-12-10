"use client";

import { useEffect } from "react";
import { backgroundRequest } from "@/lib/background-http";

// In-app reminder: corre UMA vez por sessão de browser. Se criar
// notificações novas (sessões nas próximas 24h), atualiza apenas o
// badge do sino aparecer de imediato. A dedup vive na BD, por isso
// reabrir a app não duplica nada. Render null — sem UI própria.
//
// PERF (QW-4 audit jun/2026): antes corria em CADA mount do layout
// (= cada navegação RSC dentro de /app/*). Agora marca-se no
// sessionStorage e fica suprimido para o resto da sessão de browser.
// O reset acontece quando o user fecha o separador.
const SESSION_FLAG = "leap-reminders-synced";

export function ReminderSync() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (sessionStorage.getItem(SESSION_FLAG) === "1") return;
      sessionStorage.setItem(SESSION_FLAG, "1");
    } catch {
      // sessionStorage indisponível (Safari incognito) — continua a
      // correr em cada mount, comportamento anterior.
    }
    let active = true;
    backgroundRequest<{created:number}>("/api/notifications/sync", {})
      .then(({created}) => {
        if (active && created > 0) window.dispatchEvent(new Event("leap:notifications-update"));
      })
      .catch(() => { try { sessionStorage.removeItem(SESSION_FLAG); } catch {} });
    return () => {
      active = false;
    };
  }, []);
  return null;
}
