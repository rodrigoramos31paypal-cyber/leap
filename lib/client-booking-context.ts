import { createClient, getCurrentProfile } from "@/lib/supabase/server";

// Scheduling lengths stay on the server. They are never a client choice or
// part of the client booking DTO. Admin scheduling keeps its existing rules.
export const CLIENT_SESSION_DURATION_MIN = 45;

export async function getClientBookingContext(args: {
  trainerId?: string;
  bookingId?: string | null;
  staffDuration?: string | null;
}) {
  const profile = await getCurrentProfile();
  if (!profile || profile.access_blocked) return null;
  const isStaff = profile.role === "owner" || profile.role === "trainer";
  if (!isStaff && (profile.role !== "client" || profile.approval_status !== "approved")) return null;
  if (args.bookingId) {
    const supabase = await createClient();
    const { data: booking, error } = await supabase.from("bookings")
      .select("id, trainer_id, starts_at, ends_at, status")
      .eq("id", args.bookingId)
      .eq("client_id", profile.id)
      .maybeSingle();
    if (error || !booking || !["booked", "confirmed"].includes(booking.status)
      || (args.trainerId && args.trainerId !== booking.trainer_id)) return null;
    const starts = new Date(booking.starts_at).getTime();
    const ends = new Date(booking.ends_at).getTime();
    if (!Number.isFinite(starts) || !Number.isFinite(ends) || starts <= Date.now() || ends <= starts) return null;
    return { trainerId: booking.trainer_id, durationMin: (ends - starts) / 60_000, isStaff,
      startsAt: booking.starts_at, endsAt: booking.ends_at };
  }
  if (!args.trainerId) return null;
  const durationMin = isStaff && args.staffDuration != null
    ? Number(args.staffDuration) : CLIENT_SESSION_DURATION_MIN;
  if (!Number.isFinite(durationMin) || durationMin <= 0 || durationMin > 1440) return null;
  return { trainerId: args.trainerId, durationMin, isStaff, startsAt: undefined, endsAt: undefined };
}
