import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { eur } from "@/lib/utils";
import { BackLink } from "@/components/back-link";
import { ProductInterestButton } from "@/components/product-interest-button";
import { ArrowUpRight, Package, CupSoda, Wheat, Milk, Nut } from "lucide-react";

const CATS: Record<string, { title: string; sub: string }> = {
  ebooks: { title: "E-books", sub: "Conteúdos de João Pedro Mendes" },
  roupa: { title: "Roupa", sub: "Vestuário LEAP" },
  suplementos: { title: "Produtos Prozis", sub: "Pede informações à equipa LEAP, sem compromisso de compra." },
};

type Product = { id: string; name: string; description: string | null; price_cents: number | null; image_url: string | null; link_url: string | null };
function safeHref(url: string | null): string | undefined {
  if (!url) return undefined;
  try { const parsed = new URL(url); return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : undefined; }
  catch { return undefined; }
}

export default async function LojaCategoriaPage(props: { params: Promise<{ categoria: string }>; searchParams: Promise<{tipo?:string}> }) {
  const { categoria } = await props.params;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const meta = CATS[categoria];
  if (!meta) notFound();
  // Os links antigos para e-books continuam a funcionar.
  if (categoria === "ebooks") redirect("https://joaopedromendes.com");

  const supplements = categoria === "suplementos";
  const supabase = await createClient();
  const [productsResult, interestsResult] = await Promise.all([
    (supabase as any).from("store_products")
      .select("id, name, description, price_cents, image_url, link_url")
      .eq("category", categoria).eq("active", true)
      .order("sort_order", { ascending: true }).order("created_at", { ascending: false }),
    supplements ? (supabase as any).from("store_product_interests").select("product_id,handled").eq("client_id", user.id) : Promise.resolve({ data: [], error: null }),
  ]);
  const tipo=(await props.searchParams).tipo;
  const groups=["Todos","Suplementos","Alimentação","Acessórios"];
  const filter=supplements&&tipo&&groups.includes(tipo)?tipo:"Todos";
  const products = (productsResult.data ?? []) as Product[];
  const list=products.filter(p=>filter==="Todos"||filter===(/shaker|garrafa/i.test(p.name)?"Acessórios":/aveia|manteiga|barrita/i.test(p.name)?"Alimentação":"Suplementos"));
  const interested = new Set<string>((interestsResult.data ?? []).map((i: { product_id: string }) => i.product_id));

  return (
    <div className="space-y-4">
      <BackLink />
      <header>
        <h1 className="font-display text-3xl font-bold tracking-tight">{meta.title}</h1>
        <p className="mt-1 text-sm text-ink-500">{meta.sub}</p>
      </header>
      {supplements && <><nav className="flex flex-wrap gap-2">{groups.map(g=><Link aria-current={filter===g?"page":undefined} key={g} href={"/app/loja/suplementos?tipo="+encodeURIComponent(g)} className={filter===g?"btn-primary":"btn-outline"}>{g}</Link>)}</nav>
      <Link className="flex justify-between py-2 font-semibold" href="/app/loja/pedidos">Os meus pedidos <span>›</span></Link>
      <Link className="block text-sm underline" href="/app/mensagens">Não encontras o produto? Envia a ligação da Prozis ao João</Link></>}
      {interestsResult.error && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Não conseguimos carregar os teus interesses anteriores. Podes tentar novamente; os pedidos não serão duplicados.</p>}
      {productsResult.error ? <div role="alert" className="card p-5 text-sm">Não foi possível carregar os produtos. <Link href={`/app/loja/${categoria}`} className="font-semibold underline">Tentar novamente</Link></div> : list.length === 0 ? (
        <div className="card space-y-3 p-6 text-sm text-ink-500"><p>Ainda não há produtos disponíveis nesta secção.</p><Link href="/app/loja" className="inline-block font-semibold text-gold-700 dark:text-gold-300">Voltar à loja →</Link></div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {list.map((product) => {
            const href = safeHref(product.link_url);
            const prozis = href && new URL(href).hostname.replace(/^www\./, "") === "prozis.com";
            if(supplements){
              const Icon=/shaker/i.test(product.name)?CupSoda:/aveia/i.test(product.name)?Wheat:/manteiga/i.test(product.name)?Nut:/whey/i.test(product.name)?Milk:Package;
              const handled=interestsResult.data?.some((i:any)=>i.product_id===product.id&&i.handled);
              return <li key={product.id} className="card self-start p-3"><details>
              <summary className="flex cursor-pointer items-center gap-3"><span className="rounded-xl bg-gold-500/10 p-3 text-gold-600 dark:text-gold-300"><Icon size={22}/></span>
              <span className="flex-1"><strong className="block text-sm">{product.name}</strong><span className="text-xs text-gold-700 dark:text-gold-300">{handled?"Tratado":interested.has(product.id)?"Por responder":"Pedir informações"}</span></span><span>›</span></summary>
              {product.image_url&&<Image src={product.image_url} width={120} height={120} alt={product.name} className="mx-auto my-2 object-contain"/>}
              {product.description&&<p className="mt-3 text-sm">{product.description}</p>}
              {typeof product.price_cents==="number"&&<p>{eur(product.price_cents)}</p>}
              {href&&<a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 text-sm underline">{prozis?"Ver na Prozis":"Ver detalhes"}<ArrowUpRight size={14}/></a>}
              <ProductInterestButton productId={product.id} productName={product.name} interested={interested.has(product.id)} handled={handled}/>
              </details></li>
            }
            return <li key={product.id} className="card flex flex-col overflow-hidden">
              <div className="relative flex aspect-[3/2] items-center justify-center bg-white">
                {product.image_url ? <Image src={product.image_url} alt={product.name} fill sizes="(min-width: 640px) 50vw, 100vw" className="object-contain p-4" /> : <Package size={40} className="text-ink-300" aria-hidden="true" />}
              </div>
              <div className="flex flex-1 flex-col p-4">
                {prozis && <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-ink-500">Prozis</p>}
                <h2 className="font-display text-lg font-bold">{product.name}</h2>
                {product.description && <p className="mt-1 text-sm text-ink-500">{product.description}</p>}
                <div className="mt-auto pt-3">
                  {typeof product.price_cents === "number" && <p className="font-display font-bold text-gold-700 dark:text-gold-300">{eur(product.price_cents)}</p>}
                  {href && <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-gold-700 dark:text-gold-300">{prozis ? "Ver detalhes na Prozis" : "Ver detalhes"} <ArrowUpRight size={15} /><span className="sr-only"> (nova janela)</span></a>}
                </div>
              </div>
            </li>;
          })}
        </ul>
      )}
    </div>
  );
}
