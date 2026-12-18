import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentProfile, createClient } from "@/lib/supabase/server";
import { lisbonInstant, lisbonToday, shiftDay, weekDays } from "@/lib/my-day-model";
import { formatTime } from "@/lib/utils";
import { ACTIVITY_TYPE_LABEL, type ActivityType } from "@/lib/activities";

type Activity = {
  id: string;
  kind: "pt" | ActivityType;
  title: string;
  detail: string;
  pending?: boolean;
};

export type ClientWeekActivity = {
  today: string;
  days: string[];
  byDay: Activity[][];
  unavailable: boolean;
};

type ExtraRow = {
  id: string;
  type: ActivityType;
  activity_date: string;
  status: "pending" | "validated";
  duration_minutes: number | null;
};

// Use the authenticated user's own RLS context. No profile ID is accepted from
// the route and only the fields needed by this week are sent to the browser.
export async function loadClientWeekActivity(today = lisbonToday()): Promise<ClientWeekActivity> {
  const days = weekDays(today);
  const byDay: Activity[][] = days.map(() => []);
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "client" || profile.approval_status !== "approved" || profile.access_blocked) {
    return { today, days, byDay, unavailable: true };
  }

  const db = await createClient();
  const nextMonday = shiftDay(days[0], 7);
  // The generated DB types predate activities. Keep the untyped client local
  // to this projection, as in the other activity queries.
  const extras = db as unknown as SupabaseClient;
  const [bookings, activities] = await Promise.all([
    db.from("bookings")
      .select("id,starts_at")
      .or(`client_id.eq.${profile.id},partner_client_id.eq.${profile.id},partner2_client_id.eq.${profile.id}`)
      .in("status", ["booked", "confirmed"])
      .gte("starts_at", lisbonInstant(days[0]))
      .lt("starts_at", lisbonInstant(nextMonday))
      .order("starts_at"),
    extras.from("activities")
      .select("id,type,activity_date,status,duration_minutes")
      .eq("client_id", profile.id)
      .in("status", ["pending", "validated"])
      .gte("activity_date", days[0])
      .lt("activity_date", nextMonday)
      .order("activity_date")
      .order("id")
      .returns<ExtraRow[]>(),
  ]);
  for (const booking of bookings.data ?? []) {
    const index = days.indexOf(lisbonToday(new Date(booking.starts_at)));
    byDay[index]?.push({
      id: booking.id, kind: "pt", title: "Sessão com o PT", detail: formatTime(booking.starts_at),
    });
  }
  for (const extra of activities.data ?? []) {
    if (extra.type !== "autonomous" && extra.type !== "cardio") continue;
    byDay[days.indexOf(extra.activity_date)]?.push({
      id: extra.id, kind: extra.type, title: ACTIVITY_TYPE_LABEL[extra.type],
      detail: extra.type === "cardio" && extra.duration_minutes ? `${extra.duration_minutes} min` : "",
      pending: extra.status === "pending",
    });
  }
  // A partial response must not be interpreted as a rest day.
  return { today, days, byDay, unavailable: !!(bookings.error || activities.error) };
}
