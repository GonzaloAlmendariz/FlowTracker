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
import { dayMonthLabel, dayMonthMaybeYear } from "../data/format";
import { RetakeSheet } from "./RetakeSheet";
import { juntarMonedasDeTarjeta, montosDelPago, upcomingPayments, type UpcomingPayment } from "../data/readings";
import { DuesBlock } from "./Recurrences";
import { IconOpen } from "../visual-kit/icons";
import { PorRevisar, type PorRevisarHousehold } from "./PorRevisar";
import type { DisplayCategory } from "../state/display";
import { quickCaptureInbox, unrecordedGaps } from "../data/selectors";
import { DesdeAtajos } from "./DesdeAtajos";
import type { BuzonSnapshot } from "../account/buzon";

const TOPE_VENCIDAS = 3;
const TOPE_FIJOS = 3;

export function PorResolver({ doc, canRetake = true, onNavigate, onNotify, revisar, atajos, atajosEnOtroPerfil }: {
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
  /** Lo que dejaron los atajos del iPhone (ADR-0012), con las categorías del
   *  libro para elegir. Sólo con perfil personal y sesión de cuenta. */
  atajos?: { estado: BuzonSnapshot; categories: DisplayCategory[]; onNotify?: (message: string, undoable?: boolean) => void };
  /** Desde el perfil de la casa: cuántos gastos del iPhone esperan en el
   *  personal, donde se anotan, y cómo ir allá. */
  atajosEnOtroPerfil?: { cantidad: number; onIr: () => void };
  /** La casa no retoma desde un saldo (ver `store.retakeFrom`). */
  canRetake?: boolean;
  onNavigate: (route: RouteId, tab?: string) => void;
  onNotify?: (message: string) => void;
}) {
  const today = todayISO();
  const [retaking, setRetaking] = useState(false);
  const pausa = useMemo(() => (canRetake ? registrationPause(doc, today) : null), [canRetake, doc, today]);
  const vencidas = useMemo(
    () => upcomingPayments(doc, today, 0).filter((payment) => payment.kind !== "recurrente" && payment.overdue),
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
  const nGastos = hayGasto ? upcomingDues(doc, today, 0, 3, "expense").filter((due) => due.overdue || due.daysAway <= 0).length : 0;
  const nIngresos = hayIngreso ? upcomingDues(doc, today, 0, 3, "income").filter((due) => due.overdue || due.daysAway <= 0).length : 0;
  const hayAtajos = (atajos?.estado.items.length ?? 0) > 0;
  const enOtroPerfil = atajosEnOtroPerfil && atajosEnOtroPerfil.cantidad > 0 ? atajosEnOtroPerfil : undefined;
  if (!pausa && !hayGasto && !hayIngreso && vencidas.length === 0 && porCobrar.length === 0 && !hayRevisar && !hayAtajos && !enOtroPerfil) return null;

  /* 2026-12-12, Gonzalo en 3.1.0: «se ve tan mal y acumulado». Era una pila
     de tarjetas sueltas: el aviso de retomar, una tarjeta por cada estado de
     cuenta vencido con la misma frase dos veces cada una. Ahora es UNA
     sección con su cuenta: retomar como aviso arriba, y debajo grupos densos
     que dicen el motivo una sola vez, con «Ver las N» pasadas tres filas. */
  /* Una tarjeta con deuda en soles y en dólares es UNA fila con los dos montos. */
  const tarjetasVencidas = juntarMonedasDeTarjeta(vencidas.filter((payment) => payment.kind === "tarjeta"));
  const prestamosVencidos = vencidas.filter((payment) => payment.kind === "prestamo" && !payment.agreement);
  const acuerdosVencidos = vencidas.filter((payment) => payment.agreement);
  const total = nGastos + nIngresos + tarjetasVencidas.length + prestamosVencidos.length + acuerdosVencidos.length + (porCobrar.length ? 1 : 0) + (enOtroPerfil ? 1 : 0);

  return (
    <section className="por-resolver" aria-labelledby="por-resolver-title">
      {total > 0 && (
        <header className="por-resolver-head">
          <h2 id="por-resolver-title">Por resolver</h2>
          <span className="por-resolver-count" aria-label={`${total} ${total === 1 ? "pendiente" : "pendientes"}`}>{total}</span>
        </header>
      )}
      {total === 0 && <h2 id="por-resolver-title" className="sr-only">Por resolver</h2>}
      {pausa && (
        <button type="button" className="retake-banner" onClick={() => setRetaking(true)} aria-haspopup="dialog">
          <span className="retake-banner-copy">
            <strong>Poner mis saldos al día</strong>
            <small>Desde el {dayMonthMaybeYear(pausa.lastDate, today)} no hay nada registrado. Escribe tus saldos de hoy y sigue desde ahí.</small>
          </span>
          <span className="retake-banner-go">Empezar</span>
        </button>
      )}
      <RetakeSheet doc={doc} open={retaking} onClose={() => setRetaking(false)} onDone={onNotify} />
      {total > 0 && (
        <div className="por-resolver-card">
          {hayGasto && <DuesBlock doc={doc} type="expense" daysAhead={0} onlyDue limit={TOPE_FIJOS} title="Fijos por confirmar" onNotify={onNotify} />}
          {hayIngreso && <DuesBlock doc={doc} type="income" daysAhead={0} onlyDue limit={TOPE_FIJOS} title="Ingresos por confirmar" onNotify={onNotify} />}
          <Vencidos id="pr-vencidas" payments={tarjetasVencidas} title={tarjetasVencidas.length === 1 ? "Tarjeta sin pagar" : `${tarjetasVencidas.length} tarjetas sin pagar`}
            reason="Estado de cuenta vencido, sin pago registrado." onOpen={() => onNavigate("tarjetas", "tarjetas")} />
          <Vencidos id="pr-prestamos" payments={prestamosVencidos} title={prestamosVencidos.length === 1 ? "Préstamo con cuotas vencidas" : `${prestamosVencidos.length} préstamos con cuotas vencidas`}
            reason="Sin pago registrado." onOpen={() => onNavigate("tarjetas", "prestamos")} />
          <Vencidos id="pr-acuerdos" payments={acuerdosVencidos} title={acuerdosVencidos.length === 1 ? "Acuerdo con pagos vencidos" : `${acuerdosVencidos.length} acuerdos con pagos vencidos`}
            reason="Sin pago registrado." onOpen={() => onNavigate("tarjetas", "prestamos")} />
          {enOtroPerfil && (
            <section className="por-resolver-group" aria-label="Por anotar">
              <ul className="por-resolver-rows">
                <li>
                  <button type="button" onClick={enOtroPerfil.onIr}>
                    <span>Por anotar<small>{enOtroPerfil.cantidad === 1 ? "Espera" : "Esperan"} en tu perfil personal.</small></span>
                    <b>{enOtroPerfil.cantidad}</b>
                    <IconOpen size={13} aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </section>
          )}
          {porCobrar.length > 0 && (
            <section className="por-resolver-group" aria-label="Por cobrar">
              <ul className="por-resolver-rows">
                <li>
                  <button type="button" onClick={() => onNavigate("cuentas", "resumen")}>
                    <span>Por cobrar<small>{quienes ? `Pendiente de ${quienes}` : `${porCobrar.length} ${porCobrar.length === 1 ? "gasto" : "gastos"} por otra persona`}</small></span>
                    <b>{cobrarTexto}</b>
                    <IconOpen size={13} aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </section>
          )}
        </div>
      )}
      {atajos && hayAtajos && <DesdeAtajos doc={doc} categories={atajos.categories} estado={atajos.estado} onNotify={atajos.onNotify} />}
      {revisar && <PorRevisar doc={doc} {...revisar} />}
    </section>
  );
}

/* Deudas vencidas del mismo tipo: el motivo se dice una vez arriba, y cada fila
 * desde cuándo y cuántas fechas van. */
function Vencidos({ id, title, reason, payments, onOpen }: { id: string; title: string; reason: string; payments: readonly UpcomingPayment[]; onOpen: () => void }) {
  const [verTodas, setVerTodas] = useState(false);
  if (payments.length === 0) return null;
  const totals = new Map<string, number>();
  for (const payment of payments) for (const monto of [payment, ...(payment.otrasMonedas ?? [])]) totals.set(monto.currency, (totals.get(monto.currency) ?? 0) + monto.amountMinor);
  const visibles = verTodas ? payments : payments.slice(0, TOPE_VENCIDAS);
  return (
    <section className="por-resolver-group" aria-labelledby={id}>
      <header className="por-resolver-group-head">
        <h3 id={id}>{title}</h3>
        <b>{[...totals.entries()].map(([currency, minor]) => formatMoney(minor, currency)).join(" · ")}</b>
        <small>{reason}</small>
      </header>
      <ul className="por-resolver-rows">
        {visibles.map((payment) => {
          const count = payment.count ?? 1;
          const unit = payment.agreement ? "pagos" : payment.kind === "prestamo" ? "cuotas" : "estados";
          const since = `Desde el ${dayMonthLabel(payment.date)} · ${-payment.daysAway} ${payment.daysAway === -1 ? "día" : "días"}${count > 1 ? ` · ${count} ${unit}` : ""}`;
          return (
            <li key={payment.id}>
              <button type="button" onClick={onOpen} aria-label={`${payment.label}: ${montosDelPago(payment)}. ${since}`}>
                <span>{payment.label}<small>{since}</small></span>
                {/* Una moneda por línea: en el teléfono las dos juntas no dejan sitio al nombre. */}
                <b>{montosDelPago(payment).split(" · ").map((monto) => <span key={monto}>{monto}</span>)}</b>
                <IconOpen size={13} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {payments.length > TOPE_VENCIDAS && (
        <button type="button" className="por-resolver-more" onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
          {verTodas ? "Ver menos" : `Ver ${unitAll(payments)}`}
        </button>
      )}
    </section>
  );
}
const unitAll = (payments: readonly UpcomingPayment[]) => `${payments[0]?.kind === "prestamo" ? "los" : "las"} ${payments.length}`;
