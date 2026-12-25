/* Capacidad de pago en Inicio (Gonzalo, 2026-12-22, maqueta aprobada).
 *
 * Va junto a «Disponible» y con el mismo tamaño: uno es el dinero de hoy, el
 * otro lo que se puede comprar con tarjeta según el sueldo que la paga. Las
 * tarjetas que paga un mismo sueldo comparten su monto, por eso van dentro de la
 * misma fila. Cada monto abre el detalle de lo que se paga con ese sueldo. */
import { useId, useMemo, useState } from "react";
import { capacityBreakdown, capacityOnDate, type CapacityCard, type CapacityConcept, type CapacityRow, type CapacityStage, type PaymentCapacity } from "../data/paymentCapacity";
import { FIGURES } from "../data/figures";
import { dayMonthLabel, monthName } from "../data/format";
import { formatMoney } from "../data/money";
import type { ProfileDocument } from "../data/model";
import { cardViews } from "../state/views";
import { IconOpen, IconPending } from "../visual-kit/icons";
import { Cifra } from "./Cifra";
import { DateField } from "./DateField";
import { RollingMoney } from "./RollingMoney";
import { cardTone } from "./CardCarousel";
import { DetailSheet, IssuerBadge, issuerMonogram } from "./TaskPrimitives";

/** «marzo», o «marzo (desde el 15 mar.)» si dos sueldos pagan ese mes. */
export const stageName = (stage: Pick<CapacityStage, "monthKey" | "sharesMonth" | "startDate">): string =>
  `${monthName(stage.monthKey)}${stage.sharesMonth ? ` (desde el ${dayMonthLabel(stage.startDate)})` : ""}`;

const paidWith = (stage: CapacityStage): string => (stage.current ? "Con tu saldo de hoy" : `Sueldo por recibir, ${dayMonthLabel(stage.startDate)}`);

/* El día y el mes no se separan al partir el renglón. */
const purchaseWindow = (card: CapacityCard): string => (card.from ? `desde ${dayMonthLabel(card.from)}` : `hasta ${dayMonthLabel(card.closeOn)}`).replace(/ (?=\S+$)/, "\u00a0");

