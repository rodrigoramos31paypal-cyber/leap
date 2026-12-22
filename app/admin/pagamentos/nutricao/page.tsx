import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { requireOwner } from "@/lib/authz";
import { createAdminClient } from "@/lib/supabase/server";
import { eur } from "@/lib/utils";
import { OrderCard } from "./order-card";

const base = "/admin/pagamentos/nutricao";
const tabs = [
  { key: "pendentes", label: "Pendentes", states: ["pending"] },
  { key: "confirmados", label: "Confirmados", states: ["confirmed"] },
  { key: "outros", label: "Outros", states: ["rejected", "cancelled"] },
];
type Totals = { received: number; fees: number; missing: number; active: number };

export default async function NutritionPayments({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; report?: string }> }) {
  await requireOwner();
  const search = await searchParams;
  const report = search.report === "stripe";
  const tab = tabs.find(item => item.key === search.tab) ?? tabs[report ? 1 : 0];
  const size = 15;
  const page = Math.max(1, Math.min(100000, Math.floor(Number(search.page)) || 1));
  const from = (page - 1) * size;
  const db = createAdminClient() as any;
  const orders = db.from("nutrition_orders")
      .select("id,reference,payment_method,status,amount_cents,created_at,expires_at,stripe_method,stripe_fee_cents,stripe_refunded_cents,client:profiles!client_id(full_name)", { count: "exact" })
      .in("status", tab.states);
  if (report) orders.eq("stripe_mode", "live");
  const [{ data, error, count }, summary] = await Promise.all([
    orders.order("created_at", { ascending: false }).range(from, from + size - 1),
    db.rpc("nutrition_stripe_totals"),
  ]);
  const totals = summary.data as Totals | null;
  const records = (data ?? []) as any[];
  return (
    <div className="mx-auto max-w-xl space-y-4 pb-4">
      <Link href="/admin/pagamentos" className="inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16}/> Pagamentos</Link>
      <h1 className="font-display text-2xl font-bold tracking-tight">{report ? "Relatório da Stripe" : "LEAP+"}</h1>
      {totals && <section className="card space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Stripe · {totals.active} {totals.active === 1 ? "acesso ativo" : "acessos ativos"}</h2>
        <p className="flex justify-between gap-2"><span>Vendas após reembolsos</span><strong>{eur(totals.received)}</strong></p>
        <p className="flex justify-between gap-2"><span>Comissões apuradas</span><span>{eur(totals.fees)}</span></p>
        {totals.missing > 0 ? <p className="text-xs">Há comissões por apurar.</p> :
          <p className="flex justify-between gap-2"><span>Após comissões</span><strong>{eur(totals.received-totals.fees)}</strong></p>}
      </section>}
      <nav className="v2-segment flex gap-1 text-sm">
        {tabs.map(item => <Link key={item.key} href={base + (report ? "?report=stripe&tab=" : "?tab=") + item.key} aria-current={tab === item ? "page" : undefined}
          className={"inline-flex min-h-11 flex-1 items-center justify-center rounded-full " + (tab === item ? "bg-ink-900 text-bone-50 dark:bg-white/10" : "")}>{item.label}</Link>)}
      </nav>
      {error ? <p className="card p-4 text-sm" role="alert">Não foi possível consultar os pagamentos.</p>
        : records.length === 0 && <p className="card p-4 text-sm">Sem pagamentos neste separador.</p>}
      {records.map(order => (
        <OrderCard key={order.id} order={order}/>
      ))}
      <Pagination page={page} pageSize={size} total={count ?? 0} baseHref={base} extraParams={report ? {tab:tab.key,report:"stripe"} : {tab:tab.key}}/>
    </div>
  );
}
