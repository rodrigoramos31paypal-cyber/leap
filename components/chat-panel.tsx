"use client";

import {chatFeedUrl,mergeChatMessages} from "@/lib/chat-model";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Check, CheckCheck, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { markGroupRead, sendGroupChatMessage } from "@/app/app/mensagens/group-actions";
import { markChatRead, sendChatMessage } from "@/app/app/mensagens/actions";
import type { ChatMessage } from "@/lib/chat";
import { formatDateTime } from "@/lib/utils";

const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon", dateStyle: "short" });
const dayLabel = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "medium" });
const messageTime = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" });

export function ChatPanel({ messages:initialMessages, reviewLinks, privateReasons, userId, clientId, recipientId, booking, latest, fill, draft, reactivationId, prospectEmail, groupId, senderNames,draftKey }: {
  messages: ChatMessage[];
  reviewLinks: Record<string, string>;
  privateReasons?: Record<string, string>;
  userId: string;
  clientId?: string;
  recipientId?: string;
  booking?: { id: string; starts_at: string } | null;
  latest: boolean;
  fill?: boolean;
  draft?: string;
  reactivationId?: string;
  prospectEmail?: boolean;
  groupId?: string;
  senderNames?: Record<string,string>;
  draftKey?:string;
}) {
  const router = useRouter();
  const feedRouter = useRef(router);
  useEffect(()=>{feedRouter.current=router;},[router]);
  const knownChanges=useRef(new Set(initialMessages.map(m=>m.id))); 
  const history = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const draftRevision = useRef(0);
  const followLatest = useRef(true);
  const [messages,setMessages]=useState(initialMessages);
  const [resolvedLinks,setResolvedLinks]=useState(reviewLinks);
  const [reasons,setReasons]=useState(privateReasons);
  useEffect(()=>setReasons(privateReasons),[privateReasons]);
  useEffect(()=>setResolvedLinks(reviewLinks),[reviewLinks]);
  useEffect(()=>setMessages(current=>latest?mergeChatMessages(current,initialMessages):initialMessages),[initialMessages,latest]);
  const lastMessageId = messages.at(-1)?.id;
  const requestId=useRef<{id:string;text:string}|null>(null);
  const sending=useRef(false);
  const touchSend=useRef(false);
  const mounted=useRef(true);
  const refreshFeed=useRef<()=>void>(()=>{});
  const previousDraft=useRef(draftKey);
  const [connection,setConnection]=useState("");
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
  const [body, setBody] = useState(draft ?? "");
  const [alertId, setAlertId] = useState(reactivationId);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  useLayoutEffect(() => {
    const field = composer.current;
    if (!fill || !field) return;
    // Safari versions without field-sizing keep rows=1 even on a long draft.
    if (!CSS.supports("field-sizing", "content")) {
      field.style.height = "auto";
      field.style.height = (field.scrollHeight + field.offsetHeight - field.clientHeight) + "px";
    }
    // Keep an edit in the middle where it is. Only follow the end while typing there.
    if (field.selectionStart === body.length && document.activeElement === field) {
      field.scrollTop = field.scrollHeight;
    }
  }, [body, fill]);
  useEffect(() => {
    const field = composer.current;
    if (!fill || !field || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (document.activeElement === field && field.selectionStart === field.value.length) {
        field.scrollTop = field.scrollHeight;
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [fill]);
  useEffect(()=>{if(draftKey&&draftKey!==previousDraft.current&&!sending.current){setBody(draft??"");requestId.current=null;}previousDraft.current=draftKey;},[draftKey,draft]);
  useEffect(()=>setAlertId(reactivationId),[reactivationId]);
  const unreadIds = messages.filter(m => m.sender_id !== userId && !m.read_at).map(m => m.id).join(",");

  useEffect(()=>{let reading=false;function mark(){if(!unreadIds||reading||document.visibilityState!=="visible")return;reading=true;const ids=unreadIds.split(",");void (groupId?markGroupRead(groupId,ids):markChatRead(clientId,ids,recipientId)).catch(()=>{}).finally(()=>{reading=false;});}mark();document.addEventListener("visibilitychange",mark);return()=>document.removeEventListener("visibilitychange",mark);},[clientId,unreadIds,recipientId,groupId]);

  const feedUrl=chatFeedUrl({clientId,recipientId,groupId});
  useEffect(()=>{
    if(!latest)return;let active=true,timer=0,controller:AbortController|null=null,failures=0,queued=false;
    const schedule=()=>{clearTimeout(timer);if(active)timer=window.setTimeout(pull,Math.min(30000,12000*Math.max(1,failures)));};
    async function pull(){if(!active||document.visibilityState!=="visible")return;if(controller){queued=true;return;}if(!navigator.onLine){setConnection("Sem ligação. O texto fica aqui até poderes enviar.");schedule();return;}
      controller=new AbortController();const timeout=window.setTimeout(()=>controller?.abort(),10000);
      try {
        const response=await fetch(feedUrl,{credentials:"same-origin",cache:"no-store",signal:controller.signal});
        if(!response.ok)throw Error(String(response.status));
        const data=await response.json();
        if(!Array.isArray(data.messages))throw Error("Invalid feed");
        if(active){
          const changed=data.messages.filter((m:ChatMessage)=>!knownChanges.current.has(m.id)&&/^(Pedido de reagendamento|Alternativa proposta|Reagendamento aceite|Pedido recusado|Pedido retirado) · /.test(m.body));
          if(changed.length){
            changed.forEach((m:ChatMessage)=>knownChanges.current.add(m.id));
            feedRouter.current.refresh();
          }
          setMessages(current=>mergeChatMessages(current,data.messages));
          if(data.reviewLinks&&typeof data.reviewLinks==="object")setResolvedLinks(data.reviewLinks);
          setReasons(data.privateReasons);
          setConnection("");failures=0;
        }
      }
      catch{if(active&&document.visibilityState==="visible"){failures++;setConnection("Não foi possível atualizar. A tentar restabelecer a ligação…");}}
      finally{clearTimeout(timeout);controller=null;if(active&&queued&&document.visibilityState==="visible"){queued=false;timer=window.setTimeout(pull,0);}else schedule();}
    }
    function resume(){if(document.visibilityState==="visible"){clearTimeout(timer);void pull();}else{clearTimeout(timer);controller?.abort();}}
    function offline(){setConnection("Sem ligação. O texto fica aqui até poderes enviar.");}
    refreshFeed.current=()=>{clearTimeout(timer);void pull();};schedule();document.addEventListener("visibilitychange",resume);window.addEventListener("online",resume);window.addEventListener("offline",offline);window.addEventListener("leap:chat-update",resume);
    return()=>{active=false;clearTimeout(timer);controller?.abort();refreshFeed.current=()=>{};document.removeEventListener("visibilitychange",resume);window.removeEventListener("online",resume);window.removeEventListener("offline",offline);window.removeEventListener("leap:chat-update",resume);};
  },[feedUrl,latest]);

  useLayoutEffect(() => {
    const viewport = history.current;
    if (viewport && latest && followLatest.current) viewport.scrollTop = viewport.scrollHeight;
  }, [lastMessageId, latest]);

  useEffect(()=>{const viewport=history.current;if(!viewport||typeof ResizeObserver==="undefined")return;let frame=0;const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(latest&&followLatest.current)viewport.scrollTop=viewport.scrollHeight;});});observer.observe(viewport);return()=>{observer.disconnect();cancelAnimationFrame(frame);};},[latest]);

  const today = dayKey.format(new Date());
  // Subtract a calendar day from Lisbon's date, even across clock changes.
  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  return (
    <div className={fill ? "flex min-h-0 flex-1 flex-col" : undefined}>
      <div ref={history} tabIndex={0} aria-label="Histórico da conversa"
        onScroll={event => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          followLatest.current = scrollHeight - scrollTop - clientHeight < 80;
        }}
        className={`overflow-y-auto overscroll-contain px-3 py-4 sm:px-5 ${fill ? "min-h-0 flex-1" : "min-h-32 max-h-[min(52dvh,32rem)]"}`}>
        {messages.length ? (
          <ol aria-label="Mensagens da conversa">
            {messages.map((message, index) => {
              const mine = message.sender_id === userId;
              const reviewLink = message.booking_id ? resolvedLinks[message.booking_id] : undefined;
              const rescheduled = message.rescheduled_from && message.booking_starts_at;
              const body = rescheduled
                ? (message.body.startsWith("Sessão reagendada\n\n") ? message.body.slice("Sessão reagendada\n\n".length) : "")
                : message.body;
              const date = new Date(message.created_at);
              const day = dayKey.format(date);
              const previous = messages[index - 1];
              const newDay = !previous || dayKey.format(new Date(previous.created_at)) !== day;
              const grouped = !newDay && previous.sender_id === message.sender_id;

              return (
                <li key={message.id} className={grouped ? "mt-1" : "mt-3 first:mt-0"}>
                  {newDay && (
                    <p className="mx-auto mb-3 w-fit rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-ink-600 dark:bg-white/10 dark:text-bone-100">
                      {day === today ? "Hoje" : day === yesterday ? "Ontem" : dayLabel.format(date)}
                    </p>
                  )}
                  <div className={`w-fit max-w-[88%] rounded-2xl px-3 py-2 shadow-sm ${
                    mine
                      ? "ml-auto rounded-br-sm bg-gold-100 text-ink-900 dark:bg-[#3f3314] dark:text-bone-50"
                      : "mr-auto rounded-bl-sm bg-white text-ink-900 dark:bg-ink-800 dark:text-bone-50"
                  }`}>
                    {groupId && !mine && !grouped && <p className="mb-1 text-xs font-bold text-gold-700 dark:text-gold-300">{senderNames?.[message.sender_id] ?? "LEAP"}</p>}
                    <span className="sr-only">{mine ? "Tu" : clientId ? "Cliente" : "Treinador"}: </span>
                    {message.rescheduled_from && message.booking_starts_at ? (
                      <div className="mb-1 rounded-md border-l-2 border-gold-500 bg-black/5 px-2 py-1 text-xs dark:bg-white/5">
                        <strong className="block">Sessão reagendada</strong>
                        <span>De <del>{formatDateTime(message.rescheduled_from)}</del>{" "}</span>
                        <span>para <strong>{formatDateTime(message.booking_starts_at)}</strong></span>
                      </div>
                    ) : message.booking_starts_at && (
                      <p className="mb-1 rounded-md border-l-2 border-gold-500 bg-black/5 px-2 py-1 text-xs font-medium dark:bg-white/5">
                        {message.kind !== "message" && (
                          <strong className="block">{message.kind === "cancellation" ? "Cancelamento de treino" : "Decisão sobre o cancelamento"}</strong>
                        )}
                        Treino de {formatDateTime(message.booking_starts_at)}
                      </p>
                    )}
                    {body && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{body}</p>}
                    {message.kind === "cancellation" && reasons?.[message.id] && (
                      <div className="mt-2 border-t border-current/15 pt-2 text-sm">
                        <strong className="block text-xs">Justificação · Só para o PT</strong>
                        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{reasons[message.id]}</p>
                      </div>
                    )}
                    {message.kind === "cancellation" && reviewLink && (
                      <Link href={reviewLink} className="mt-2 inline-block text-sm font-semibold underline">Rever devolução da sessão</Link>
                    )}
                    <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[10px] text-ink-600 dark:text-bone-100/70">
                      <time dateTime={message.created_at}>{messageTime.format(date)}</time>
                      {mine && !groupId && (message.read_at
                        ? <CheckCheck size={14} role="img" aria-label="Lida" className="text-gold-700 dark:text-gold-300" />
                        : <Check size={14} role="img" aria-label="Enviada" />)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : <p className="py-6 text-center text-sm text-ink-500">Envia uma mensagem para começar a conversa.</p>}
      </div>
      {latest && (
        <form data-chat-dirty={body.trim()||pending?"true":undefined} data-chat-composer={fill ? "full" : undefined} className={`shrink-0 space-y-2 border-t border-ink-900/10 py-2.5 dark:border-white/10 ${fill ? "-mx-4 px-4 md:mx-0 md:px-1" : "px-1"}`} onSubmit={event => {
          event.preventDefault();
          if (sending.current || pending || !body.trim()) return;
          const sentBody=body.trim();
          const submittedRevision = draftRevision.current;
          const id=requestId.current?.text===sentBody?requestId.current.id:crypto.randomUUID();
          requestId.current={id,text:sentBody};
          sending.current=true;
          setError("");
          const form = new FormData();
          form.set("requestId",id);
          form.set("body",sentBody);
          if (clientId) form.set("clientId", clientId);
          if (recipientId) form.set("recipientId", recipientId);
          if (alertId) form.set("reactivationId", alertId);
          if (prospectEmail) form.set("prospectEmail", "1");
          if (booking) form.set("bookingId", booking.id);
          startTransition(async () => {
            try {
              let timeout:ReturnType<typeof setTimeout>|undefined;
              const result=await Promise.race([groupId?sendGroupChatMessage(groupId,id,sentBody):sendChatMessage(form),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error("timeout")),20000);})]).finally(()=>clearTimeout(timeout));
              if(!mounted.current)return;
              if (result.error) { setError(result.error); return; }
              requestId.current = null;
              followLatest.current = true;
              if (draftRevision.current === submittedRevision) setBody(current=>current===body?"":current);
              if (prospectEmail && clientId && "emailStatus" in result) {
                const sent = result.emailStatus === "sent";
                window.dispatchEvent(new CustomEvent("leap:toast", { detail: {
                  kind: sent ? "success" : "info",
                  title: sent ? "Mensagem e email enviados" : result.emailStatus === "disabled" ? "Mensagem enviada · email desativado pelo cliente" : "Mensagem enviada · email em fila para envio",
                } }));
                router.replace(`/admin/mensagens?cliente=${clientId}`);
              }
              if (alertId && clientId) {
                setAlertId(undefined);
                router.replace(`/admin/mensagens?cliente=${clientId}`);
              }
              refreshFeed.current();
            } catch { if(mounted.current)setError("Não foi possível confirmar o envio. O texto foi mantido; podes tentar novamente."); }
            finally{sending.current=false;}
          });
        }}>
          {fill && <style>{`
            @media (max-width: 767px) {
              main:has([data-chat-composer="full"]) { padding-bottom: 0; }
            }
          `}</style>}
          {alertId && <p className="text-xs font-semibold">Rascunho de reativação · podes editar antes de enviar</p>}
          {prospectEmail && <p className="text-xs font-semibold text-gold-700 dark:text-gold-300">Este convite será enviado no chat e por email.</p>}
          {booking && <p className="text-xs font-semibold">Sobre o treino de {formatDateTime(booking.starts_at)}</p>}
          <div className="flex items-end gap-2">
            {pending&&<span role="status" className="sr-only">A enviar…</span>}
            <label htmlFor="chat-body" className="sr-only">Mensagem</label>
            <textarea ref={composer} id="chat-body" rows={1} required maxLength={2000}
              className="min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-ink-900/10 bg-white px-3 py-2.5 text-base leading-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500 dark:border-white/10 dark:bg-ink-800"
              style={{ fieldSizing: "content", maxHeight: "7rem" }}
              placeholder="Escreve uma mensagem…" value={body}
              onChange={event => { draftRevision.current++; setBody(event.target.value); }} />
            <button type="submit" onPointerDown={event=>{touchSend.current=document.activeElement===composer.current;if(touchSend.current)event.preventDefault();}} onPointerUp={event=>{if(touchSend.current){touchSend.current=false;event.preventDefault();event.currentTarget.form?.requestSubmit();}}} onPointerCancel={()=>{touchSend.current=false;}} aria-label={pending ? "A enviar…" : "Enviar mensagem"}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-gold-400 text-ink-900 hover:bg-gold-300 disabled:opacity-45"
              disabled={pending || !body.trim()}>
              <Send size={18} aria-hidden="true" className={pending?"motion-safe:animate-pulse":undefined} />
            </button>
          </div>
          {connection&&<p role="status" className="px-2 text-xs text-ink-500">{connection} <button type="button" className="min-h-9 font-semibold text-gold-700 dark:text-gold-300" onClick={()=>refreshFeed.current()}>Tentar agora</button></p>}

          {error && <p role="alert" className="px-2 text-sm text-red-600 dark:text-red-300">{error}</p>}
        </form>
      )}
    </div>
  );
}
