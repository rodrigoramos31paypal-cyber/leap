import "server-only";
import { requireStaff } from "@/lib/authz";
import { chatStaffId, isChatId, type ChatMessage } from "@/lib/chat";
import { createAdminClient, getCurrentProfile } from "@/lib/supabase/server";

type Group = { id: string; members: string[]; staff_id: string; trainer_id: string };

export async function groupViewer() {
  const profile = await getCurrentProfile();
  if (!profile || profile.access_blocked) return null;
  if (profile.role === "client") {
    if (profile.approval_status !== "approved") return null;
    return { id: profile.id, staff: false };
  }
  if (!["owner", "trainer"].includes(profile.role)) return null;
  const staff = await requireStaff();
  return { id: chatStaffId(staff.id)!, staff: true };
}

export function groupDb() {
  return createAdminClient() as any;
}

export async function groupContext(id: string) {
  if (!isChatId(id)) return null;
  const viewer = await groupViewer();
  if (!viewer) return null;
  const db = groupDb();
  const { data } = await db.from("leap_group_chats").select("id,members,staff_id,trainer_id").eq("id", id).maybeSingle();
  const group = data as Group | null;
  if (!group || !(viewer.staff ? group.staff_id === viewer.id : group.members.includes(viewer.id))) return null;
  return { db, group, viewer };
}

// Use the same authorisation and projection on first render, older pages and refresh.
// The shared message and inbox preview never contain a client's reason.
export async function groupMessageDetails(
  { db, group, viewer }: NonNullable<Awaited<ReturnType<typeof groupContext>>>,
  messages: ChatMessage[],
) {
  const cancellations = new Map<string, ChatMessage>();
  if (viewer.staff && viewer.id === group.staff_id) {
    for (const m of messages) {
      if (m.kind === "cancellation" && m.booking_id && group.members.includes(m.sender_id)) {
        cancellations.set(m.booking_id, m);
      }
    }
  }
  const [reads, bookings] = await Promise.all([
    messages.length ? db.from("leap_group_chat_reads").select("message_id")
      .eq("reader_id", viewer.id).in("message_id", messages.map(m => m.id)) : { data: [] },
    cancellations.size ? db.from("bookings")
      .select("id,client_id,partner_client_id,partner2_client_id,cancelled_by,cancellation_reason,late_cancel_review")
      .eq("trainer_id", group.trainer_id).eq("status", "cancelled")
      .in("id", [...cancellations.keys()]) : { data: [] },
  ]);
  if (reads.error || bookings.error) return null;
  const read = new Set((reads.data ?? []).map((r: {message_id: string}) => r.message_id));
  const reviewLinks: Record<string, string> = {};
  const privateReasons: Record<string, string> = {};
  for (const b of bookings.data ?? []) {
    const event = cancellations.get(b.id);
    const members = new Set([b.client_id, b.partner_client_id, b.partner2_client_id].filter(Boolean));
    if (!event || event.sender_id !== b.cancelled_by || members.size !== group.members.length
        || !group.members.every(id => members.has(id))) continue;
    const reason = b.cancellation_reason?.trim();
    if (reason && reason !== "Cancelado pelo cliente") privateReasons[event.id] = reason;
    if (b.late_cancel_review === "pending") {
      reviewLinks[b.id] = `/admin/clientes/${b.client_id}?tab=sessoes&review=${b.id}`;
    }
  }
  return {
    messages: messages.map(m => ({ ...m, read_at: read.has(m.id) ? m.created_at : null })),
    reviewLinks, privateReasons,
  };
}

export async function groupForBooking(booking: string) {
  if (!isChatId(booking)) return null;
  const viewer = await groupViewer();
  if (!viewer) return null;
  const db = groupDb();
  const { data: row } = await db.from("bookings")
    .select("client_id,partner_client_id,partner2_client_id,trainers!inner(profile_id)").eq("id", booking).maybeSingle();
  if (!row || !(viewer.staff ? chatStaffId(row.trainers.profile_id) === viewer.id :
    [row.client_id,row.partner_client_id,row.partner2_client_id].includes(viewer.id))) return null;
  const { data } = await db.rpc("leap_group_for_booking", { p_booking: booking });
  return typeof data === "string" ? data : null;
}

export async function groupNames(db: ReturnType<typeof groupDb>, group: Group) {
  const { data } = await db.from("profiles").select("id,full_name").in("id", [...group.members,group.staff_id]);
  return Object.fromEntries((data ?? []).map((p: { id: string; full_name: string | null }) => [
    p.id, p.full_name?.trim().toLowerCase() === "admin" ? "PT - João Pedro" : p.full_name ?? "LEAP",
  ])) as Record<string,string>;
}


export async function loadGroupInbox(account: string, staff: boolean) {
  const { data, error } = await groupDb().rpc("leap_group_inbox", { p_account: account, p_staff: staff });
  return { rows: ((data ?? []) as import("@/components/conversation-list").Conversation[]).map(row => ({ ...row, group: true })), error };
}
