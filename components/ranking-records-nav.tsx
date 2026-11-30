import Link from "next/link";
import { Trophy, Medal } from "lucide-react";

export function RankingRecordsNav({ active }: { active: "ranking" | "records" }) {
  return <nav aria-label="Ranking e recordes" className="grid grid-cols-2 gap-2">
    {[
      { id: "ranking", href: "/app/leaderboard", label: "Ranking LEAP", Icon: Trophy },
      { id: "records", href: "/app/recordes", label: "Recordes LEAP", Icon: Medal },
    ].map(({ id, href, label, Icon }) => <Link key={id} href={href} aria-current={active === id ? "page" : undefined}
      className={`flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-full border px-2 py-3 text-center text-xs font-semibold transition-colors sm:text-sm ${active === id
        ? "border-gold-500/60 bg-gold-100 text-gold-700 dark:bg-gold-400/15 dark:text-gold-300"
        : "border-ink-900/15 bg-white text-ink-600 hover:border-gold-500/40 dark:border-white/15 dark:bg-ink-800 dark:text-bone-100"}`}>
      <Icon size={16} aria-hidden="true" className="shrink-0" />{label}
    </Link>)}
  </nav>;
}
