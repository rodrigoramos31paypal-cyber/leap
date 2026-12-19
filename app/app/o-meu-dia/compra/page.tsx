import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock3 } from "lucide-react";
import { getCurrentNutritionOrder } from "@/lib/nutrition/access";
import { NUTRITION_PRICE_CENTS } from "@/lib/nutrition/price";
import { eur, formatDateTime } from "@/lib/utils";
import { PaymentSteps } from "../../compras/[id]/manual/payment-steps";
import { startNutritionPurchase } from "../purchase";
import { nutritionCheckoutMode } from "@/lib/nutrition/stripe-config";
import { AwaitConfirmation, StripeButton } from "./stripe-button";

const errors: Record<string, string> = {
  limite: "Espera um momento antes de voltares a tentar.",
  metodo: "Escolhe MB WAY ou Revolut para continuar.",
  conta: "A tua conta ainda não pode fazer compras. Fala com o teu PT.",
  pedido: "Não foi possível iniciar o pagamento. Se já pagaste, fala com o teu PT antes de tentar novamente.",
};

export default async function NutritionCheckout({ searchParams }: { searchParams: Promise<{ erro?: string; retorno?: string }> }) {
  const [{ status, order }, { erro, retorno }] = await Promise.all([getCurrentNutritionOrder(), searchParams]);
  const mode = nutritionCheckoutMode();
  const waiting = retorno === "aguardar";
  return (
    <div className="mx-auto max-w-lg space-y-4 pb-4">
      <Link href="/app/o-meu-dia" className="inline-flex min-h-11 items-center gap-2 text-sm text-gold-700 dark:text-gold-300"><ArrowLeft size={16}/> O meu dia</Link>
      <h1 className="font-display text-2xl font-bold tracking-tight">LEAP+</h1>
      {status === "unavailable" ? (
        <p className="card p-4 text-sm" role="alert">Não foi possível verificar o teu acesso. Volta a abrir esta página antes de fazeres um pagamento.</p>
      ) : status === "active" && order?.expires_at ? (
        <section className="card space-y-3 p-4">
          <h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 size={18} className="text-emerald-500"/> Acesso ativo</h2>
          <p className="text-sm">Válido até {formatDateTime(order.expires_at)}. Sem renovação automática.</p>
          <Link className="btn-gold flex w-full justify-center" prefetch={false} href="/app/o-meu-dia">Abrir o LEAP+</Link>
        </section>
      ) : status === "pending" && order?.payment_method === "stripe" ? (
        <section className="card space-y-3 p-4 text-sm">
          <h2 className="flex items-center gap-2 font-semibold"><Clock3 size={17} className="text-gold-500"/>{waiting ? "A confirmar o pagamento" : "Pagamento pendente"}</h2>
          <p>12 meses · {eur(order.amount_cents)} · Pagamento único</p>
          <p>{waiting ? "Podes fechar esta página. Recebes uma notificação quando o acesso estiver ativo. Não voltes a pagar." : "Se já pagaste, aguarda a confirmação. Se interrompeste a compra, podes retomar o mesmo pedido."}</p>
          {waiting ? <AwaitConfirmation/> : mode === "stripe" ? <StripeButton resume/> : <p>Contacta o teu PT para verificar este pedido.</p>}
          <Link className="btn-outline flex w-full justify-center" href="/app/mensagens">Falar com o meu PT</Link>
        </section>
      ) : status === "pending" && order ? (
        <>
          <section className="card space-y-2 p-4 text-sm">
            <h2 className="flex items-center gap-2 font-semibold"><Clock3 size={17} className="text-gold-500"/> A aguardar confirmação</h2>
            <p>12 meses · {eur(order.amount_cents)} · Pagamento único</p>
            <p>Se já pagaste, não voltes a enviar dinheiro. Recebes uma notificação assim que o pagamento for confirmado.</p>
          </section>
          <PaymentSteps amountCents={order.amount_cents} reference={order.reference}
            ptPhone={process.env.NEXT_PUBLIC_PT_MBWAY_PHONE ?? "912 478 768"} trainerName="João"
            method={order.payment_method === "manual_revolut" ? "revolut" : "mbway"}
            confirmationText="Assim que o João confirmar o pagamento, tens acesso ao LEAP+ em «O meu dia» durante 12 meses."/>
          <Link className="btn-outline inline-flex w-full justify-center" href="/app/mensagens">Falar com o meu PT</Link>
        </>
      ) : mode === "unavailable" ? (
        <p className="card p-4 text-sm" role="alert">Pagamento temporariamente indisponível. Tenta mais tarde ou fala com o teu PT.</p>
      ) : mode === "stripe" ? (
        <section className="card space-y-4 p-5">
          {retorno === "expirado" && <p role="status" className="text-sm">O prazo do pedido terminou. Podes iniciar uma nova compra.</p>}
          {waiting && <p role="alert" className="text-sm">Não há um pagamento confirmado nesta conta. Se o valor já saiu, fala com o teu PT antes de voltar a pagar.</p>}
          <div className="flex items-center justify-between gap-3"><strong>12 meses de acesso</strong><strong className="text-xl">{eur(NUTRITION_PRICE_CENTS)}</strong></div>
          <p className="text-sm">Planeia as refeições e treina em casa ou no ginásio. O acesso é ativado automaticamente após o pagamento.</p>
          <p className="text-sm font-medium">Um só pagamento · Sem renovação automática</p>
          <StripeButton/>
          <p className="text-xs leading-relaxed text-ink-500 dark:text-bone-200">Na Stripe podes escolher MB WAY, Revolut Pay, cartão ou Apple Pay, consoante a disponibilidade.</p>
        </section>
      ) : (
        <section className="card space-y-4 p-5">
          <div className="flex items-center justify-between gap-3"><strong>12 meses de acesso</strong><strong className="text-xl">{eur(NUTRITION_PRICE_CENTS)}</strong></div>
          <p className="text-sm">Refeições, lista de compras e treinos em casa ou no ginásio. O acesso começa quando o estúdio confirmar o pagamento.</p>
          <p className="text-sm font-medium">Um só pagamento · Sem renovação automática</p>
          {erro && Object.hasOwn(errors, erro) && <p className="text-sm text-red-600 dark:text-red-300" role="alert">{errors[erro]}</p>}
          <form action={startNutritionPurchase} className="grid gap-2">
            <button type="submit" className="btn-gold min-h-11" name="method" value="manual_mbway">Continuar com MB WAY</button>
            <button type="submit" className="btn-outline min-h-11" name="method" value="manual_revolut">Continuar com Revolut</button>
          </form>
          <p className="text-xs text-ink-500 dark:text-bone-200">No próximo passo recebes as instruções para pagar manualmente.</p>
        </section>
      )}
    </div>
  );
}
