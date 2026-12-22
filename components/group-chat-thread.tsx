import {BookingRequests} from "@/components/booking-requests";
import Link from "next/link";
import { groupContext, groupMessageDetails, groupNames } from "@/lib/group-chat";
import { isChatId, type ChatMessage } from "@/lib/chat";
import { ChatPanel } from "./chat-panel";

export async function GroupChatThread({ id, base, before }: { id: string; base: string; before?: string }) {
  const context = await groupContext(id);
  if (!context) return <p className="card p-4">Esta conversa de grupo não está disponível.</p>;
  const { db, group, viewer } = context;
  // Older unread events must remain reachable without marking unseen rows as read.
  let query = db.from("leap_group_chat_messages")
    .select("id,sender_id,body,created_at,booking_id,booking_starts_at,rescheduled_from,kind")
    .eq("group_id", id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(51);
  let cursorId: string | undefined;
  if (isChatId(before)) {
    const { data: cursor, error } = await db.from("leap_group_chat_messages")
      .select("created_at,id").eq("group_id",id).eq("id",before).maybeSingle();
    if (error) return <p role="alert" className="card p-4">Não foi possível carregar a conversa.</p>;
    if (cursor) {
      cursorId = cursor.id;
      query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    }
  }
  const [names, result] = await Promise.all([groupNames(db,group), query]);
  if (result.error) return <p role="alert">Não foi possível carregar esta conversa.</p>;
  const rows = (result.data ?? []) as ChatMessage[];
  const messages = rows.slice(0,50).reverse();
  const threadUrl = `${base}?grupo=${id}`;
  const details = await groupMessageDetails(context, messages);
  if (!details) return <p role="alert">Não foi possível carregar esta conversa.</p>;
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 pb-1 md:h-[calc(100dvh-11rem)] md:min-h-[28rem]">
      <Link href={base} className="shrink-0 text-sm font-semibold text-gold-700 dark:text-gold-300">← Conversas</Link>
      <div className="shrink-0">
        <h1 className="font-display text-xl font-bold">{group.members.length === 2 ? "Conversa Duo" : "Conversa Trio"}</h1>
        <p className="text-xs text-ink-500">{[...group.members,group.staff_id].map(member => names[member] ?? "LEAP").join(" · ")}</p>
      </div>
      {(cursorId || rows.length > 50) && <div className="flex shrink-0 flex-wrap gap-3 text-sm font-semibold text-gold-700 dark:text-gold-300">
        {cursorId && <Link href={threadUrl}>Voltar às mensagens recentes</Link>}
        {rows.length > 50 && <Link href={`${threadUrl}&antes=${messages[0].id}`}>Ver mensagens anteriores</Link>}
      </div>}
      {!before&&<BookingRequests staff={viewer.staff} group={id}/>}
      <ChatPanel key={`${viewer.id}:${id}:${cursorId ?? "latest"}`} {...details}
        groupId={id} senderNames={names} userId={viewer.id} latest={!cursorId} fill />
    </div>
  );
}
