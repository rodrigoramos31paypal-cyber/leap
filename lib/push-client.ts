"use client";

import { backgroundRequest } from "@/lib/background-http";
const getPushPublicKey = async () => (await backgroundRequest<{key:string|null}>("/api/push/public-key")).key;
const savePushSubscription = (sub:{endpoint:string;p256dh:string;auth:string}) => backgroundRequest<{ok:boolean}>("/api/push/subscribe",sub);

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

// ACH-1 (audit jul/2026): no logout, remove a subscrição de push do BROWSER
// (o servidor já apaga a linha na BD em /auth/logout). Sem isto, o browser de
// um dispositivo partilhado ficava com uma subscrição órfã pendurada. Best-
// effort e nunca lança — o logout não pode ficar preso por causa do push.
export async function unsubscribePush(): Promise<string | undefined> {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await sub.unsubscribe().catch(() => false);
      return sub.endpoint;
    }
  } catch {
    // ignora — a linha na BD já foi apagada server-side
  }
}

// Chamado quando o utilizador LIGA o push nas preferências. Ao contrário do
// auto-heal (que reutiliza a subscrição existente), aqui forçamos uma
// subscrição FRESCA: uma subscrição antiga pode ter morrido em silêncio
// (o browser/OS rotam ou expiram a subscrição — comum em iOS PWA passados
// uns dias) e o servidor tê-la-ia apagado no primeiro 410. Sem isto, voltar
// a ligar o push só mexia na flag de preferência e a entrega continuava
// morta — era exactamente o bug do "liguei outra vez e não recebo push".
export async function enablePushForToggle(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return false;
  }
  try {
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (Notification.permission !== "granted") return false;

    const reg = await navigator.serviceWorker.ready;
    const key = await getPushPublicKey();
    if (!key) return false;

    // Descarta a subscrição antiga (possivelmente morta) e cria uma nova,
    // garantindo um endpoint válido no servidor.
    const old = await reg.pushManager.getSubscription();
    if (old) {
      try {
        await old.unsubscribe();
      } catch {
        /* ignora: seguimos para criar uma nova */
      }
    }
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    });
    const json = sub.toJSON();
    const r = await savePushSubscription({
      endpoint: json.endpoint ?? "",
      p256dh: json.keys?.p256dh ?? "",
      auth: json.keys?.auth ?? "",
    });
    return !!r?.ok;
  } catch {
    return false;
  }
}

// Auto-heal (corre a cada abertura da app, via <PushAutoHeal/> no layout).
// Ao contrário do enablePushForToggle, NÃO força uma subscrição nova:
// reutiliza a existente se houver, ou cria uma se o browser/OS a largou
// (ex.: iOS passados uns dias sem abrir a app) e volta a gravá-la no
// servidor — repondo a linha em push_subscriptions que o dispatch possa
// ter apagado após um 410. É a rede de segurança para iOS, onde o evento
// pushsubscriptionchange pode nem sequer disparar.
async function restorePushSubscription(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return false;
  }
  if (Notification.permission !== "granted") return false; // sem prompt aqui
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const key = await getPushPublicKey();
      if (!key) return false;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
    }
    const json = sub.toJSON();
    const r = await savePushSubscription({
      endpoint: json.endpoint ?? "",
      p256dh: json.keys?.p256dh ?? "",
      auth: json.keys?.auth ?? "",
    });
    return !!r?.ok;
  } catch {
    return false;
  }
}

// The layout, activation card and focus event can run together on iOS.
// Share the pending repair to avoid duplicate subscriptions and bound SW readiness.
let healing:Promise<boolean>|null=null;
export function healPushSubscription():Promise<boolean>{
 if(!healing){
  let timer:ReturnType<typeof setTimeout>|undefined;
  healing=Promise.race([restorePushSubscription(),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),12000);})]).finally(()=>{if(timer)clearTimeout(timer);healing=null;});
 }
 return healing;
}
