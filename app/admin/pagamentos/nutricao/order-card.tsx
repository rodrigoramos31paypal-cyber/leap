import { eur, formatDateTime } from "@/lib/utils";
import { decideNutritionOrder, manageLeapSale } from "./actions";

type Order = {
  id: string;
  reference: string;
  status: "confirmed" | "pending" | "rejected" | "cancelled";
  amount_cents: number;
  payment_method: "manual_mbway" | "manual_revolut" | "manual_cash" | "complimentary" | null;
  archived?: boolean;
  stripe_method: string | null;
  stripe_fee_cents: number | null;
  stripe_refunded_cents: number;
  created_at: string;
  expires_at: string | null;
  client: { full_name: string } | null;
};

const methods = new Map([["mb_way","MB WAY"],["revolut_pay","Revolut Pay"],["card","Cartão"],["apple_pay","Apple Pay"],["google_pay","Google Pay"]]);
export function OrderCard({order}:{order:Order}) {
  return <section key={order.id} className="card space-y-2 p-4">
          <div className="flex items-start justify-between gap-3"><strong>{order.client?.full_name || "Conta removida"} <span className="ml-1 inline-block rounded-full border border-gold-500/40 bg-gold-500/10 px-2 py-1 text-xs text-gold-700 dark:text-gold-300">LEAP+</span></strong><strong className="shrink-0">{eur(order.amount_cents)}</strong></div>
          <p className="text-sm">{order.payment_method === null ? "Stripe · " + (methods.get(order.stripe_method ?? "") ?? "Online") : order.payment_method === "complimentary" ? "Acesso oferecido" : order.payment_method === "manual_cash" ? "Dinheiro" : order.payment_method === "manual_revolut" ? "Revolut" : "MB WAY"} · 12 meses</p>
          <p className="text-xs text-ink-500 dark:text-bone-100/70">{formatDateTime(order.created_at)}</p>
          <code className="block text-sm">{order.reference}</code>
          {order.payment_method === null && order.status === "pending" && <p className="text-sm">Confirmação automática pela Stripe</p>}
          {order.payment_method === null && order.stripe_fee_cents !== null && <p className="text-sm">Comissão · {eur(order.stripe_fee_cents)}</p>}
          {order.stripe_refunded_cents > 0 && <p className="text-sm">Reembolsado · {eur(order.stripe_refunded_cents)}</p>}
          {order.status === "pending" && order.payment_method !== null && order.client && (
            <form action={decideNutritionOrder} className="space-y-2">
              <input type="hidden" name="order" value={order.id}/>
              <p className="text-sm font-medium text-gold-700 dark:text-gold-300">Aguarda confirmação manual</p>
              <p className="text-xs">Confirma a referência e o montante recebido antes de ativar os 12 meses.</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn-gold min-h-11 flex-1 !text-[#111111] text-sm" name="decision" value="confirm">Confirmar e ativar</button>
                <button className="btn-outline min-h-11 text-sm" name="decision" value="reject">Rejeitar</button>
              </div>
            </form>
          )}
          {order.status==="pending" && order.payment_method !== null && order.client && <GiftAccess target={order.id} pending/>}
          {order.status === "confirmed" && order.expires_at && (
            <>
              <p className="text-sm">{order.payment_method==="complimentary"?"Oferta gratuita":"Pagamento confirmado"} · Fim do acesso · {formatDateTime(order.expires_at)}</p>
              {order.client && new Date(order.expires_at).getTime() > Date.now() && (
                <details className="text-sm">
                  <summary className="py-2">Cancelar acesso</summary>
                  <form action={decideNutritionOrder} className="space-y-2">
                    <input type="hidden" name="order" value={order.id}/>
                    <p>O acesso termina de imediato. {order.payment_method==="complimentary"?"Este acesso foi oferecido.":"Qualquer reembolso terá de ser feito manualmente."}</p>
                    <button className="btn-outline min-h-11 text-red-600" name="decision" value="cancel">Confirmar cancelamento</button>
                  </form>
                </details>
              )}
            </>
          )}
          {order.status === "rejected" && <p className="text-sm">{order.payment_method === null ? "Pagamento não concluído" : "Pedido rejeitado"}</p>}
          {order.status === "cancelled" && <p className="text-sm">Acesso cancelado</p>}
          {order.status !== "pending" && typeof order.archived === "boolean" && <details className="text-sm">
            <summary className="py-3">{order.archived ? "Restaurar venda" : "Apagar da lista"}</summary>
            <form action={manageLeapSale}>
              <input type="hidden" name="target" value={order.id}/>
              <p>O arquivo mantém o acesso, a receita e o histórico. Não efetua reembolsos.</p>
              <button className="btn-outline min-h-11" name="action" value={order.archived?"restore":"archive"}>{order.archived?"Repor na lista":"Confirmar e arquivar"}</button>
            </form>
          </details>}
        </section>;
}

export function GiftAccess({target,pending=false}:{target:string;pending?:boolean}) {
  return <details className="text-sm">
    <summary className="cursor-pointer py-3 font-semibold text-gold-700 dark:text-gold-300">Oferecer acesso · 0 €</summary>
    <form action={manageLeapSale} className="space-y-3">
      <p>12 meses de LEAP+ sem cobrança e sem alterar a receita.</p>
      {pending && <p>Esta oferta substitui o pedido pendente. Se já recebeste o pagamento, usa «Confirmar e ativar».</p>}
      <input type="hidden" name="target" value={target}/>
      <label className="block"><input type="checkbox" required name="free" value="yes"/> Confirmo que este acesso é gratuito.</label>
      <button className="btn-outline min-h-11" name="action" value={pending?"gift_pending":"gift_client"}>Ativar gratuitamente</button>
    </form>
  </details>;
}
