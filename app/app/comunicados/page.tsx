import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/server";
import { publishedAnnouncement, recentAnnouncements } from "@/lib/announcements";
import { HomeAnnouncements } from "@/components/home-announcements";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comunicados LEAP", robots: { index: false, follow: false } };

export default async function AnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string }>;
}) {
  const p = await getCurrentProfile();
  if (!p || p.role !== "client" || p.access_blocked || p.approval_status !== "approved") redirect("/login");

  const { aviso } = await searchParams;
  const [items, selected] = await Promise.all([
    recentAnnouncements(),
    aviso ? publishedAnnouncement(aviso) : undefined,
  ]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link className="inline-flex min-h-11 items-center text-sm text-gold-700 dark:text-gold-300" href="/app/dashboard">← Início</Link>
      <h1 className="sr-only">Comunicados LEAP</h1>
      <HomeAnnouncements key={aviso || "list"} all items={items} selected={selected} />
    </div>
  );
}
