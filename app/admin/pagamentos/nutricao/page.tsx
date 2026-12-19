import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { requireOwner } from "@/lib/authz";
import { createAdminClient } from "@/lib/supabase/server";
import { eur, formatDateTime } from "@/lib/utils";
import { decideNutritionOrder } from "./actions";

const base = "/admin/pagamentos/nutricao";
const tabs = [
  { key: "pendentes", label: "Pendentes", states: ["pending"] },
  { key: "confirmados", label: "Confirmados", states: ["confirmed"] },
  { key: "outros", label: "Outros", states: ["rejected", "cancelled"] },
];
type Order = {
  id: string;
  reference: string;
  status: "confirmed" | "pending" | "rejected" | "cancelled";
  amount_cents: number;
  payment_method: "manual_mbway" | "manual_revolut" | null;
  stripe_method: string | null;
  stripe_fee_cents: number | null;
  stripe_refunded_cents: number;
  created_at: string;
  expires_at: string | null;
  client: { full_name: string } | null;
};

const methods = new Map([["mb_way","MB WAY"],["revolut_pay","Revolut Pay"],["card","Cartão"],["apple_pay","Apple Pay"],["google_pay","Google Pay"]]);
type Totals = { received: number; fees: number; missing: number; active: number };

export default async function NutritionPayments({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  await requireOwner();
  const search = await searchParams;
  const tab = tabs.find(item => item.key === search.tab) ?? tabs[0];
  const size = 15;
  const page = Math.max(1, Math.min(100000, Math.floor(Number(search.page)) || 1));
  const from = (page - 1) * size;
  const db = createAdminClient() as any;
  const [{ data, error, count }, summary] = await Promise.all([
    db.from("nutrition_orders")
      .select("id,reference,payment_method,status,amount_cents,created_at,expires_at,stripe_method,stripe_fee_cents,stripe_refunded_cents,client:profiles!client_id(full_name)", { count: "exact" })
      .in("status", tab.states).order("created_at", { ascending: false }).range(from, from + size - 1),
    db.rpc("nutrition_stripe_totals"),
  ]);
  const totals = summary.data as Totals | null;
  const records = (data ?? []) as Order[];
  return (
    <div className="mx-auto max-w-xl space-y-4 pb-4">
      <Link href="/admin/pagamentos" className="inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16}/> Pagamentos</Link>
      <h1 className="font-display text-2xl font-bold tracking-tight">LEAP+</h1>
      {totals && <section className="card space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Stripe · {totals.active} {totals.active === 1 ? "acesso ativo" : "acessos ativos"}</h2>
        <p className="flex justify-between gap-2"><span>Vendas após reembolsos</span><strong>{eur(totals.received)}</strong></p>
        <p className="flex justify-between gap-2"><span>Comissões apuradas</span><span>{eur(totals.fees)}</span></p>
        {totals.missing > 0 ? <p className="text-xs">Há comissões por apurar.</p> :
          <p className="flex justify-between gap-2"><span>Após comissões</span><strong>{eur(totals.received-totals.fees)}</strong></p>}
      </section>}
      <nav className="v2-segment flex gap-1 text-sm">
        {tabs.map(item => <Link key={item.key} href={base + "?tab=" + item.key} aria-current={tab === item ? "page" : undefined}
          className={"inline-flex min-h-11 flex-1 items-center justify-center rounded-full " + (tab === item ? "bg-ink-900 text-bone-50 dark:bg-white/10" : "")}>{item.label}</Link>)}
      </nav>
      {error ? <p className="card p-4 text-sm" role="alert">Não foi possível consultar os pagamentos.</p>
        : records.length === 0 && <p className="card p-4 text-sm">Sem pagamentos neste separador.</p>}
      {records.map(order => (
        <section key={order.id} className="card space-y-2 p-4">
          <div className="flex items-start justify-between gap-3"><strong>{order.client?.full_name || "Conta removida"}</strong><strong className="shrink-0">{eur(order.amount_cents)}</strong></div>
          <p className="text-sm">{order.payment_method === null ? "Stripe · " + (methods.get(order.stripe_method ?? "") ?? "Online") : order.payment_method === "manual_revolut" ? "Revolut" : "MB WAY"} · {formatDateTime(order.created_at)}</p>
          <code className="text-sm">{order.reference}</code>
          {order.payment_method === null && order.status === "pending" && <p className="text-sm">Confirmação automática pela Stripe</p>}
          {order.payment_method === null && order.stripe_fee_cents !== null && <p className="text-sm">Comissão · {eur(order.stripe_fee_cents)}</p>}
          {order.stripe_refunded_cents > 0 && <p className="text-sm">Reembolsado · {eur(order.stripe_refunded_cents)}</p>}
          {order.status === "pending" && order.payment_method !== null && order.client && (
            <form action={decideNutritionOrder} className="space-y-2">
              <input type="hidden" name="order" value={order.id}/>
              <p className="text-xs">Confirma a referência e o montante recebido antes de ativar os 12 meses.</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn-gold min-h-11 text-sm" name="decision" value="confirm">Confirmar pagamento</button>
                <button className="btn-outline min-h-11 text-sm" name="decision" value="reject">Rejeitar</button>
              </div>
            </form>
          )}
          {order.status === "confirmed" && order.expires_at && (
            <>
              <p className="text-sm">Fim do acesso · {formatDateTime(order.expires_at)}</p>
              {order.client && new Date(order.expires_at).getTime() > Date.now() && (
                <details className="text-sm">
                  <summary className="py-2">Cancelar acesso</summary>
                  <form action={decideNutritionOrder} className="space-y-2">
                    <input type="hidden" name="order" value={order.id}/>
                    <p>O acesso termina de imediato. Qualquer reembolso terá de ser feito manualmente.</p>
                    <button className="btn-outline min-h-11 text-red-600" name="decision" value="cancel">Confirmar cancelamento</button>
                  </form>
                </details>
              )}
            </>
          )}
          {order.status === "rejected" && <p className="text-sm">{order.payment_method === null ? "Pagamento não concluído" : "Pedido rejeitado"}</p>}
          {order.status === "cancelled" && <p className="text-sm">Acesso cancelado</p>}
        </section>
      ))}
      <Pagination page={page} pageSize={size} total={count ?? 0} baseHref={base} extraParams={{ tab: tab.key }}/>
    </div>
  );
}
