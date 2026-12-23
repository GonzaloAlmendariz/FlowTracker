/* Inicio del perfil personal: la parte de arriba (Gonzalo, 2026-09-26).
 *
 * Tres piezas, en el mismo lenguaje visual de la casa:
 *   - la línea del ciclo con cada fecha que mueve plata (sueldo, casa,
 *     tarjetas, fijos), hecha o por venir;
 *   - «Disponible hasta …»: lo que se puede gastar sin que el saldo pase por
 *     debajo de cero antes del sueldo, y a dónde va lo que hay hoy;
 *   - el saldo proyectado, con cada caída marcada por su motivo.
 * Junto a ella va la capacidad de pago (`PaymentCapacity.tsx`): lo que se compra
 * con tarjeta sale del sueldo que la paga, no del dinero de hoy.
 * «Simular un gasto» responde con números, sin juicio. Los atajos son sus propios
 * gastos frecuentes. */
import { categoryColor } from "../visual-kit/categoryVisual";
import { RollingMoney } from "./RollingMoney";
import { useCallback, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { FIGURES } from "../data/figures";
import { formatMoney, montoSimulado, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { daysBetween } from "../data/dates";
import { dateLong, dayMonthLabel } from "../data/format";
import { UPCOMING_DAYS, cycleDayDetail, type CuotaPart, type CycleMark, type CycleMarkKind, type PathRow, type PersonalCycleView } from "../data/personalCycle";
import type { ProfileDocument } from "../data/model";
import { capacityOnDate } from "../data/paymentCapacity";
import { DetailSheet } from "./TaskPrimitives";
import { cuotaOptions } from "../data/cuotas";
import { LlevarACasaForm, type HouseholdDeclaration } from "./Domains";
import { DateField } from "./DateField";
import { PaymentCapacityPanel, stageName } from "./PaymentCapacity";
import { Select } from "./Select";
import { publishAviso } from "../account/session";
import { Glifo } from "./Glifo";

const GLYPH: Record<CycleMarkKind, string> = { income: "💼", house: "🏡", card: "💳", fixed: "🧾" };
const COLOR: Record<CycleMarkKind | "free", string> = {
  income: "var(--color-data-income)",
  // El amarillo de la casa, el mismo de Casita: lejos del verde de lo disponible.
  house: "var(--color-data-housing)",
  card: "var(--color-data-outflow)",
  fixed: "var(--color-data-leisure)",
  free: "var(--color-data-income)"
};
const LINE_COLOR: Record<string, string | undefined> = { house: COLOR.house, card: COLOR.card, fixed: COLOR.fixed, free: COLOR.free, reserved: "var(--color-line-strong)" };
const KIND_NAME: Record<CycleMarkKind, string> = { income: "Sueldo", house: "Casa", card: "Tarjetas", fixed: "Fijos" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

/** Un grupo del plan, para leer un gasto simulado contra él. */
export interface SimulateGroup { id: string; name: string; emoji?: string; colorRole?: string; amountMinor: number; spentMinor: number }

/** Lo que «Simular un gasto» necesita para responder «¿en cuántas cuotas?». */
export interface CuotaContext {
  cards: { id: string; name: string; teaPercent?: number }[];
  /** Lo libre del ciclo que abre tu sueldo: contra eso se mide una cuota que se repite. */
  freeMonthlyMinor?: number;
}

/** Lo que Inicio necesita para los dos actos que cruzan a la casa sin salir
 *  de tu perfil: decir que una cuota de tu tarjeta es de la casa, y sacar de
 *  la cuenta común lo que la casa te devuelve. */
export interface HomeHouseActions {
  name: string;
  declaration: HouseholdDeclaration;
  accounts: { id: string; name: string }[];
  /** La cuenta con la que sueles pagar esa tarjeta, si se sabe. */
  suggestedAccountId?: (cardId?: string) => string | undefined;
  takeOut: (amountMinor: number, accountId: string, note: string) => boolean;
}

/** Hasta cuántos pagos de tarjeta van cada uno en su fila; con más, van juntos. */
const CARD_ROWS = 3;

export interface AvailableLine { id: string; kind: "cuentas" | "ingresos" | "card" | "house" | "fixed" | "reserved"; label: string; amountMinor: number; sign: 1 | -1; when?: string }

/** De lo que hay en las cuentas a lo disponible, línea por línea. La suma
 *  cierra siempre: lo que no alcanza a cubrir el dinero de hoy va aparte.
 *  Lo que sale va por fecha (Gonzalo, 2026-12-23: el abono a la casa vence
 *  antes que la tarjeta y salía después). */
export const availableLines = (view: PersonalCycleView): AvailableLine[] => {
  const later = view.laterCards.map((row): Pick<PathRow, "id" | "date" | "kind" | "label" | "amountMinor" | "overdue"> => ({ ...row, kind: "card" }));
  const outgoing = [...view.path.filter((row) => row.sign < 0), ...later];
  const line = (id: string, kind: AvailableLine["kind"], label: string, rows: typeof outgoing) => {
    const dates = rows.map((row) => row.date).sort();
    const late = rows.filter((row) => row.overdue).length;
    const upcoming = rows.filter((row) => !row.overdue).map((row) => row.date).sort();
    const range = upcoming.length === 0 ? "" : upcoming[0] === upcoming.at(-1) ? dayMonthLabel(upcoming[0]) : `${dayMonthLabel(upcoming[0])} al ${dayMonthLabel(upcoming.at(-1)!)}`;
    return {
      id, kind, label, amountMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0), sign: -1 as const, first: dates[0] ?? "",
      when: late === 0 ? range : range ? `Vencido y ${range}` : "Vencido"
    };
  };
  const cards = outgoing.filter((row) => row.kind === "card");
  const byDate = [
    ...(cards.length > CARD_ROWS ? [line("card", "card", "Compras con tarjeta por pagar", cards)] : cards.map((row) => line(row.id, "card", row.label.replace(/ \(vencido\)$/, ""), [row]))),
    line("house", "house", "Abono a la casa", outgoing.filter((row) => row.kind === "house")),
    line("fixed", "fixed", "Gastos fijos por pagar", outgoing.filter((row) => row.kind === "fixed"))
  ].filter((row) => row.amountMinor > 0).sort((a, b) => a.first.localeCompare(b.first)).map(({ first: _first, ...row }) => row);
  const out = byDate.reduce((sum, row) => sum + row.amountMinor, 0);
  const reserved = view.laterCardsMinor > 0 ? 0 : view.reservedMinor;
  const incomes = view.availableMinor - (view.openingMinor - out - reserved) - view.uncoveredCardsMinor;
  return [
    { id: "cuentas", kind: "cuentas" as const, label: FIGURES.enCuentas.label, amountMinor: view.openingMinor, sign: 1 as const },
    { id: "ingresos", kind: "ingresos" as const, label: "Cubierto con ingresos por llegar", amountMinor: incomes, sign: 1 as const },
    ...byDate,
    { id: "reserved", kind: "reserved" as const, label: "Reservado para pagos posteriores", amountMinor: reserved, sign: -1 as const }
  ].filter((row) => row.id === "cuentas" || row.amountMinor > 0);
};

/** `children` va entre lo disponible y el gráfico: «Mayores gastos». */
export function PersonalCycleTop({ view, groups = [], cuotas, doc, house, children }: { view: PersonalCycleView; groups?: SimulateGroup[]; cuotas?: CuotaContext; doc?: ProfileDocument; house?: HomeHouseActions; children?: ReactNode }) {
  const [showingPath, setShowingPath] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [declaring, setDeclaring] = useState<CuotaPart | null>(null);
  const [takingOut, setTakingOut] = useState<PathRow | null>(null);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const lines = availableLines(view);
  /* La barra reparte lo mismo que dicen las filas, y en su mismo orden. */
  const bars = [...lines.filter((line) => line.sign < 0), { id: "free", kind: "free" as const, label: FIGURES.disponible.label, amountMinor: view.availableMinor }].filter((bar) => bar.amountMinor > 0);
  const total = bars.reduce((sum, bar) => sum + bar.amountMinor, 0);
  const comprometido = view.slices.filter((slice) => slice.kind !== "free").reduce((sum, slice) => sum + slice.amountMinor, 0);
  const faltan = view.shortfallMinor ?? 0;
  const path = <MoneyPath view={view} onlyOneCurrency={Boolean(doc?.accounts.some((account) => account.deletedAt == null && !account.archived && account.currency !== view.currency))} house={house}
    onDeclare={(part) => { setShowingPath(false); setDeclaring(part); }} onTakeOut={(row) => { setShowingPath(false); setTakingOut(row); }} />;

  return (
    <section className="personal-cycle" aria-label="Tu ciclo">
      <div className="house-card personal-available">
        {/* Con lo que vence más grande que lo que hay, «Disponible S/ 0.00»
            no respondía la pregunta de Gonzalo (2026-12-12): «no tengo forma
            de saber cuánto realmente me falta». La cifra grande es entonces
            lo que falta, y el recorrido de abajo dice de dónde sale. */}
        {/* El mismo título, línea y tamaño que «Capacidad de pago»: valen lo
            mismo y se leen juntas (Gonzalo, 2026-12-22). */}
        <h2>{FIGURES.disponible.label} hoy</h2>
        <span className="payment-capacity-source">{faltan > 0 ? "Faltante hasta" : "Hasta"} el {dayMonthLabel(view.untilDate)}</span>
        <div className={`personal-available-figure ${faltan > 0 ? "is-short" : ""}`.trim()}>
          <strong><RollingMoney text={m(faltan > 0 ? faltan : view.availableMinor)} /></strong>
        </div>
        {/* Con lo que vence MÁS GRANDE que lo que hay, la barra salía entera
            de color de alarma y no decía lo único que importa: cuánto falta
            (Gonzalo, 2026-12-12, «Disponible S/ 0.00» con la barra óxido
            llena). Se dice con cifras, y la barra queda para cuando reparte. */}
        {faltan > 0 && view.path.length === 0 && (
          <p className="personal-short">
            Antes del {dayMonthLabel(view.untilDate)} vencen <strong>{m(comprometido)}</strong>, más que el saldo en tus cuentas. Faltante: <strong>{m(faltan)}</strong>.
          </p>
        )}
        {view.path.length > 0 && faltan > 0 && path}
        {total > 0 && faltan === 0 && (
          <>
            <span className="personal-stack" role="img" aria-label={`De ${m(view.openingMinor)}: ${bars.map((bar) => `${bar.label} ${m(bar.amountMinor)}`).join(", ")}`}>
              {bars.map((bar) => <i key={bar.id} style={{ width: `${pct(bar.amountMinor, total)}%`, background: LINE_COLOR[bar.kind] }} />)}
            </span>
            <dl className="available-lines">
              {lines.map((line) => (
                <div key={line.id} data-kind={line.kind}><dt>{LINE_COLOR[line.kind] && <i style={{ background: LINE_COLOR[line.kind] }} aria-hidden="true" />}<span>{line.label}{line.when && <small>{line.when}</small>}</span></dt><dd>{line.sign < 0 ? "−" : line.id === "cuentas" ? "" : "+"}{m(line.amountMinor)}</dd></div>
              ))}
            </dl>
          </>
        )}
        {view.uncoveredCardsMinor > 0 && (
          <dl className="available-lines is-uncovered">
            <div><dt>Compras con tarjeta para tu próximo sueldo</dt><dd>{m(view.uncoveredCardsMinor)}</dd></div>
          </dl>
        )}
        <div className="house-actions">
          <button type="button" className="button-secondary" onClick={() => setSimulating(true)} aria-haspopup="dialog">Simular un gasto</button>
          {faltan === 0 && (view.path.length > 0 || view.laterCards.length > 0) && <button type="button" className="button-secondary" onClick={() => setShowingPath(true)} aria-haspopup="dialog">Ver pagos</button>}
        </div>
      </div>
      {view.capacity && doc && <PaymentCapacityPanel capacity={view.capacity} doc={doc} />}
      {children}

      <CycleChart view={view} doc={doc} />

      <DetailSheet open={showingPath} title="Pagos por venir" onClose={() => setShowingPath(false)}>
        {path}
      </DetailSheet>
      <DetailSheet open={simulating} title="Simular un gasto" onClose={() => setSimulating(false)}>
        <SimulateSpend view={view} doc={doc} groups={groups} cuotas={cuotas} />
      </DetailSheet>
      {house && (
        <DetailSheet open={declaring != null} title={declaring ? `Cuota de ${declaring.label}` : "Cuota"} onClose={() => setDeclaring(null)}>
          {declaring && (
            <LlevarACasaForm label={declaring.label} perInstallmentLabel={m(declaring.amountMinor)}
              cardName={doc?.creditCards.find((card) => card.id === declaring.cardId)?.name ?? "tu tarjeta"}
              household={house.declaration} cardId={declaring.cardId} planId={declaring.planId}
              onDone={() => setDeclaring(null)} onCancel={() => setDeclaring(null)} />
          )}
        </DetailSheet>
      )}
      {house && (
        <DetailSheet open={takingOut != null} title="Sacar de la cuenta común" onClose={() => setTakingOut(null)}>
          {takingOut && <TakeOutForm row={takingOut} house={house} cardId={view.path.find((row) => row.kind === "card" && row.parts?.some((part) => part.house))?.cardId} currency={view.currency} onDone={() => setTakingOut(null)} />}
        </DetailSheet>
      )}
    </section>
  );
}

/** La fecha de una fila del recorrido. Un atrasado dice también de cuándo es:
 *  con sólo «Atrasado», dos meses sin pagar del mismo fijo («Diplomado UX»,
 *  «Diplomado UX») se leían como la misma fila repetida (revisión, 12-dic). */
export function pathDateLabel(row: Pick<PathRow, "date" | "overdue" | "dueOn">, today: string): string[] {
  if (row.overdue) return ["Atrasado", dayMonthLabel(row.dueOn ?? row.date)];
  return [row.date === today ? "Hoy" : dayMonthLabel(row.date)];
}

/** «¿Cuánto me falta de verdad?» (Gonzalo, 2026-12-12). Lo que tienes hoy,
 *  y cada cosa con fecha hasta el día antes del sueldo, en orden, hasta el
 *  resultado. Es la misma cuenta que la cifra de arriba, escrita entera. */
function MoneyPath({ view, onlyOneCurrency = false, house, onDeclare, onTakeOut }: { view: PersonalCycleView; /** Hay cuentas en otra moneda y aquí no entran: se dice, o la cifra no coincide con «En tus cuentas hoy». */ onlyOneCurrency?: boolean; house?: HomeHouseActions; onDeclare: (part: CuotaPart) => void; onTakeOut: (row: PathRow) => void }) {
  const m = (minor: number) => formatMoney(minor, view.currency);
  /* Lo que se paga después del sueldo ya está descontado de lo disponible, así
     que también se ve aquí, con su fecha. Si falta dinero antes del sueldo la
     cuenta es otra: sólo lo que vence hasta ese día. */
  const later = view.shortfallMinor > 0 ? [] : view.laterCards;
  const end = view.path.reduce((sum, row) => sum + row.sign * row.amountMinor, view.openingMinor) - later.reduce((sum, row) => sum + row.amountMinor, 0);
  return (
    <div className="money-path">
      <span className="house-eyebrow">Saldo hasta el sueldo</span>
      <ol aria-label="Saldo hasta el sueldo">
        <li className="money-path-row is-start">
          <span className="money-path-date">Hoy</span>
          <span className="money-path-label">{onlyOneCurrency ? `Saldo en ${view.currency === "PEN" ? "soles" : view.currency}` : "Saldo en cuentas"}</span>
          <b className="money-path-amount">{m(view.openingMinor)}</b>
        </li>
        {view.path.map((row) => (
          <li key={row.id} className={`money-path-row ${row.sign > 0 ? "is-in" : "is-out"} ${row.kind === "back" ? "is-back" : ""}`.trim()}>
            <span className="money-path-date">{pathDateLabel(row, view.today).map((part, index) => index ? <small key={index}>{part}</small> : part)}</span>
            <span className="money-path-label">{row.kind === "back" ? row.label.replace(/ te devuelve .*$/, " te devuelve") : row.label}</span>
            <b className="money-path-amount">{row.sign > 0 ? "+" : "−"}{m(row.amountMinor)}</b>
            {row.kind === "back" && row.awaitsDeposit && (
              <span className="money-path-note">
                <span>La otra parte de {row.label.replace(/^.* te devuelve /, "")}. Entra a la cuenta común con el abono de ese día y se puede retirar desde entonces.</span>
              </span>
            )}
            {row.kind === "back" && !row.awaitsDeposit && (
              <span className="money-path-note">
                <span>La otra parte de {row.label.replace(/^.* te devuelve /, "")}. Ya está en la cuenta común. Al pasarla a tu cuenta, tu saldo proyectado no cambia.</span>
                {house && <button type="button" className="button-secondary" onClick={() => onTakeOut(row)} aria-haspopup="dialog">Sacar {m(row.amountMinor)} de la cuenta común</button>}
              </span>
            )}
            {row.parts?.map((part) => (
              <span key={part.planId} className="money-path-note">
                <span>{part.house
                  ? <>Incluye la cuota de <b>{part.label}</b>, {m(part.amountMinor)}. Es de la casa: tu parte sale de aquí y la otra te la devuelve la casa.</>
                  : <>Incluye la cuota de <b>{part.label}</b>, {m(part.amountMinor)}.</>}</span>
                {!part.house && house && <button type="button" className="button-secondary" onClick={() => onDeclare(part)} aria-haspopup="dialog">¿{part.label} es de la casa?</button>}
              </span>
            ))}
          </li>
        ))}
        {later.map((row) => (
          <li key={row.id} className="money-path-row is-out">
            <span className="money-path-date">{dayMonthLabel(row.date)}</span>
            <span className="money-path-label">{row.label} (ya comprado)</span>
            <b className="money-path-amount">−{m(row.amountMinor)}</b>
          </li>
        ))}
        <li className={`money-path-row is-end ${end < 0 ? "is-short" : ""}`.trim()}>
          <span className="money-path-date">{later.length > 0 ? "" : dayMonthLabel(view.untilDate)}</span>
          <span className="money-path-label">{end < 0 ? later.length > 0 ? "Para tu próximo sueldo" : "Faltante estimado" : later.length > 0 ? "Saldo después de pagos" : "Saldo estimado"}</span>
          <b className="money-path-amount">{m(Math.abs(end))}</b>
        </li>
      </ol>
      <small className="money-path-hint">Incluye los pagos con fecha y monto.</small>
    </div>
  );
}

/** La casa te devuelve: un paso, en tu perfil. Sale de la cuenta común y
 *  entra a la tuya; no es un ingreso ni un gasto de la casa. */
function TakeOutForm({ row, house, cardId, currency, onDone }: { row: PathRow; house: HomeHouseActions; cardId?: string; currency: string; onDone: () => void }) {
  const [amount, setAmount] = useState((row.amountMinor / 100).toFixed(2));
  const [accountId, setAccountId] = useState(() => house.suggestedAccountId?.(cardId) ?? house.accounts[0]?.id ?? "");
  const [error, setError] = useState<string>();
  const id = useId();
  const accountName = house.accounts.find((account) => account.id === accountId)?.name ?? "tu cuenta";
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (!minor || minor <= 0) { setError("Escribe un monto mayor que cero."); return; }
    if (!accountId) { setError("Elige a qué cuenta entra."); return; }
    const what = row.label.replace(/^.* te devuelve /, "");
    if (house.takeOut(minor, accountId, `${house.name} te devuelve: ${what}`)) {
      publishAviso({ message: `Transferencia de ${formatMoney(minor, currency)} de la cuenta común a ${accountName}.` });
      onDone();
    } else setError("No se pudo anotar. Revisa que la casa tenga su cuenta común.");
  };
  return (
    <form className="house-detail take-out-form" onSubmit={submit}>
      <p className="detail-note">Es la parte que pusieron en la cuenta común para tu tarjeta. Pasa de la cuenta común a la tuya, en los dos perfiles a la vez. No es un ingreso ni un gasto de {house.name}.</p>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
          <input id={id} inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} />
        </span>
      </label>
      {house.accounts.length > 1 && (
        <div className="field">
          <span>Entra a</span>
          <Select value={accountId} onChange={setAccountId} ariaLabel="Cuenta a la que entra" options={house.accounts.map((account) => ({ value: account.id, label: account.name }))} />
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="detail-actions">
        <button type="submit" className="button-primary">Sacar {formatMoney(parseMoneyToMinor(amount, currency) ?? 0, currency)} a {accountName}</button>
      </div>
    </form>
  );
}

const niceStep = (max: number) => {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return [1, 2, 2.5, 5, 10].map((f) => f * pow).find((step) => step >= raw) ?? raw;
};

/** La escala vertical del ciclo: el paso sale del RANGO que se dibuja (del
 *  saldo más bajo al más alto, con el cero dentro), no sólo del máximo. Con
 *  todo el ciclo en negativo el máximo era 0 y el paso caía a S/ 1: más de mil
 *  rayas y rótulos apilados a la izquierda (iPhone de la pareja, 2026-12-12). */
export function cycleChartScale(values: number[]): { step: number; top: number; bottom: number; ticks: number[] } {
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const step = niceStep(Math.max(high - low, 100) / 100) * 100;
  // Todo en negativo: el techo es el cero. Todo en cero: un paso de aire.
  const top = high > 0 ? Math.ceil(high / step) * step : low < 0 ? 0 : step;
  const bottom = Math.floor(low / step) * step;
  const ticks: number[] = [];
  for (let value = bottom; value <= top + 1; value += step) ticks.push(value);
  return { step, top, bottom, ticks };
}

/** El ciclo entero con ejes: escala a la izquierda, fechas abajo; lo ocurrido
 *  en verde fuerte y lo que viene en suave; cada fecha un punto de su color con
 *  su monto y su nombre; «Hoy» y el saldo final marcados. */
function CycleChart({ view: cycle, doc }: { view: PersonalCycleView; doc?: ProfileDocument }) {
  /* Al final del ciclo queda poco por ver: pasada la mitad, el gráfico abre en
     los próximos días (Gonzalo, 2026-12-23). La elección manda sobre eso. */
  const [chosen, setChosen] = useState<"cycle" | "upcoming" | null>(null);
  const daysToClose = daysBetween(cycle.today, cycle.range.endDate);
  const mode = chosen ?? (daysToClose < cycle.days / 2 ? "upcoming" : "cycle");
  const view = mode === "upcoming" ? { ...cycle, ...cycle.upcoming } : cycle;
  const choose = (next: "cycle" | "upcoming") => { setChosen(next); setPicked(null); };
  const uid = useId().replace(/:/g, "");
  /* Tocar un día (Gonzalo, 2026-12-12: «no puedo hacer click sobre un día y
     tener más detalle»). Se toca en cualquier parte del gráfico: el día más
     cercano, y si hay una fecha marcada a un dedo de distancia, esa. */
  const [picked, setPicked] = useState<string | null>(null);
  /* Y se recorre arrastrando (Gonzalo, 2026-12-22: «día por día en celular es
     bien difícil»): el día sigue al dedo. El gesto se decide en los primeros
     píxeles; si va hacia arriba o abajo, es la página la que se desplaza. */
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const m = (minor: number) => formatMoney(minor, view.currency);
  /* El dibujo mide lo que mide su caja: con un viewBox fijo de 320 estirado al
     100 %, los rótulos crecían a ~20 px en escritorio y bajaban a 9 px en el
     teléfono. Ahora una unidad del dibujo es un píxel en cualquier ancho. */
  const [boxWidth, setBoxWidth] = useState(320);
  /* Al lado de «Mayores gastos» la hoja 36 le pide otro alto, para llenar la fila. */
  const [askedHeight, setAskedHeight] = useState(0);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const read = () => { const next = Math.round(node.clientWidth); if (next > 0) setBoxWidth(next); setAskedHeight(Number.parseInt(getComputedStyle(node).getPropertyValue("--ciclo-alto"), 10) || 0); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    new ResizeObserver(read).observe(node);
  }, []);
  const W = Math.max(260, boxWidth - 6), H = askedHeight || (W > 520 ? 260 : 170), L = 32, TOP = 8;
  const first = view.range.startDate;
  const last = view.range.endDate;
  const span = Math.max(1, (Date.parse(`${last}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000);
  const at = (date: string) => (Date.parse(`${date}T12:00:00`) - Date.parse(`${first}T12:00:00`)) / 86_400_000;
  const x = (date: string) => L + Math.max(0, Math.min(1, at(date) / span)) * (W - L);
  const past = view.history.slice(1);
  /* La proyección entera del ciclo, sueldo incluido: con `points`, que se corta
     la víspera, la línea seguía plana después de un «+6,800». */
  const future = view.forecast.filter((point) => point.date >= view.today && point.date <= last);
  const series = [...past, ...future];
  if (series.length === 0) return null;
  const values = series.map((point) => point.balanceMinor);
  const { top, bottom, ticks } = cycleChartScale(values);
  const y = (minor: number) => TOP + (H - TOP) * (1 - (minor - bottom) / (top - bottom || 1));
  let line = "";
  series.forEach((point, index) => {
    const px = x(point.date).toFixed(1), py = y(point.balanceMinor).toFixed(1);
    line += index === 0 ? `M${px},${py}` : ` H${px} V${py}`;
  });
  const lastPoint = series.at(-1)!;
  line += ` H${x(last).toFixed(1)}`;
  const area = `${line} V${H} H${x(series[0].date).toFixed(1)} Z`;
  const todayX = x(view.today);
  const levelAt = (date: string) => series.filter((point) => point.date <= date).at(-1)?.balanceMinor ?? series[0].balanceMinor;
  const kLabel = (value: number) => value === 0 ? "0" : Math.abs(value) >= 100000 ? `${(value / 100000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k` : `${Math.round(value / 100)}`;
  // Fechas: el inicio, cada semana y el fin.
  const dates: string[] = [];
  for (let offset = 0; offset < span; offset += 7) dates.push(new Date(Date.parse(`${first}T12:00:00`) + offset * 86_400_000).toISOString().slice(0, 10));
  if (x(last) - x(dates.at(-1)!) < 64) dates.pop();
  dates.push(last);

  const byDate = new Map<string, CycleMark[]>();
  for (const mark of view.marks) byDate.set(mark.date, [...(byDate.get(mark.date) ?? []), mark]);
  const placed: { from: number; ly: number }[] = [];
  /** Dónde empieza el monto de un punto: junto al borde derecho se escribe hacia la izquierda. */
  const LABEL_WIDTH = 46;
  const labelFrom = (cx: number) => cx > W - 56 ? cx - 8 - LABEL_WIDTH : cx + 8;
  const dots = [...byDate].map(([date, marks]) => {
    const income = marks.filter((mark) => mark.kind === "income").reduce((sum, mark) => sum + mark.amountMinor, 0);
    const out = marks.filter((mark) => mark.kind !== "income").reduce((sum, mark) => sum + mark.amountMinor, 0);
    const net = income - out;
    const main = [...marks].sort((a, b) => b.amountMinor - a.amountMinor)[0];
    const cx = x(date);
    const cy = y(levelAt(date));
    /* El monto va arriba a la derecha de su punto: a la derecha de una caída
       la línea sigue a esa altura y arriba queda libre. Si choca con otra
       etiqueta o con otro punto, prueba debajo. */
    const blocked = (candidate: number) => placed.some((prior) => Math.abs(prior.from - labelFrom(cx)) < LABEL_WIDTH && Math.abs(prior.ly - candidate) < 14)
      || [...byDate.keys()].some((other) => {
        if (other === date) return false;
        const ox = x(other), oy = y(levelAt(other));
        return ox > cx - 2 && ox < cx + 54 && oy > candidate - 14 && oy < candidate + 14;
      });
    // Sólo el monto (Gonzalo, 2026-09-26): el color del punto ya dice de qué es.
    const options = [cy - 8, cy + 16, cy - 22, cy + 28];
    let ly = options.find((candidate) => !blocked(candidate) && candidate < H - 12 && candidate > -2) ?? options[0];
    if (ly === undefined) ly = cy - 8;
    placed.push({ from: labelFrom(cx), ly });
    return { date, cx, cy, ly, net, color: COLOR[main.kind], done: marks.every((mark) => mark.done) };
  });
  const totalDays = Math.round(span);
  const dateAt = (offset: number) => new Date(Date.parse(`${first}T12:00:00`) + offset * 86_400_000).toISOString().slice(0, 10);
  /** El día bajo el dedo. Al tocar (`snap`), una fecha marcada cerca atrae; al
   *  arrastrar no, porque se saltaría los días de al lado. */
  const pickAt = (clientX: number, rect: DOMRect, snap: boolean) => {
    const px = ((clientX - rect.left) / rect.width) * (W + 6) - 2;
    const near = snap && dots.filter((dot) => Math.abs(dot.cx - px) <= 14).sort((a, b) => Math.abs(a.cx - px) - Math.abs(b.cx - px))[0];
    if (near) return near.date;
    const offset = Math.round(((px - L) / (W - L)) * span);
    return dateAt(Math.max(0, Math.min(totalDays, offset)));
  };
  const startDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    dragged.current = false;
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false };
  };
  const moveDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const from = drag.current;
    if (!from || from.id !== event.pointerId) return;
    if (!from.moving) {
      const dx = Math.abs(event.clientX - from.x), dy = Math.abs(event.clientY - from.y);
      if (dx < 5 || dx < dy) return;
      from.moving = true;
      dragged.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setPicked(pickAt(event.clientX, event.currentTarget.getBoundingClientRect(), false));
  };
  const endDrag = () => { drag.current = null; setDragging(false); };
  const pickedOffset = Math.round(at(picked ?? view.today));
  const step = (delta: number) => {
    const offset = pickedOffset + delta;
    setPicked(dateAt(Math.max(0, Math.min(totalDays, offset))));
  };
  const detail = picked && doc ? cycleDayDetail(doc, view, picked) : null;
  const pickedX = picked ? x(picked) : 0;
  /* La ficha del día va arriba de la raya, donde el dedo no la tapa. */
  const pickedBalance = m(detail?.balanceMinor ?? 0);
  const tag = picked ? `${dayMonthLabel(picked)}  ${pickedBalance}` : "";
  const tagWidth = tag.length * 5.8 + 16;
  const tagX = Math.min(Math.max(pickedX, tagWidth / 2), W - tagWidth / 2);
  const todayPillX = Math.min(Math.max(todayX, L + 16), W - 16);
  const todayPillHidden = picked !== null && Math.abs(tagX - todayPillX) < tagWidth / 2 + 19;
  /* El saldo final va sobre la línea; si la cifra de un punto ya ocupa ese
     renglón junto al borde derecho, busca el siguiente libre. */
  const endY = y(lastPoint.balanceMinor);
  const endOptions = [endY - 7, endY + 16, endY + 30, endY - 22].filter((candidate) => candidate > -2 && candidate < H - 4);
  const endLabelY = endOptions.find((candidate) => !placed.some((label) => label.from + LABEL_WIDTH > W - LABEL_WIDTH && Math.abs(label.ly - candidate) < 14)) ?? endY - 7;
  const fromValue = view.openingMinor;
  const toValue = future.at(-1)?.balanceMinor ?? fromValue;
  const kinds = (Object.keys(GLYPH) as CycleMarkKind[]).filter((kind) => view.marks.some((mark) => mark.kind === kind));

  return (
    <div className="house-card personal-projection">
      <div className="house-section-head"><h2>Tu ciclo</h2><span className="house-figure">{m(fromValue)} <small>→ {m(toValue)}</small></span></div>
      <span className="house-seg personal-chart-range" role="group" aria-label="Días del gráfico">
        <button type="button" aria-pressed={mode === "cycle"} onClick={() => choose("cycle")}>Este ciclo</button>
        <button type="button" aria-pressed={mode === "upcoming"} onClick={() => choose("upcoming")}>Próximos {UPCOMING_DAYS} días</button>
      </span>
      <span className="house-eyebrow personal-chart-caption">Saldo en tus cuentas, día a día</span>
      <div ref={measure} className="personal-chart-box">
      <svg viewBox={`-2 -24 ${W + 6} ${H + 46}`} width={W + 6} height={H + 46} className={`personal-chart ${doc ? "is-pickable" : ""}`.trim()} role="img"
        tabIndex={doc ? 0 : undefined}
        onPointerDown={doc ? startDrag : undefined}
        onPointerMove={doc ? moveDrag : undefined}
        onPointerUp={doc ? endDrag : undefined}
        onPointerCancel={doc ? endDrag : undefined}
        onClick={doc ? (event) => {
          // El clic que cierra un arrastre no elige otro día.
          if (dragged.current) { dragged.current = false; return; }
          setPicked(pickAt(event.clientX, event.currentTarget.getBoundingClientRect(), true));
        } : undefined}
        onKeyDown={doc ? (event) => {
          if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
          else if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
          else if (event.key === "Escape") setPicked(null);
        } : undefined}
        aria-label={`Saldo del ${dayMonthLabel(first)} al ${dayMonthLabel(last)}. Hoy ${m(fromValue)}; al ${dayMonthLabel(future.at(-1)?.date ?? view.today)}, ${m(toValue)}. ${[...byDate].map(([date, marks]) => `${dayMonthLabel(date)}: ${marks.map((mark) => `${mark.label} ${mark.kind === "income" ? "+" : "−"}${m(mark.amountMinor)}${mark.done ? "" : " (por venir)"}`).join(", ")}`).join(". ")}.${doc ? " Toca un día, desliza el dedo o usa las flechas para ver su detalle." : ""}`}>
        <defs>
          <linearGradient id={`fill-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-data-income)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--color-data-income)" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`past-${uid}`}><rect x={-2} y={-24} width={todayX + 2} height={H + 46} /></clipPath>
          <clipPath id={`ahead-${uid}`}><rect x={todayX} y={-24} width={W - todayX + 6} height={H + 46} /></clipPath>
        </defs>
        {ticks.map((value) => (
          <g key={value}>
            <line x1={L} x2={W} y1={y(value)} y2={y(value)} className={value === 0 ? "personal-chart-base" : "personal-chart-grid"} />
            <text x={L - 6} y={y(value) + 3} textAnchor="end" className="personal-chart-axis">{kLabel(value)}</text>
          </g>
        ))}
        <path d={area} fill={`url(#fill-${uid})`} />
        <path d={line} className="personal-chart-line" clipPath={`url(#past-${uid})`} />
        <path d={line} className="personal-chart-line is-ahead" clipPath={`url(#ahead-${uid})`} />
        <line x1={todayX} x2={todayX} y1={-4} y2={H} className="personal-chart-today" />
        {!todayPillHidden && <g transform={`translate(${todayPillX} -13)`}>
          <rect x={-15} y={-8} width={30} height={16} rx={8} className="personal-chart-today-pill" />
          <text y={4} textAnchor="middle" className="personal-chart-today-label">Hoy</text>
        </g>}
        {/* La raya va debajo de las cifras: encima, las tachaba. */}
        {picked && <line x1={pickedX} x2={pickedX} y1={-4} y2={H} className="personal-chart-picked-line" />}
        {dots.map((dot) => (
          <g key={dot.date}>
            <circle cx={dot.cx} cy={dot.cy} r={4.5} fill={dot.done ? dot.color : "var(--color-surface-paper)"} stroke={dot.color} strokeWidth={2.2} />
            {/* Cerca del borde derecho la cifra va a la IZQUIERDA del punto:
                a la derecha se salía del gráfico y pisaba el saldo final. */}
            <text x={dot.cx > W - 56 ? dot.cx - 8 : dot.cx + 8} y={dot.ly} textAnchor={dot.cx > W - 56 ? "end" : "start"} className={`personal-chart-drop ${dot.net > 0 ? "is-in" : ""}`.trim()}>
              {dot.net > 0 ? "+" : "−"}{Math.round(Math.abs(dot.net) / 100).toLocaleString("es-PE")}
            </text>
          </g>
        ))}
        {/* Con la raya encima, la ficha ya dice ese saldo. */}
        {!(picked && pickedX > W - LABEL_WIDTH) && <text x={W} y={endLabelY} textAnchor="end" className="personal-chart-end">{Math.round(lastPoint.balanceMinor / 100).toLocaleString("es-PE")}</text>}
        {picked && (
          <g className="personal-chart-picked" aria-hidden="true">
            <circle cx={pickedX} cy={y(levelAt(picked))} r={5.5} />
            <g transform={`translate(${tagX} -13)`}>
              <rect x={-tagWidth / 2} y={-10} width={tagWidth} height={20} rx={10} className="personal-chart-tag" />
              <text y={4} textAnchor="middle" className="personal-chart-tag-label">{dayMonthLabel(picked)}<tspan dx={6}>{pickedBalance}</tspan></text>
            </g>
          </g>
        )}
        {dates.map((date, index) => (
          <g key={date}>
            <line x1={x(date)} x2={x(date)} y1={H} y2={H + 4} className="personal-chart-tick" />
            <text x={x(date)} y={H + 16} textAnchor={index === 0 ? "start" : index === dates.length - 1 ? "end" : "middle"} className="personal-chart-axis">
              {index === 0 || index === dates.length - 1 || new Date(`${date}T12:00:00`).getDate() <= 7 ? dayMonthLabel(date) : new Date(`${date}T12:00:00`).getDate()}
            </text>
          </g>
        ))}
      </svg>
      </div>
      <span className="house-legend">
        {kinds.map((kind) => <span key={kind}><i className="is-dot" style={{ background: COLOR[kind] }} />{KIND_NAME[kind]}</span>)}
        <span><i className="is-dot is-ring" />Por venir</span>
      </span>
      {doc && (
        <div className="cycle-day" aria-live={dragging ? "off" : "polite"}>
          {/* Las flechas están desde el principio: antes sólo aparecían después
              de tocar el gráfico. */}
              <div className="cycle-day-head">
                <button type="button" className="cycle-day-step" onClick={() => step(-1)} disabled={pickedOffset <= 0} aria-label="Día anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
                <strong>{!detail || detail.date === view.today ? "Hoy" : dateLong(detail.date).replace(/ de \d{4}$/, "")}{!detail && <small className="cycle-day-hint">Desliza o toca para ver un día</small>}</strong>
                <button type="button" className="cycle-day-step" onClick={() => step(1)} disabled={pickedOffset >= totalDays} aria-label="Día siguiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
              </div>
          {detail && (
            <>
              {detail.rows.length === 0
                ? <p className="cycle-day-empty">{detail.future ? "Sin pagos programados." : "Sin movimientos este día."}</p>
                : (
                  <ul className="cycle-day-rows">
                    {detail.rows.map((row) => (
                      <li key={row.id} className={row.pending ? "is-pending" : undefined}>
                        <span><span className="cycle-day-label">{row.label}</span>{(row.detail || row.pending) && <small>{row.pending ? "Por venir" : row.detail}</small>}</span>
                        <b className={row.sign > 0 ? "is-in" : row.sign < 0 ? "is-out" : undefined}>{row.sign > 0 ? "+" : row.sign < 0 ? "−" : ""}{m(row.amountMinor)}</b>
                      </li>
                    ))}
                  </ul>
                )}
              <p className="cycle-day-balance">{detail.future || detail.date === view.today ? "Saldo estimado" : "Saldo al cierre"} <b>{m(detail.balanceMinor)}</b></p>
              <button type="button" className="button-secondary cycle-day-close" onClick={() => setPicked(null)}>Cerrar</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Un gasto que todavía no existe: con débito, contra lo disponible; con
 *  tarjeta, contra lo que cubre el sueldo que la paga. No escribe nada. */
function SimulateSpend({ view, doc, groups, cuotas }: { view: PersonalCycleView; doc?: ProfileDocument; groups: SimulateGroup[]; cuotas?: CuotaContext }) {
  const id = useId();
  const [raw, setRaw] = useState("");
  /* Además del disponible, el GRUPO (maqueta v2): «¿cabe en Disfrutar?». Sólo
     los grupos con monto asignado, porque sin monto no hay contra qué medir. */
  const planned = groups.filter((group) => group.amountMinor > 0);
  const [groupId, setGroupId] = useState<string>("");
  const group = planned.find((candidate) => candidate.id === groupId);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const amount = montoSimulado(raw, view.currency);
  const [source, setSource] = useState("debito");
  const [date, setDate] = useState(view.today);
  const cards = view.capacity && doc ? doc.creditCards.filter((card) => card.deletedAt == null && !card.archived) : [];
  const paid = useMemo(() => (source === "debito" || !view.capacity || !doc ? undefined
    : capacityOnDate(doc, view.capacity, date).flatMap((entry) => entry.cards.filter((card) => card.cardId === source).map((card) => ({ ...card, stage: entry.stage })))[0]),
  [source, view.capacity, doc, date]);
  const name = !paid || paid.stage.current ? "disponible" : `capacidad de pago de ${stageName(paid.stage)}`;
  const total = paid ? paid.stage.amountMinor : view.availableMinor;
  const left = total - amount;
  const fits = left >= 0;
  return (
    <section className="house-detail personal-simulate">
      {view.frequent.length > 0 && (
        <div className="personal-simulate-chips" role="group" aria-label="Tus gastos frecuentes">
          {view.frequent.map((item) => (
            <button key={item.label} type="button" className={`house-chip is-pick ${amount === item.amountMinor ? "is-on" : ""}`.trim()}
              onClick={() => setRaw((item.amountMinor / 100).toFixed(2))}>{item.label} <b>{m(item.amountMinor)}</b></button>
          ))}
        </div>
      )}
      <label className="field personal-simulate-input">
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(view.currency)}</b>
          <input id={id} autoFocus inputMode="decimal" value={raw} placeholder="0.00" onChange={(event) => setRaw(event.target.value)} />
        </span>
      </label>
      {cards.length > 0 && (
        <div className="personal-simulate-source">
          <div className="field"><span>Pagado con</span><Select value={source} onChange={setSource} ariaLabel="Pagado con" options={[{ value: "debito", label: "Débito" }, ...cards.map((card) => ({ value: card.id, label: card.name }))]} /></div>
          {source !== "debito" && <div className="field"><span>Fecha de compra</span><DateField value={date} onChange={(next) => setDate(next < view.today ? view.today : next)} ariaLabel="Fecha de compra" /></div>}
        </div>
      )}
      <span className="personal-stack is-gauge" role="img" aria-label={`Gasto ${m(amount)}, ${name} ${m(total)}`}>
        <i style={{ width: `${pct(amount, Math.max(total, amount))}%`, background: fits ? "var(--color-ink-primary)" : "var(--color-data-outflow)" }} />
        <i style={{ flex: 1, background: "var(--color-data-income)" }} />
      </span>
      <div className={`personal-answer ${amount === 0 ? "" : fits ? "is-ok" : "is-over"}`.trim()} aria-live="polite">
        <strong>{amount === 0 ? `${name[0].toUpperCase()}${name.slice(1)}: ${m(total)}` : fits ? `Dentro de tu ${name}` : `Supera tu ${name} por ${m(-left)}`}</strong>
        {(paid || (amount > 0 && fits)) && <span>{[amount > 0 && fits ? `Saldo después del gasto: ${m(left)}` : "", paid ? `Pago: ${dayMonthLabel(paid.dueOn)}` : ""].filter(Boolean).join(". ")}</span>}
      </div>
      {cuotas && cuotas.cards.length > 0 && amount > 0 && <CuotaCompare amountMinor={amount} context={cuotas} currency={view.currency} />}
      {planned.length > 0 && (
        <div className="personal-simulate-groups">
          <span className="house-eyebrow">Grupo</span>
          <div className="personal-simulate-chips" role="radiogroup" aria-label="Grupo del gasto">
            {planned.map((candidate) => (
              <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === groupId}
                className={`house-chip is-pick ${candidate.id === groupId ? "is-on" : ""}`.trim()}
                onClick={() => setGroupId(candidate.id === groupId ? "" : candidate.id)}><Glifo emoji={candidate.emoji} antes />{candidate.name}</button>
            ))}
          </div>
          {group && (() => {
            const groupLeft = group.amountMinor - group.spentMinor - amount;
            const scale = Math.max(group.amountMinor, group.spentMinor + amount);
            const color = categoryColor(group);
            return (
              <div className={`personal-answer ${amount === 0 ? "" : groupLeft >= 0 ? "is-ok" : "is-over"}`.trim()} aria-live="polite">
                <span className="house-bar" aria-hidden="true">
                  <i style={{ width: `${pct(group.spentMinor, scale)}%`, background: color }} />
                  {amount > 0 && <i className="is-this" style={{ width: `${pct(amount, scale)}%`, background: groupLeft >= 0 ? color : "var(--color-data-outflow)" }} />}
                </span>
                <strong>{amount === 0 ? `Saldo de ${group.name}: ${m(group.amountMinor - group.spentMinor)}` : groupLeft >= 0 ? `Dentro del monto de ${group.name}` : `Supera el monto de ${group.name}`}</strong>
                <span>{amount === 0 ? `de ${m(group.amountMinor)} asignados` : groupLeft >= 0 ? `Saldo: ${m(groupLeft)} de ${m(group.amountMinor)}` : `Exceso: ${m(-groupLeft)} sobre ${m(group.amountMinor)}`}</span>
              </div>
            );
          })()}
        </div>
      )}
    </section>
  );
}

/* ¿En cuántas cuotas? (Gonzalo, 2026-12-12). La misma compra en 1, 3, 6 y 12
   cuotas con la TEA de la tarjeta elegida: cuota, intereses y qué parte de lo
   libre de tu ciclo se come cada mes. Números, no consejo (ADR-0004). */
function CuotaCompare({ amountMinor, context, currency }: { amountMinor: number; context: CuotaContext; currency: string }) {
  const [cardId, setCardId] = useState(() => context.cards[0].id);
  /* Gonzalo, 2026-12-12: «yo siempre las pago en cuotas sin intereses». Por
     eso arranca sin intereses; con la TEA de la tarjeta es la otra lectura. */
  const [withInterest, setWithInterest] = useState(false);
  const card = context.cards.find((candidate) => candidate.id === cardId) ?? context.cards[0];
  const m = (minor: number) => formatMoney(minor, currency);
  const tea = withInterest ? card.teaPercent : undefined;
  const options = cuotaOptions(amountMinor, tea, context.freeMonthlyMinor);
  const pctText = (share?: number) => (share == null ? "—" : `${Math.round(share * 100)} %`);
  const showFree = context.freeMonthlyMinor != null && context.freeMonthlyMinor > 0;
  return (
    <div className="personal-simulate-groups cuota-compare">
      <span className="house-eyebrow">Pago en cuotas</span>
      <span className="house-seg" role="group" aria-label="Cuotas">
        <button type="button" aria-pressed={!withInterest} onClick={() => setWithInterest(false)}>Sin intereses</button>
        <button type="button" aria-pressed={withInterest} onClick={() => setWithInterest(true)}>Con la TEA</button>
      </span>
      {withInterest && context.cards.length > 1 && (
        <div className="personal-simulate-chips" role="radiogroup" aria-label="Tarjeta">
          {context.cards.map((candidate) => (
            <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === card.id}
              className={`house-chip is-pick ${candidate.id === card.id ? "is-on" : ""}`.trim()}
              onClick={() => setCardId(candidate.id)}>{candidate.name}</button>
          ))}
        </div>
      )}
      <table className="cuota-table">
        <caption className="sr-only">{`${m(amountMinor)} en cuotas ${withInterest ? `con ${card.name}` : "sin intereses"}`}</caption>
        <thead><tr><th scope="col">Cuotas</th><th scope="col">Al mes</th>{withInterest && <th scope="col">Intereses</th>}{showFree && <th scope="col">Del saldo</th>}</tr></thead>
        <tbody>
          {options.map((option) => (
            <tr key={option.count}>
              <th scope="row">{option.count === 1 ? "Contado" : `${option.count}×`}</th>
              <td>{m(option.monthlyMinor)}</td>
              {withInterest && <td>{option.interestMinor > 0 ? `+${m(option.interestMinor)}` : "—"}</td>}
              {showFree && <td>{pctText(option.shareOfFree)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <small className="field-hint">
        {!withInterest
          ? "Sin intereses, el total es el mismo con cualquier número de cuotas."
          : card.teaPercent != null
            ? `Con la TEA de ${card.name} (${card.teaPercent} %), sin seguros ni comisiones.`
            : `${card.name} no tiene TEA anotada: anótala en Tarjetas para ver el costo con intereses.`}
        {showFree ? ` «Del saldo» es la parte que toma la cuota de los ${m(context.freeMonthlyMinor as number)} de saldo en el ciclo de tu sueldo.` : ""}
      </small>
    </div>
  );
}
