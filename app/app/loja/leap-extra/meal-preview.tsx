"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowLeftRight, Check, ChevronDown, ShoppingBasket, Utensils } from "lucide-react";

type Meal = {
  title: string;
  photo: string;
  kcal: number;
  protein: number;
  sections: { name: string; items: [string, string][] }[];
};

// One public recipe (vol. 2, p. 16) and an example swap (vol. 1, p. 8).
// This preview is local and never reads or writes a customer's meal plan.
const yogurt: Meal = {
  title: "Iogurte grego com banana caramelizada",
  photo: "/images/alimentacao/preview-iogurte.jpg",
  kcal: 600, protein: 65,
  sections: [
    { name: "Fruta e legumes", items: [["Banana", "1 un."], ["Frutos vermelhos", "50 g"]] },
    { name: "Laticínios e alternativas", items: [["Iogurte grego 0%", "170 g"]] },
    { name: "Pão e cereais", items: [["Granola", "30 g"]] },
    { name: "Despensa e temperos", items: [["Whey de baunilha", "60 g"], ["Mel", "10 g"], ["Canela", "q.b."]] },
  ],
};
const pancakes: Meal = {
  title: "Panquecas proteicas",
  photo: "/images/alimentacao/prato-panquecas.webp",
  kcal: 524, protein: 43,
  sections: [
    { name: "Fruta e legumes", items: [["Banana", "1 un."]] },
    { name: "Carne, peixe e ovos", items: [["Ovos", "2 un."]] },
    { name: "Laticínios e alternativas", items: [["Leite magro", "40 ml"]] },
    { name: "Pão e cereais", items: [["Farinha integral", "40 g"]] },
    { name: "Despensa e temperos", items: [["Fermento em pó", "1 c. de chá"], ["Whey", "30 g"]] },
  ],
};
const accent = "text-gold-700 dark:text-gold-300";
const tabs = [
  { label: "Refeições", icon: Utensils },
  { label: "Lista de compras", icon: ShoppingBasket },
];

export function MealPreview() {
  const [tab, setTab] = useState("Refeições");
  const [meal, setMeal] = useState(yogurt);
  const [checked, setChecked] = useState<string[]>([]);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const ingredients = meal.sections.flatMap(section => section.items);
  const shopping = tab === "Lista de compras";

  function swap() {
    const next = meal === yogurt ? pancakes : yogurt;
    const retained = next.sections.flatMap(section => section.items)
      .filter(([name, qty]) => ingredients.some(([other, amount]) => name === other && qty === amount));
    setChecked(previous => previous.filter(item => retained.some(([name]) => name === item)));
    setRecipeOpen(false);
    setMeal(next);
  }

  return (
    <section aria-label="Experimenta um pequeno-almoço de exemplo" className="card p-3">
      <div className="grid grid-cols-2 rounded-xl bg-bone-100 p-1 dark:bg-ink-900">
        {tabs.map(({ label, icon: Icon }) => (
          <button type="button" key={label} aria-pressed={tab === label} onClick={() => setTab(label)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-[13px] font-semibold transition ${tab === label ? "bg-gold-400/20 " + accent : "text-ink-500"}`}>
            <Icon size={16} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 px-1 pt-3" aria-live="polite" aria-atomic="true">
        <Image src={meal.photo} alt="" width={76} height={76} className="size-[4.5rem] shrink-0 rounded-lg object-cover" />
        <div>
          <p className="text-xs text-ink-500">Pequeno-almoço · 1 dose</p>
          <h2 className="mt-1 text-[15px] font-semibold leading-5">{meal.title}</h2>
          <p className="mt-1 text-xs text-ink-500">≈ {meal.kcal} kcal · {meal.protein} g de proteína</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 border-t border-ink-900/10 px-1 dark:border-white/10">
        <button type="button" onClick={swap} className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold ${accent}`}>
          <ArrowLeftRight size={15} aria-hidden="true" /> Trocar refeição
        </button>
        {shopping && <span role="status" className="text-xs font-medium text-ink-500">{checked.length} de {ingredients.length} assinalados</span>}
        {!shopping && meal === yogurt && (
          <button type="button" aria-expanded={recipeOpen} onClick={() => setRecipeOpen(open => !open)}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold">
            {recipeOpen ? "Fechar receita" : "Ver receita grátis"}
            <ChevronDown size={15} className={recipeOpen ? "rotate-180" : ""} aria-hidden="true" />
          </button>
        )}
        {!shopping && meal === pancakes && (
          <button type="button" onClick={() => setTab("Lista de compras")} className={`min-h-11 text-sm font-semibold ${accent}`}>Ver lista →</button>
        )}
      </div>
      {shopping ? (
        <div className="px-1 pb-1">
          <div className="mb-3 h-1 overflow-hidden rounded-full bg-bone-200">
            <div className="h-full bg-gold-400" style={{ width: `${100 * checked.length / ingredients.length}%` }} />
          </div>
          {meal.sections.map(section => (
            <div key={section.name}>
              <h3 className={`pt-2 text-xs font-semibold ${accent}`}>{section.name}</h3>
              <ul className="divide-y divide-ink-900/5 dark:divide-white/5">
                {section.items.map(([name, qty]) => (
                  <li key={name}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                      <input type="checkbox" className="peer sr-only" checked={checked.includes(name)}
                        onChange={() => setChecked(items => items.includes(name) ? items.filter(item => item !== name) : [...items, name])} />
                      <span className="grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] border-ink-900/40 text-transparent peer-checked:border-gold-400 peer-checked:bg-gold-400 peer-checked:text-black peer-focus-visible:ring-2 peer-focus-visible:ring-gold-500 peer-focus-visible:ring-offset-2 dark:border-white/45">
                        <Check size={14} strokeWidth={3} aria-hidden="true" />
                      </span>
                      <span className="flex-1 peer-checked:line-through peer-checked:opacity-60">{name}</span>
                      <span className="text-xs tabular-nums text-ink-500">{qty}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : meal === yogurt && recipeOpen && (
          <div className="space-y-3 border-t border-ink-900/10 px-1 pb-2 pt-3 text-sm leading-relaxed dark:border-white/10">
            <h3 className={`font-semibold ${accent}`}>Ingredientes</h3>
            <ul className="space-y-1">
              {ingredients.map(([name, qty]) => <li className="flex justify-between gap-2" key={name}><span>{name}</span><span>{qty}</span></li>)}
            </ul>
            <h3 className={`font-semibold ${accent}`}>Preparação</h3>
            <ol className="list-decimal space-y-2 pl-5 marker:font-semibold">
              <li>Mistura o iogurte grego com a whey de baunilha.</li>
              <li>Aquece o mel e a canela numa frigideira.</li>
              <li>Junta a banana e deixa caramelizar dos dois lados.</li>
              <li>Serve sobre o iogurte e termina com a granola e os frutos vermelhos.</li>
            </ol>
            <p className="text-xs text-ink-500">Volume 2 · Contém leite e glúten. Confirma os alergénios nos rótulos.</p>
          </div>
      )}
    </section>
  );
}
