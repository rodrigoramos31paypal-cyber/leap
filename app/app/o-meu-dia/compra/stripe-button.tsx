"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { startNutritionStripe } from "../purchase";

export function StripeButton({ resume = false }: { resume?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    const back = () => { lock.current = false; setBusy(false); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  async function pay() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await startNutritionStripe();
      if ("url" in result) {
        window.location.assign(result.url);
        return;
      }
      setError(result.error);
    } catch {
      setError("A ligação falhou. Atualiza a página para confirmar o estado do pedido.");
    }
    lock.current = false;
    setBusy(false);
  }
  return <div className="space-y-2">
    <button type="button" className="btn-gold flex min-h-12 w-full items-center justify-center gap-2" onClick={pay} disabled={busy}>
      <LockKeyhole size={16}/>{busy ? "A abrir o pagamento…" : resume ? "Retomar pagamento" : "Pagar com a Stripe"}
    </button>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
  </div>;
}

// The return URL is just a hint to refresh. Only the server can grant access.
export function AwaitConfirmation() {
  const router = useRouter();
  useEffect(() => {
    const timers = [1800, 4200, 8500, 16000, 30000].map(delay =>
      window.setTimeout(() => { if (!document.hidden) router.refresh(); }, delay));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [router]);
  return <button type="button" className="btn-outline min-h-11 w-full" onClick={() => router.refresh()}>Atualizar estado</button>;
}
