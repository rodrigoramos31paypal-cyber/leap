
"use client";

// ════════════════════════════════════════════════════════════════
// RescheduleDialog · confirmação do drag-and-drop. Ouve o evento
// `agenda:reschedule` (disparado pelo BookingBlock ao largar) e pergunta
// se o cliente deve ser notificado antes de aplicar o reagendamento.
// ════════════════════════════════════════════════════════════════
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { RecordSubmissionModal } from "@/components/record-submission-modal";
import { agendaMinute } from "@/lib/agenda-form-model";
import { lisbonInstant, validDay } from "@/lib/my-day-model";
import {respondChange} from "@/lib/change-actions";
import { rescheduleBookingAdminAction } from "./actions";

type Detail = {
  bookingId: string;
  clientName: string;
  durationMin: number;
  fromLabel: string;
  newDateIso: string;
  newTime: string;
};

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MONTHS = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function prettyDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function RescheduleDialog() {
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState("");
  const [ask,setAsk]=useState(true);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Pedido de confirmação pendente: "overlap" (sobrepõe outra sessão) ou
  // "busy" (cai sobre um horário ocupado). null = sem confirmação pendente.
  const [confirmKind, setConfirmKind] = useState<"overlap" | "busy" | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);

  useEffect(() => {
    function onReschedule(e: Event) {
      if (submitting.current) return;
      const d = (e as CustomEvent).detail as Detail;
      if (!d || !validDay(d.newDateIso) || agendaMinute(d.newTime) === null || !Number.isInteger(d.durationMin) || d.durationMin <= 0) return;
      setDetail(d);
      setAsk(true);setNotify(true);
      setMessage("");
      setError(null);
      setConfirmKind(null);
    }
    window.addEventListener("agenda:reschedule", onReschedule as EventListener);
    return () => window.removeEventListener("agenda:reschedule", onReschedule as EventListener);
  }, []);

  useEffect(() => {
    if (!detail) return;
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting.current) setDetail(null);
    }
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [detail]);

  if (!detail) return null;

  function doReschedule(force: boolean) {
    if (!detail || submitting.current || pending) return;
    if (ask && message.length > 700) {
      setError("Encurta a mensagem do pedido para 700 caracteres.");
      return;
    }
    submitting.current = true;
    setError(null);
    startTransition(async () => {
      try {
      // Interpret the selected wall-clock in Lisbon, independent of the iPhone timezone.
      const startsAtIso = lisbonInstant(detail.newDateIso, detail.newTime);
      if(ask){
        const issue=await respondChange(detail.bookingId,"ask",startsAtIso,message);
        if(issue){setError(issue);return}
        setDetail(null);router.refresh();return;
      }
      const res = await rescheduleBookingAdminAction({
        bookingId: detail.bookingId,
        startsAtIso,
        durationMin: detail.durationMin,
        notify,
        message: notify ? message : undefined,
        force,
      });
      if (res?.busy) {
        // Cai sobre um horário ocupado → pede confirmação (não fecha).
        setConfirmKind("busy");
        return;
      }
      if (res?.conflict) {
        // Vai sobrepor outra sessão → pede confirmação (não fecha).
        setConfirmKind("overlap");
        return;
      }
      if (res?.error) {
        setError(res.error);
        return;
      }
      if (!res?.ok) {setError("Não foi possível confirmar a mudança. Consulta a agenda.");return;}
      setConfirmKind(null);
      setDetail(null);
      router.refresh();
      } catch { setError("Não foi possível confirmar a operação. Verifica a agenda antes de repetir."); }
      finally { submitting.current = false; }
    });
  }

  return (
    <RecordSubmissionModal heading="Reagendar sessão" closeLabel="Fechar reagendamento" variant="task" onClose={() => {if(!submitting.current)setDetail(null)}}>
        <div className="mb-4 rounded-lg border border-ink-900/10 bg-bone-50 p-3 text-sm dark:border-white/10 dark:bg-ink-900">
          {detail.clientName && (
            <div className="font-semibold">{detail.clientName}</div>
          )}
          <div className="mt-0.5 text-ink-600">
            Mover para <span className="font-semibold text-ink-900 dark:text-bone-50">{prettyDate(detail.newDateIso)}</span>{" "}
            às <span className="font-semibold tabular-nums text-ink-900 dark:text-bone-50">{detail.newTime}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-3">{[true,false].map(flag=><button type="button" disabled={pending} key={String(flag)} aria-pressed={ask===flag} className={ask===flag?"btn-primary":"btn-outline"} onClick={()=>{setAsk(flag);setConfirmKind(null);setError(null)}}>{flag?"Solicitar reagendamento":"Reagendar diretamente"}</button>)}</div>
        {ask?<p className="mb-3 text-sm">A sessão mantém-se até à confirmação. Reserva até 24 h, no máximo até 5 minutos antes do primeiro horário. Em grupo, todos veem a mensagem e a primeira resposta decide.</p>:<label className="mb-4 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={notify}
            disabled={pending}
            onChange={(e) => setNotify(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-ink-900/30"
          />
          <span>
            <span className="font-medium">Notificar o cliente</span>
            <span className="block text-[11px] text-ink-500">
              Envia notificação na app, push e email com o novo horário. Desligado = mudança silenciosa.
            </span>
          </span>
        </label>}

        {(ask||notify) && (
          <label className="mb-4 block text-sm font-medium">
            Mensagem no chat (opcional)
            <textarea
              className="input mt-1 w-full"
              rows={2}
              maxLength={ask ? 700 : 1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={pending}
              placeholder="Escreve uma mensagem sobre o novo horário…"
            />
          </label>
        )}

        {error && (
          <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-200">
            {error}
          </div>
        )}

        {confirmKind ? (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <p>
              {confirmKind === "busy" ? (
                <>
                  Este horário está <span className="font-semibold">ocupado</span>.
                  Reagendar para cima à mesma?
                </>
              ) : (
                <>
                  Este horário <span className="font-semibold">vai sobrepor outra sessão</span>.
                  Reagendar à mesma?
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmKind(null)}
                disabled={pending}
                className="btn-outline"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => doReschedule(true)}
                disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <CalendarClock size={16} />
                {pending ? "A reagendar…" : "Sim, reagendar à mesma"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setDetail(null)} disabled={pending} className="btn-outline">
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => doReschedule(false)}
              disabled={pending}
              className="btn-primary inline-flex items-center gap-1.5"
            >
              <CalendarClock size={16} />
              {pending ? (ask?"A enviar…":"A reagendar…") : ask?"Enviar pedido":"Reagendar"}
            </button>
          </div>
        )}
    </RecordSubmissionModal>
  );
}
