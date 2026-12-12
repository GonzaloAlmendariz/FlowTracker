/* Inicio › Por resolver (plan 2027, fase 5; investigación de distribución):
 * lo único de la app que pide una acción HOY, arriba y en un solo lugar.
 *
 *   · los fijos atrasados o de hoy, con «Registrar este gasto», «Llegó» y
 *     «Omitir esta fecha» ahí mismo (antes vivían en Plan › Fijos, tres
 *     pantallas más abajo);
 *   · los estados de cuenta vencidos sin pagar;
 *   · lo que alguien te debe (por cobrar);
 *   · volver después de una pausa: si hace semanas que no se registra nada,
 *     retomar desde el saldo de hoy en vez de reconstruir los meses.
 *
 * Sin nada pendiente no dibuja nada: un «todo en orden» que nadie pidió es
 * ruido en la pantalla que más se abre. */

import { useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import type { RouteId } from "../navigation";
import { todayISO } from "../data/dates";
import { formatMoney } from "../data/money";
import { receivables, registrationPause, upcomingDues } from "../data/selectors";
import { dayMonthMaybeYear } from "../data/format";
import { RetakeSheet } from "./RetakeSheet";
import { upcomingPayments } from "../data/readings";
import { DuesBlock } from "./Recurrences";
import { IconOpen } from "../visual-kit/icons";
import { PorRevisar, type PorRevisarHousehold } from "./PorRevisar";
import type { DisplayCategory } from "../state/display";
import { quickCaptureInbox, unrecordedGaps } from "../data/selectors";

export function PorResolver({ doc, canRetake = true, onNavigate, onNotify, revisar }: {
  doc: ProfileDocument;
  /** Inicio › Por revisar: lo registrado con el formulario corto y lo sin
   *  registrar de un punto de partida. Vive aquí, en la misma región, para
   *  que Inicio tenga un solo lugar de pendientes. */
  revisar?: {
    categories: DisplayCategory[];
    household?: PorRevisarHousehold;
    onEdit?: (movementId: string) => void;
    onNotify?: (message: string, undoable?: boolean) => void;
  };
  /** La casa no retoma desde un saldo (ver `store.retakeFrom`). */
  canRetake?: boolean;
  onNavigate: (route: RouteId, tab?: string) => void;
  onNotify?: (message: string) => void;
}) {
  const today = todayISO();
  const [retaking, setRetaking] = useState(false);
  const pausa = useMemo(() => (canRetake ? registrationPause(doc, today) : null), [canRetake, doc, today]);
  const vencidas = useMemo(
    () => upcomingPayments(doc, today, 0).filter((payment) => payment.kind === "tarjeta" && payment.overdue),
    [doc, today]
  );
  const porCobrar = useMemo(() => receivables(doc).filter((item) => item.pendingMinor > 0), [doc]);
  const hayGasto = upcomingDues(doc, today, 0, 3, "expense").some((due) => due.overdue || due.daysAway <= 0);
  const hayIngreso = upcomingDues(doc, today, 0, 3, "income").some((due) => due.overdue || due.daysAway <= 0);

  const cobrarPorMoneda = new Map<string, number>();
  for (const item of porCobrar) cobrarPorMoneda.set(item.currency, (cobrarPorMoneda.get(item.currency) ?? 0) + item.pendingMinor);
  const cobrarTexto = [...cobrarPorMoneda.entries()].map(([currency, minor]) => formatMoney(minor, currency)).join(" · ");
  const quienes = [...new Set(porCobrar.map((item) => item.owedBy).filter(Boolean))].slice(0, 3).join(", ");

  const hayRevisar = Boolean(revisar) && (quickCaptureInbox(doc).length > 0 || unrecordedGaps(doc).length > 0);
  if (!pausa && !hayGasto && !hayIngreso && vencidas.length === 0 && porCobrar.length === 0 && !hayRevisar) return null;

  return (
    <div className="por-resolver" aria-label="Por resolver" role="region">
      {pausa && (
        <ul className="por-resolver-links">
          <li>
            <button type="button" className="retake-link" onClick={() => setRetaking(true)} aria-haspopup="dialog">
              <span><strong>Retomar desde hoy</strong><small>Escribe tus saldos de hoy y sigue desde ahí, sin reconstruir {pausa.days >= 60 ? "esos meses" : "esas semanas"}. Lo último registrado es del {dayMonthMaybeYear(pausa.lastDate, today)}</small></span>
              <b>{pausa.days} días</b>
              <IconOpen size={14} aria-hidden="true" />
            </button>
          </li>
        </ul>
      )}
      <RetakeSheet doc={doc} open={retaking} onClose={() => setRetaking(false)} onDone={onNotify} />
      {hayGasto && <DuesBlock doc={doc} type="expense" daysAhead={0} onlyDue limit={3} title="Por confirmar" onNotify={onNotify} />}
      {hayIngreso && <DuesBlock doc={doc} type="income" daysAhead={0} onlyDue limit={3} title="¿Llegó?" onNotify={onNotify} />}
      {(vencidas.length > 0 || porCobrar.length > 0) && (
        <ul className="por-resolver-links">
          {vencidas.map((payment) => (
            <li key={payment.id}>
              <button type="button" onClick={() => onNavigate("tarjetas", "tarjetas")}>
                <span><strong>{payment.label}</strong><small>Estado de cuenta vencido, sin pago registrado</small></span>
                <b>{formatMoney(payment.amountMinor, payment.currency)}</b>
                <IconOpen size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
          {porCobrar.length > 0 && (
            <li>
              <button type="button" onClick={() => onNavigate("cuentas", "resumen")}>
                <span><strong>Por cobrar</strong><small>{quienes ? `Pendiente de ${quienes}` : `${porCobrar.length} ${porCobrar.length === 1 ? "gasto" : "gastos"} por otra persona`}</small></span>
                <b>{cobrarTexto}</b>
                <IconOpen size={14} aria-hidden="true" />
              </button>
            </li>
          )}
        </ul>
      )}
      {revisar && <PorRevisar doc={doc} {...revisar} />}
    </div>
  );
}
