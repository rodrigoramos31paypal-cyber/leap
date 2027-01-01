import "server-only";
import { requireOwner } from "@/lib/authz";
import { createAdminClient } from "@/lib/supabase/server";

type Receipt = { client_id: string; read_at: string; profile: {full_name: string | null} | null };

export async function announcementReaders(id: string) {
  await requireOwner();
  const db = createAdminClient();
  const readers = new Map<string, { id: string; name: string; at: string }>();
  const size = 200;
  try {
    for (let from = 0; ; from += size) {
      const {data, error} = await (db as any).from("leap_announcement_reads")
        .select("client_id,read_at,profile:profiles!client_id(full_name)")
        .eq("announcement_id", id)
        .order("read_at", {ascending:false}).order("client_id")
        .range(from, from + size - 1);
      if (error || !data) return null;
      for (const row of data as Receipt[]) {
        readers.set(row.client_id, {
          id: row.client_id,
          name: row.profile?.full_name?.trim() || "Cliente sem nome",
          at: row.read_at,
        });
      }
      if (data.length < size) return [...readers.values()];
    }
  } catch {
    return null;
  }
}
