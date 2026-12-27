import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { Package, BookOpen, Shirt, Pill, Gift, ArrowUpRight, ArrowRight, ChevronRight } from "lucide-react";

function NutritionFeature({ href }: { href: string }) {
  return (
    <li className="col-span-2">
      <Link href={href} prefetch={false}
        className="relative isolate flex h-full min-h-48 items-center overflow-hidden rounded-xl border border-gold-500/60 bg-[#12100d] p-4 text-bone-50 transition hover:border-gold-400 sm:p-5">
        <Image src="/images/alimentacao/prato-panquecas.webp" alt="" width={720} height={540} unoptimized
          className="absolute inset-y-0 right-0 -z-20 h-full w-[72%] object-cover" />
        <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#12100d_28%,#12100dd9_43%,#12100d70_65%,#12100d1a_95%)]" />
        <div className="max-w-[65%]">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-gold-300">O meu dia</p>
          <h2 className="mt-2 font-display text-xl font-bold tracking-tight sm:text-2xl">LEAP+</h2>
          <p className="mt-1.5 max-w-[25ch] text-sm leading-5 text-bone-100">Refeições e treinos para o teu dia.</p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-gold-300">
            Abrir em O meu dia <ArrowRight size={16} aria-hidden="true" />
          </span>
        </div>
      </Link>
    </li>
  );
}

export default async function LojaPage() {
  if (!(await getSessionUser())) redirect("/login");
  const supabase = await createClient();
  const { count } = await (supabase as any).from("store_products")
    .select("id", { count: "exact", head: true }).eq("category", "roupa").eq("active", true);
  const categories = [
    { title: "Packs", detail: "Escolhe as tuas sessões", href: "/app/comprar", icon: Package },
    { title: "Oferece saúde", detail: "Oferece um pack a alguém especial", href: "/app/oferecer", icon: Gift },
    { href: "/app/o-meu-dia", featured: true } as const,
    { title: "Produtos Prozis", detail: "Alimentação e suplementos", href: "/app/loja/suplementos", icon: Pill },
    { title: "E-books", detail: "João Pedro Mendes", href: "https://joaopedromendes.com", icon: BookOpen, external: true },
  ];
  if ((count ?? 0) > 0) categories.push({ title: "Roupa LEAP", detail: "Vestuário do estúdio", href: "/app/loja/roupa", icon: Shirt });

  return (
    <div className="client-store space-y-5">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold-700 dark:text-gold-300">Mais para o teu treino</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">Loja LEAP</h1>
      </header>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {categories.map(category => {
          if ("featured" in category) return <NutritionFeature key={category.href} href={category.href} />;
          const { title, detail, href, icon: Icon, external } = category;
          return (
          <li key={href}>
            <Link href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}
              className="card flex h-full min-h-32 flex-col gap-2 p-3 transition hover:border-gold-400 sm:p-4">
              <span className="flex items-center justify-between text-gold-700 dark:text-gold-300">
                <Icon size={22} aria-hidden="true" />
                {external ? <ArrowUpRight size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
              </span>
              <h2 className="font-display text-base font-bold">{title}</h2>
              <p className="text-xs text-ink-500">{detail}{external && <span className="sr-only"> (nova janela)</span>}</p>
            </Link>
          </li>
          );
        })}
      </ul>
      <Link href="/app/loja/pedidos" className="card flex items-center justify-between p-4 font-semibold">Os meus pedidos <ChevronRight size={18}/></Link>
    </div>
  );
}
