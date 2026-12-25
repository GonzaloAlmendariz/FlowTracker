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
import { quickCaptureInbox, gapsToReview } from "../data/selectors";
import { llegoTarde } from "../data/llegoTarde";

const TOPE_VENCIDAS = 3;
const TOPE_FIJOS = 3;

/** Lo que espera una acción hoy, contado igual en el aviso y en la lista. */
const pendientesDe = (doc: ProfileDocument, today: string, alreadyShown: readonly { ruleId: string; dueOn: string }[] = []) => {
  const fijos = (type: "expense" | "income") => upcomingDues(doc, today, 0, 3, type).filter((due) => (due.overdue || due.daysAway <= 0)
    && !(due.missedCount <= 1 && alreadyShown.some((row) => row.ruleId === due.ruleId && row.dueOn === due.dueOn))).length;
  // La deuda en negociación va bajo «Disponible hoy», no entre lo que espera una acción.
  const vencidas = upcomingPayments(doc, today, 0).filter((payment) => payment.kind !== "recurrente" && payment.overdue && !payment.aside);
  /* Una tarjeta con deuda en soles y en dólares es UNA fila con los dos montos. */
  const tarjetas = juntarMonedasDeTarjeta(vencidas.filter((payment) => payment.kind === "tarjeta"));
  const prestamos = vencidas.filter((payment) => payment.kind === "prestamo" && !payment.agreement);
  const acuerdos = vencidas.filter((payment) => payment.agreement);
  const porCobrar = receivables(doc).filter((item) => item.pendingMinor > 0);
  const gastos = fijos("expense"), ingresos = fijos("income");
  return { gastos, ingresos, vencidas, tarjetas, prestamos, acuerdos, porCobrar, total: gastos + ingresos + tarjetas.length + prestamos.length + acuerdos.length + (porCobrar.length ? 1 : 0) };
};

/** En Inicio, bajo lo disponible: cuántos pendientes hay y un botón que abre
 *  la lista en su hoja. Sin pendientes no está, como el aviso de «Por anotar». */
export function PendientesAviso({ doc, today = todayISO(), alreadyShown, onOpen }: { doc: ProfileDocument; today?: string; /** Los ingresos que ya se registran en «Disponible hoy»: no se piden dos veces. */ alreadyShown?: readonly { ruleId: string; dueOn: string }[]; onOpen?: () => void }) {
  const pendientes = useMemo(() => pendientesDe(doc, today, alreadyShown), [doc, today, alreadyShown]);
  if (pendientes.total === 0) return null;
  const vencido = new Map<string, number>();
  for (const payment of pendientes.vencidas) vencido.set(payment.currency, (vencido.get(payment.currency) ?? 0) + payment.amountMinor);
  const monto = [...vencido].map(([currency, minor]) => formatMoney(minor, currency)).join(" y ");
  return (
    <section className="por-anotar-aviso" aria-label="Pendientes">
      <p><strong>{pendientes.total} {pendientes.total === 1 ? "pendiente" : "pendientes"} por resolver</strong>{monto && <span>{monto} vencidos</span>}</p>
      <button type="button" className="button-secondary" onClick={onOpen} aria-haspopup="dialog">Revisar</button>
    </section>
  );
}

