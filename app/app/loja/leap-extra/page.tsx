import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Check, ChevronDown } from "lucide-react";
import { getSessionUser } from "@/lib/supabase/server";
import { eur } from "@/lib/utils";
import { loadExtraCatalogue, PROJECT_PLATFORM_URL } from "@/lib/leap-extra";
import { currentDiscountEligibility, LEAP_ANNUAL_DISCOUNT_CENTS } from "@/lib/leap-discount";
import { openLeapAnnualDiscount } from "./actions";
import { MealPreview } from "./meal-preview";

const accent = "text-gold-700 dark:text-gold-300";

function ProjectLink({ primary = false }: { primary?: boolean }) {
  return (
    <a href={PROJECT_PLATFORM_URL} target="_blank" rel="noopener noreferrer"
      className={`min-h-11 w-full ${primary ? "btn-gold !text-black" : "btn-outline"}`}>
      Visitar o Projeto 21 Dias <ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only"> (abre noutra janela)</span>
    </a>
  );
}

async function Plans() {
  const [catalogue, eligible] = await Promise.all([
    loadExtraCatalogue(),
    currentDiscountEligibility().then(Boolean).catch(() => null),
  ]);
  if (!catalogue?.open || !(catalogue.offers.length || catalogue.challenge)) {
    return <>
      <p role="status" className="card p-4 text-sm">
        {catalogue?.registrationsClosed ? "As inscrições estão fechadas de momento." : "Planos temporariamente indisponíveis. Consulta o Projeto 21 Dias para confirmar as condições."}
      </p>
      <ProjectLink />
    </>;
  }

  const annual = catalogue.offers.find(offer => offer.id === "annual");
  const semester = catalogue.offers.find(offer => offer.id === "semester");
  const discounted = eligible && annual && annual.amountCents > LEAP_ANNUAL_DISCOUNT_CENTS
    ? annual.amountCents - LEAP_ANNUAL_DISCOUNT_CENTS : null;
  const plans = [
    ...(catalogue.challenge ? [{ ...catalogue.challenge, label: "Projeto 21 Dias" }] : []),
    ...catalogue.offers.map(offer => ({ ...offer, label: offer.name || (offer.months === 12 ? "1 ano" : "6 meses") })).reverse(),
  ];

  return (
    <section aria-label="Planos e desconto LEAP" className="space-y-2.5">
      {annual && discounted !== null ? (
        <>
          <div className="space-y-2 rounded-xl border border-gold-500/40 bg-gold-400/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-baseline gap-2 text-sm font-medium">
                <strong className="text-2xl font-bold tracking-tight">{eur(discounted)}</strong> por 1 ano
                <del className="text-ink-500">{eur(annual.amountCents)}</del>
              </p>
              <span className={`rounded-full bg-gold-400/15 px-2.5 py-1 text-xs font-semibold ${accent}`}>−{eur(LEAP_ANNUAL_DISCOUNT_CENTS)} · LEAP10</span>
            </div>
            {semester?.amountCents === discounted && <p className="text-sm font-semibold">12 meses pelo preço de 6 com o LEAP10</p>}
            <p className="text-xs leading-relaxed text-ink-600">Confirma o teu email da LEAP como email de recuperação no Projeto 21 Dias. Verifica o valor antes de pagar.</p>
          </div>
          <form action={openLeapAnnualDiscount}>
            <button type="submit" className="btn-gold min-h-11 w-full !text-black">Ativar LEAP10 e ver plano anual <ArrowUpRight size={16} aria-hidden="true" /></button>
          </form>
        </>
      ) : (
        <>
          <ProjectLink primary />
          {annual && annual.amountCents > LEAP_ANNUAL_DISCOUNT_CENTS && <p className="text-xs leading-relaxed text-ink-500">
            {eligible === null ? "Não foi possível confirmar o teu desconto. Tenta novamente mais tarde."
              : "O LEAP10 está disponível no plano anual para clientes com email verificado e uma compra de PT confirmada."}
          </p>}
        </>
      )}
      <details className="group" open={discounted === null}>
        <summary className={`flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold [&::-webkit-details-marker]:hidden ${accent}`}>
          Planos e preços <ChevronDown size={16} className="group-open:rotate-180" aria-hidden="true" />
        </summary>
        <ul className="divide-y divide-ink-900/10 dark:divide-white/10">
          {plans.map(plan => <li key={plan.label} className="space-y-1 py-2.5">
            <p className="flex justify-between gap-2 text-sm font-semibold"><span>{plan.label}</span>{eur(plan.amountCents)}</p>
            <p className="text-xs leading-relaxed text-ink-500">{plan.condition}</p>
          </li>)}
        </ul>
        <p className="text-xs text-ink-500">Preços sem desconto. Se já pediste um pagamento, confirma o valor desse pedido antes de pagar.</p>
      </details>
      {discounted !== null && <ProjectLink />}
    </section>
  );
}

export default async function LeapExtraPage({ searchParams }: { searchParams: Promise<{ desconto?: string }> }) {
  if (!(await getSessionUser())) redirect("/login");
  const { desconto } = await searchParams;
  return (
    <div className="mx-auto max-w-xl space-y-3 pb-2">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold">
        <Link href="/app/loja" className={`inline-flex min-h-11 items-center gap-1.5 ${accent}`}><ArrowLeft size={16} aria-hidden="true" />Loja</Link>
        <a href={`${PROJECT_PLATFORM_URL}#entrar`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1">
          Já tenho acesso <ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only"> (abre noutra janela)</span>
        </a>
      </div>
      <header>
        <p className={`text-xs font-semibold uppercase tracking-widest ${accent}`}>Projeto 21 Dias</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">Nutrição Livre</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-600">O Projeto 21 Dias monta o teu plano de refeições a partir das tuas preferências. Podes trocar cada receita.</p>
      </header>
      <ul className="space-y-2.5 text-sm leading-5">
        {[
          <><strong>Calorias e macronutrientes</strong> estimados com os teus dados e o teu objetivo, para adultos elegíveis.</>,
          <><strong>Receitas dos dois livros do João</strong> com preparação passo a passo e vídeos quando disponíveis.</>,
          <><strong>Lista de compras semanal</strong> com quantidades por secção. Assinala o que já tens em casa.</>,
        ].map((text, index) => (
          <li key={index} className="flex items-start gap-2.5">
            <span className={`grid size-5 shrink-0 place-items-center rounded-full bg-gold-400/15 ${accent}`}><Check size={13} strokeWidth={3} aria-hidden="true" /></span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <div>
        <p className="mb-2 text-sm font-semibold">Experimenta trocar o pequeno-almoço e espreita a lista.</p>
        <MealPreview />
        <p className="mt-2 text-xs leading-relaxed text-ink-500">As porções das receitas não se ajustam automaticamente às tuas metas diárias.</p>
      </div>
      {desconto === "indisponivel" && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">Não foi possível ativar o LEAP10. Confirma o email da tua conta e se tens uma compra de PT confirmada.</p>}
      <p className="text-sm text-ink-600">Alimentação e treinos no Projeto 21 Dias. Pagamento único, sem renovação automática.</p>
      <Suspense fallback={<p role="status" className="text-sm text-ink-500">A consultar os planos…</p>}>
        <Plans />
      </Suspense>
      <footer className="border-t border-ink-900/10 pt-2 dark:border-white/10">
        <p className="text-xs leading-relaxed text-ink-500">O pagamento e o acesso são no Projeto 21 Dias. Se ainda não tens conta no Projeto, cria uma lá. Este acesso não inclui acompanhamento individual adicional.</p>
      </footer>
    </div>
  );
}