const CONCEPTS: { id: CapacityConcept; label: string; tone: string }[] = [
  { id: "opening", label: "Saldo anterior", tone: "var(--color-data-income)" },
  { id: "income", label: "Ingresos", tone: "var(--color-data-income)" },
  { id: "house", label: "Casa", tone: "var(--color-data-housing)" },
  { id: "fixed", label: "Gastos fijos y suscripciones", tone: "var(--color-data-leisure)" },
  { id: "installments", label: "Cuotas", tone: "var(--color-data-outflow)" },
  { id: "purchases", label: "Compras con tarjeta", tone: "var(--color-data-inicio)" },
  { id: "reserved", label: "Reservado para pagos posteriores", tone: "var(--color-line-strong)" }
];
const signed = (minor: number, currency: string) => `${minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;
const sumOf = (rows: readonly CapacityRow[]) => rows.reduce((total, row) => total + row.amountMinor, 0);
const outgoingOf = (rows: readonly CapacityRow[]) => rows.filter((row) => row.concept !== "opening" && row.concept !== "income");

/** Un sueldo como una placa. La banda dice si ese dinero ya está o aún no llega
 *  (Gonzalo, 2026-12-23: el monto solo parecía dinero que ya tenía); debajo va
 *  la suma que lo explica y las tarjetas que lo comparten. */
function StagePlate({ stage, tone, doc, currency, onOpen }: { stage: CapacityStage; tone: number; doc: ProfileDocument; currency: string; onOpen: () => void }) {
  const rows = useMemo(() => capacityBreakdown(doc, stage, currency), [doc, stage, currency]);
  const views = useMemo(() => new Map(cardViews(doc).map((card) => [card.id, card])), [doc]);
  const m = (minor: number) => formatMoney(minor, currency);
  const short = stage.marginMinor < 0;
  const income = rows.filter((row) => row.concept === "income");
  const reservedMinor = -sumOf(rows.filter((row) => row.concept === "reserved"));
  const paidMinor = -sumOf(outgoingOf(rows)) - reservedMinor;
  return (
    <button type="button" className={`capacity-plate ${short ? "is-short" : `is-tone-${tone % 3}`} ${stage.current ? "" : "is-coming"}`.trim()} onClick={onOpen} aria-haspopup="dialog">
      <span className="capacity-plate-band">
        {!stage.current && <IconPending aria-hidden="true" />}
        <span>{stage.current ? "Con tu saldo de hoy" : "Sueldo por recibir"}</span>
        {!stage.current && <b>{dayMonthLabel(stage.startDate)}</b>}
        <IconOpen aria-hidden="true" />
      </span>
      <span className="capacity-plate-sum">
        <small>{short ? "Faltante" : "Máximo en compras con tarjeta"}</small>
        <strong className="capacity-plate-figure"><RollingMoney rueda={short ? "faltante" : "capacidad"} text={m(Math.abs(stage.marginMinor))} /></strong>
        <span className="capacity-plate-line"><span>{stage.current ? "Saldo en cuentas" : "Saldo anterior"}</span><b>{signed(stage.openingMinor, currency)}</b></span>
        {income.length > 0 && <span className="capacity-plate-line"><span>{!stage.current && income.length === 1 ? "Sueldo previsto" : "Ingresos previstos"}</span><b>+{m(sumOf(income))}</b></span>}
        <span className="capacity-plate-line"><span>Pagos previstos</span><b>{signed(-paidMinor, currency)}</b></span>
        {reservedMinor > 0 && <span className="capacity-plate-line"><span>Reservado para pagos posteriores</span><b>{signed(-reservedMinor, currency)}</b></span>}
      </span>
      <span className="capacity-plate-cards">
        {stage.cards.length > 1 && <b className="capacity-plate-shared">Monto único para las {stage.cards.length} tarjetas</b>}
        {stage.cards.map((card) => {
          const view = views.get(card.cardId);
          return (
            <span key={`${card.cardId}:${card.dueOn}`} className="capacity-plate-card">
              {view && <IssuerBadge text={view.shortLabel ?? issuerMonogram(view.issuerName, view.name)} color={view.color} on={cardTone(view.colorRole).on} />}
              <span><b>{card.name}</b><small>Compras {purchaseWindow(card)}</small></span>
              <span><small>Pago</small><b>{dayMonthLabel(card.dueOn)}</b></span>
            </span>
          );
        })}
      </span>
    </button>
  );
}

export function PaymentCapacityPanel({ capacity, doc }: { capacity: PaymentCapacity; doc: ProfileDocument }) {
  const [openStart, setOpenStart] = useState<string | null>(null);
  const [byDate, setByDate] = useState(false);
  const open = capacity.stages.find((stage) => stage.startDate === openStart);
  return (
    <section className="house-card payment-capacity" aria-label={FIGURES.capacidadDePago.label}>
      <h2>{FIGURES.capacidadDePago.label}</h2>
      <ul>
        {capacity.stages.map((stage, index) => (
          <li key={stage.startDate}><StagePlate stage={stage} tone={index} doc={doc} currency={capacity.currency} onOpen={() => setOpenStart(stage.startDate)} /></li>
        ))}
      </ul>
      <div className="house-actions">
        <button type="button" className="button-secondary" onClick={() => setByDate(true)} aria-haspopup="dialog">Ver por fecha de compra</button>
      </div>
      <DetailSheet open={open != null} title={open ? open.current ? "Pagos hasta tu sueldo" : `Pagos de ${stageName(open)}` : "Pagos"} onClose={() => setOpenStart(null)}>
        {open && <CapacityDetail stage={open} stages={capacity.stages} onStage={setOpenStart} doc={doc} currency={capacity.currency} />}
      </DetailSheet>
      <DetailSheet open={byDate} title={FIGURES.capacidadDePago.label} onClose={() => setByDate(false)}>
        {byDate && <CapacityByDate capacity={capacity} doc={doc} />}
      </DetailSheet>
    </section>
  );
}

function rowNote(row: CapacityRow, order: "concept" | "date"): string {
  return [
    order === "concept" ? dayMonthLabel(row.date) : undefined,
    row.installment ? `cuota ${row.installment.index} de ${row.installment.count}` : undefined,
    row.original ? `${formatMoney(row.original.amountMinor, row.original.currency)} a ${formatMoney(Math.round(row.original.rate * 100), "PEN")}` : undefined,
    row.concept === "purchases" ? undefined : row.cardName
  ].filter(Boolean).join(", ").replace(/^./, (letter) => letter.toUpperCase());
}

/** Lo que entra y lo que se paga con un sueldo, hasta el monto que queda. */
function CapacityDetail({ stage, stages, onStage, doc, currency }: { stage: CapacityStage; stages: readonly CapacityStage[]; onStage: (startDate: string) => void; doc: ProfileDocument; currency: string }) {
  const [order, setOrder] = useState<"concept" | "date">("concept");
  const rows = useMemo(() => capacityBreakdown(doc, stage, currency), [doc, stage, currency]);
  const m = (minor: number) => formatMoney(minor, currency);
  const incoming = rows.filter((row) => row.concept === "opening" || row.concept === "income");
  const paidMinor = -sumOf(outgoingOf(rows));
  const byConcept = CONCEPTS.map((concept) => ({ ...concept, key: concept.id as string, rows: rows.filter((row) => row.concept === concept.id) })).filter((group) => group.rows.length > 0);
  const byDate = [...new Set(rows.map((row) => row.date))].sort().map((date) => ({ key: date, label: dayMonthLabel(date), tone: undefined, rows: rows.filter((row) => row.date === date).sort((a, b) => Number(b.amountMinor > 0) - Number(a.amountMinor > 0)) }));
  const parts = [
    ...byConcept.filter((group) => group.id !== "opening" && group.id !== "income").map((group) => ({ key: group.key, label: group.label, tone: group.tone, minor: Math.max(0, -sumOf(group.rows)) })),
    { key: "free", label: FIGURES.capacidadDePago.label, tone: "var(--color-data-income)", minor: stage.amountMinor }
  ].filter((part) => part.minor > 0);
  const scale = parts.reduce((total, part) => total + part.minor, 0);
  const short = stage.marginMinor < 0;
  const index = stages.findIndex((candidate) => candidate.startDate === stage.startDate);
  const label = (at: number) => (stages[at]?.current ? "saldo de hoy" : stages[at] ? stageName(stages[at]) : "");
  return (
    <div className="limit-sheet capacity-sheet">
      {/* De un mes al otro sin cerrar la hoja. */}
      {stages.length > 1 && (
        <div className="cycle-day-head">
          <button type="button" className="cycle-day-step" disabled={index <= 0} onClick={() => onStage(stages[index - 1].startDate)} aria-label={index > 0 ? `Sueldo anterior: ${label(index - 1)}` : "Sueldo anterior"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
          <strong aria-live="polite">{paidWith(stage)}</strong>
          <button type="button" className="cycle-day-step" disabled={index >= stages.length - 1} onClick={() => onStage(stages[index + 1].startDate)} aria-label={index < stages.length - 1 ? `Sueldo siguiente: ${label(index + 1)}` : "Sueldo siguiente"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
        </div>
      )}
      <section className="limit-block capacity-head">
        <span>{short ? "Faltante" : FIGURES.capacidadDePago.label}</span>
        <strong className={short ? "is-over" : undefined}><Cifra texto={m(Math.abs(stage.marginMinor))} /></strong>
        {scale > 0 && <span className="personal-stack" role="img" aria-label={parts.map((part) => `${part.label} ${m(part.minor)}`).join(", ")}>{parts.map((part) => <i key={part.key} style={{ width: `${(part.minor / scale) * 100}%`, background: part.tone }} />)}</span>}
        <dl>
          <div><dt>Saldo e ingresos</dt><dd>{signed(sumOf(incoming), currency)}</dd></div>
          <div><dt>Pagos previstos</dt><dd>{m(paidMinor)}</dd></div>
        </dl>
      </section>
      <span className="house-seg" role="group" aria-label="Orden de los pagos">
        <button type="button" aria-pressed={order === "concept"} onClick={() => setOrder("concept")}>Por concepto</button>
        <button type="button" aria-pressed={order === "date"} onClick={() => setOrder("date")}>Por fecha</button>
      </span>
      <section className="limit-block capacity-groups">
        {(order === "concept" ? byConcept : byDate).map((group) => {
          /* Una sola fila que se llama igual que su grupo no se repite. */
          const single = group.rows.length === 1 && group.rows[0].label === group.label;
          return (
            <div key={group.key} className="capacity-group">
              <h3>{group.tone && <i style={{ background: group.tone }} aria-hidden="true" />}<span>{group.label}</span><b>{signed(sumOf(group.rows), currency)}</b></h3>
              {!single && <ul>{group.rows.map((row) => <li key={row.id}><span>{row.label}{rowNote(row, order) && <small>{rowNote(row, order)}</small>}</span><span>{signed(row.amountMinor, currency)}</span></li>)}</ul>}
            </div>
          );
        })}
        <p className="capacity-total"><span>{short ? "Faltante" : FIGURES.capacidadDePago.label}</span><b className={short ? "is-over" : undefined}>{m(Math.abs(stage.marginMinor))}</b></p>
      </section>
    </div>
  );
}

/** Una fecha de compra y, por tarjeta, cuándo cierra, cuándo se paga y con qué
 *  sueldo. */
function CapacityByDate({ capacity, doc }: { capacity: PaymentCapacity; doc: ProfileDocument }) {
  const [date, setDate] = useState(capacity.today);
  const labelId = useId();
  const groups = useMemo(() => capacityOnDate(doc, capacity, date < capacity.today ? capacity.today : date), [doc, capacity, date]);
  return (
    <div className="limit-sheet capacity-sheet">
      <div className="field" role="group" aria-labelledby={labelId}>
        <span id={labelId}>Fecha de compra</span>
        <DateField value={date} onChange={(next) => setDate(next < capacity.today ? capacity.today : next)} ariaLabel="Fecha de compra" />
      </div>
      <div className="capacity-dates" aria-live="polite">
        {groups.length === 0 && <section className="limit-block"><p>Aún no hay pagos previstos para una compra en esa fecha.</p></section>}
        {groups.map(({ stage, cards }) => (
          <section key={stage.startDate} className="limit-block capacity-head">
            <span>{paidWith(stage)}</span>
            <strong><Cifra texto={formatMoney(stage.amountMinor, capacity.currency)} /></strong>
            {cards.map((card) => (
              <div key={card.cardId} className="capacity-card">
                <h3>{card.name}</h3>
                <dl>
                  <div><dt>Compra</dt><dd>{dayMonthLabel(date)}</dd></div>
                  <div><dt>Cierre</dt><dd>{dayMonthLabel(card.closeOn)}</dd></div>
                  <div><dt>Pago</dt><dd>{dayMonthLabel(card.dueOn)}</dd></div>
                </dl>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