export function PorResolver({ doc, parte, canRetake = true, onNavigate, onNotify, revisar, atajosEnOtroPerfil }: {
  doc: ProfileDocument;
  /** En el Inicio corto la lista vive en una hoja («lista») y en la página sólo
   *  va lo que no se cuenta ahí («resto»): retomar y lo que falta revisar. */
  parte?: "lista" | "resto";
  /** Inicio › Por revisar: lo registrado con el formulario corto y lo sin
   *  registrar de un punto de partida. Vive aquí, en la misma región, para
   *  que Inicio tenga un solo lugar de pendientes. */
  revisar?: {
    categories: DisplayCategory[];
    household?: PorRevisarHousehold;
    onEdit?: (movementId: string) => void;
    onNotify?: (message: string, undoable?: boolean) => void;
  };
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
  /* Un solo pago abierto en toda la tarjeta, sea gasto o ingreso. */
  const [abierta, setAbierta] = useState<"gastos" | "ingresos">("gastos");
  const [todosLosFijos, setTodosLosFijos] = useState(false);
  const todos = useMemo(() => pendientesDe(doc, today), [doc, today]);
  /* En la página no se repite lo que está en su hoja. */
  const pendientes: typeof todos = parte === "resto" ? { total: 0, gastos: 0, ingresos: 0, vencidas: [], porCobrar: [], tarjetas: [], prestamos: [], acuerdos: [] } : todos;
  const { porCobrar, tarjetas: tarjetasVencidas, prestamos: prestamosVencidos, acuerdos: acuerdosVencidos } = pendientes;

  const cobrarPorMoneda = new Map<string, number>();
  for (const item of porCobrar) cobrarPorMoneda.set(item.currency, (cobrarPorMoneda.get(item.currency) ?? 0) + item.pendingMinor);
  const cobrarTexto = [...cobrarPorMoneda.entries()].map(([currency, minor]) => formatMoney(minor, currency)).join(" · ");
  const quienes = [...new Set(porCobrar.map((item) => item.owedBy).filter(Boolean))].slice(0, 3).join(", ");

  const titleId = parte === "lista" ? "por-resolver-lista" : "por-resolver-title";
  const hayRevisar = Boolean(revisar) && (quickCaptureInbox(doc).length > 0 || gapsToReview(doc).length > 0 || llegoTarde(doc).length > 0);
  const enOtroPerfil = parte !== "lista" && atajosEnOtroPerfil && atajosEnOtroPerfil.cantidad > 0 ? atajosEnOtroPerfil : undefined;
  if (parte === "lista" && pendientes.total === 0) return <p className="home-task-note">Sin pendientes.</p>;
  if (!pausa && pendientes.total === 0 && !hayRevisar && !enOtroPerfil) return null;

  /* 2026-12-12, Gonzalo en 3.1.0: «se ve tan mal y acumulado». Era una pila
     de tarjetas sueltas: el aviso de retomar, una tarjeta por cada estado de
     cuenta vencido con la misma frase dos veces cada una. Ahora es UNA
     sección con su cuenta: retomar como aviso arriba, y debajo grupos densos
     que dicen el motivo una sola vez, con «Ver las N» pasadas tres filas. */
  const total = pendientes.total + (enOtroPerfil ? 1 : 0);

  return (
    <section className="por-resolver" aria-labelledby={titleId}>
      {total > 0 && (
        <header className="por-resolver-head">
          <h2 id={titleId} tabIndex={-1}>Por resolver</h2>
          <span className="por-resolver-count" aria-label={`${total} ${total === 1 ? "pendiente" : "pendientes"}`}>{total}</span>
        </header>
      )}
      {total === 0 && <h2 id={titleId} className="sr-only">Por resolver</h2>}
      {pausa && parte !== "lista" && (
        <button type="button" className="retake-banner" onClick={() => setRetaking(true)} aria-haspopup="dialog">
          <span className="retake-banner-copy">
            <strong>Actualizar saldos</strong>
            <small>Desde el {dayMonthMaybeYear(pausa.lastDate, today)} no hay movimientos registrados. Con tus saldos de hoy se retoma el registro.</small>
          </span>
          <span className="retake-banner-go">Empezar</span>
        </button>
      )}
      <RetakeSheet doc={doc} open={retaking} onClose={() => setRetaking(false)} onDone={onNotify} />
      {total > 0 && (
        <div className="por-resolver-card">
          {pendientes.gastos > 0 && <DuesBlock doc={doc} type="expense" daysAhead={0} onlyDue limit={todosLosFijos ? undefined : TOPE_FIJOS} active={abierta === "gastos" || pendientes.ingresos === 0} onOpen={() => setAbierta("gastos")} title="Fijos por confirmar" onNotify={onNotify} />}
          {pendientes.gastos > TOPE_FIJOS && (
            <button type="button" className="button-secondary por-resolver-all" aria-expanded={todosLosFijos} onClick={() => setTodosLosFijos((v) => !v)}>{todosLosFijos ? "Ver menos" : `Ver los ${pendientes.gastos} fijos`}</button>
          )}
          {pendientes.ingresos > 0 && <DuesBlock doc={doc} type="income" daysAhead={0} onlyDue active={abierta === "ingresos" || pendientes.gastos === 0} onOpen={() => setAbierta("ingresos")} title="Ingresos por confirmar" onNotify={onNotify} />}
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
                    <span>Por cobrar<small>{quienes ? `De ${quienes}` : `${porCobrar.length} ${porCobrar.length === 1 ? "gasto" : "gastos"} por otra persona`}</small></span>
                    <b>{cobrarTexto}</b>
                    <IconOpen size={13} aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </section>
          )}
        </div>
      )}
      {revisar && parte !== "lista" && <PorRevisar doc={doc} {...revisar} />}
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
  /* Con una sola, la cabecera repetía el mismo monto dos renglones seguidos. */
  const single = payments.length === 1;
  return (
    <section className={`por-resolver-group ${single ? "is-single" : ""}`.trim()} aria-label={single ? title : undefined} aria-labelledby={single ? undefined : id}>
      {!single && (
        <header className="por-resolver-group-head">
          <h3 id={id}>{title}</h3>
          <b>{[...totals.entries()].map(([currency, minor]) => formatMoney(minor, currency)).join(" · ")}</b>
          <small>{reason}</small>
        </header>
      )}
      <ul className="por-resolver-rows">
        {visibles.map((payment) => {
          const count = payment.count ?? 1;
          const unit = payment.agreement ? "pagos" : payment.kind === "prestamo" ? "cuotas" : "estados";
          const since = `${!single ? "Desde" : payment.kind === "tarjeta" ? "Sin pagar desde" : "Vencido desde"} el ${dayMonthLabel(payment.date)}${count > 1 ? `, ${count}\u00a0${unit}` : `, ${-payment.daysAway} ${payment.daysAway === -1 ? "día" : "días"}`}`;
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
        <button type="button" className="button-secondary por-resolver-all" onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
          {verTodas ? "Ver menos" : `Ver ${unitAll(payments)}`}
        </button>
      )}
    </section>
  );
}
const unitAll = (payments: readonly UpcomingPayment[]) => `${payments[0]?.kind === "prestamo" ? "los" : "las"} ${payments.length}`;
