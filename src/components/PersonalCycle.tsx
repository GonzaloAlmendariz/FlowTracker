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
import { useId, useMemo, useState, type ReactNode } from "react";
import { FIGURES } from "../data/figures";
import { formatMoney, montoSimulado, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { CuotaPart, IncomeToConfirm, PathRow, PersonalCycleView } from "../data/personalCycle";
import { store } from "../state/useStore";
import type { ProfileDocument } from "../data/model";
import { capacityOnDate } from "../data/paymentCapacity";
import { CycleChart, MARK_COLOR } from "./CycleChart";
import { DetailSheet } from "./TaskPrimitives";
import { cuotaOptions } from "../data/cuotas";
import { LlevarACasaForm, type HouseholdDeclaration } from "./Domains";
import { DateField } from "./DateField";
import { PaymentCapacityPanel, stageName } from "./PaymentCapacity";
import { Select } from "./Select";
import { publishAviso } from "../account/session";
import { MarcaCategoria } from "./MarcaCategoria";

const LINE_COLOR: Record<string, string | undefined> = { house: MARK_COLOR.house, card: MARK_COLOR.card, fixed: MARK_COLOR.fixed, free: MARK_COLOR.income, reserved: "var(--color-line-strong)" };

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
  /** Registrar el aporte que está por hacer o pendiente. */
  deposit: (amountMinor: number, accountId: string, date: string) => boolean;
}

/** Hasta cuántos pagos de tarjeta van cada uno en su fila; con más, van juntos. */
const CARD_ROWS = 3;

export interface AvailableLine { id: string; kind: "cuentas" | "ingresos" | "card" | "house" | "fixed" | "reserved"; label: string; amountMinor: number; sign: 1 | -1; when?: string }

/** De lo que hay en las cuentas a lo disponible, línea por línea. La suma
 *  cierra siempre: lo que no alcanza a cubrir el dinero de hoy va aparte.
 *  Lo que sale va por fecha (Gonzalo, 2026-12-23: el abono a la casa vence
 *  antes que la tarjeta y salía después). */
export const availableLines = (view: PersonalCycleView): AvailableLine[] => {
  const later = view.laterCards.map((row): Pick<PathRow, "id" | "date" | "kind" | "label" | "amountMinor" | "overdue" | "dueOn"> => ({ ...row, kind: "card" }));
  const outgoing = [...view.path.filter((row) => row.sign < 0), ...later];
  const line = (id: string, kind: AvailableLine["kind"], label: string, rows: typeof outgoing) => {
    const dates = rows.map((row) => row.date).sort();
    const late = rows.filter((row) => row.overdue).length;
    const upcoming = rows.filter((row) => !row.overdue).map((row) => row.date).sort();
    const range = upcoming.length === 0 ? "" : upcoming[0] === upcoming.at(-1) ? dayMonthLabel(upcoming[0]) : `${dayMonthLabel(upcoming[0])} al ${dayMonthLabel(upcoming.at(-1)!)}`;
    /* Un aporte pasado de fecha está pendiente, no vencido: no es una deuda. */
    const lateLabel = kind === "house" ? `Pendiente del ${dayMonthLabel(rows.find((row) => row.overdue)?.dueOn ?? dates[0] ?? "")}` : "Vencido";
    return {
      id, kind, label, amountMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0), sign: -1 as const, first: dates[0] ?? "",
      when: late === 0 ? range : range ? `${lateLabel} y ${range}` : lateLabel
    };
  };
  const cards = outgoing.filter((row) => row.kind === "card");
  const byDate = [
    ...(cards.length > CARD_ROWS ? [line("card", "card", "Compras con tarjeta por pagar", cards)] : cards.map((row) => line(row.id, "card", row.label.replace(/ \(vencido\)$/, ""), [row]))),
    line("house", "house", "Aporte a la casa", outgoing.filter((row) => row.kind === "house")),
    line("fixed", "fixed", "Gastos fijos y préstamos", outgoing.filter((row) => row.kind === "fixed"))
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
export function PersonalCycleTop({ view, groups = [], cuotas, doc, house, onNotify, onReviewIncome, children }: { /** Con «Deshacer». */ onNotify?: (message: string) => void; /** Abre los pendientes, para otro monto u omitir la fecha. */ onReviewIncome?: () => void; view: PersonalCycleView; groups?: SimulateGroup[]; cuotas?: CuotaContext; doc?: ProfileDocument; house?: HomeHouseActions; children?: ReactNode }) {
  const [showingPath, setShowingPath] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [declaring, setDeclaring] = useState<CuotaPart | null>(null);
  const [takingOut, setTakingOut] = useState<PathRow | null>(null);
  const [depositing, setDepositing] = useState<PathRow | null>(null);
  const m = (minor: number) => formatMoney(minor, view.currency);
  const lines = availableLines(view);
  /* La barra reparte lo mismo que dicen las filas, y en su mismo orden. */
  const bars = [...lines.filter((line) => line.sign < 0), { id: "free", kind: "free" as const, label: FIGURES.disponible.label, amountMinor: view.availableMinor }].filter((bar) => bar.amountMinor > 0);
  const total = bars.reduce((sum, bar) => sum + bar.amountMinor, 0);
  const comprometido = view.slices.filter((slice) => slice.kind !== "free").reduce((sum, slice) => sum + slice.amountMinor, 0);
  const faltan = view.shortfallMinor ?? 0;
  const salary = view.salaryToConfirm;
  const path = <MoneyPath view={view} onlyOneCurrency={Boolean(doc?.accounts.some((account) => account.deletedAt == null && !account.archived && account.currency !== view.currency))} house={house}
    onDeclare={(part) => { setShowingPath(false); setDeclaring(part); }} onTakeOut={(row) => { setShowingPath(false); setTakingOut(row); }} onDeposit={(row) => { setShowingPath(false); setDepositing(row); }} />;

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
        <span className="payment-capacity-source">{salary && faltan === 0 ? "Sin el sueldo previsto" : `${faltan > 0 ? "Faltante hasta" : "Hasta"} el ${dayMonthLabel(view.untilDate)}`}</span>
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
        {salary && faltan === 0 && view.openingMinor !== view.availableMinor && (
          <dl className="available-lines">
            <div><dt><span>{FIGURES.enCuentas.label}</span></dt><dd>{formatSigned(view.openingMinor, view.currency)}</dd></div>
            {salary.dueNowMinor > 0 && <div><dt><span>Pagos vencidos o de hoy</span></dt><dd>−{m(salary.dueNowMinor)}</dd></div>}
          </dl>
        )}
        {total > 0 && faltan === 0 && !salary && (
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
        {[...(salary ? [salary] : []), ...view.incomeToConfirm].map((row) => (
          <IncomeCard key={`${row.ruleId}:${row.dueOn}`} view={view} row={row} withSalary={row === salary && faltan === 0} onNotify={onNotify} onReview={onReviewIncome} />
        ))}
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
      <DetailSheet live open={simulating} title="Simular un gasto" onClose={() => setSimulating(false)}>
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
        <DetailSheet open={takingOut != null} title="Retiro de la cuenta común" onClose={() => setTakingOut(null)}>
          {takingOut && <TakeOutForm row={takingOut} house={house} cardId={view.path.find((row) => row.kind === "card" && row.parts?.some((part) => part.house))?.cardId} currency={view.currency} onDone={() => setTakingOut(null)} />}
        </DetailSheet>
      )}
      {house && (
        <DetailSheet open={depositing != null} title="Aporte a la casa" onClose={() => setDepositing(null)}>
          {depositing && <DepositForm row={depositing} house={house} today={view.today} currency={view.currency} onDone={() => setDepositing(null)} />}
        </DetailSheet>
      )}
    </section>
  );
}

const formatSigned = (minor: number, currency: string) => `${minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;

/** Un ingreso fijo cuya fecha llegó y no se registra: va aparte de lo
 *  disponible, con borde punteado porque aún no está en las cuentas. El sueldo
 *  dice además cuánto se dispone al registrarlo; las líneas suman esa cifra. */
function IncomeCard({ view, row, withSalary, onNotify, onReview }: { view: PersonalCycleView; row: IncomeToConfirm; withSalary: boolean; onNotify?: (message: string) => void; onReview?: () => void }) {
  const [error, setError] = useState("");
  const m = (minor: number) => formatMoney(minor, view.currency);
  const salary = withSalary ? view.salaryToConfirm : undefined;
  const until = `Hasta el ${dayMonthLabel(view.untilDate)}`;
  const rest = salary ? salary.withMinor - (view.openingMinor - salary.dueNowMinor + salary.amountMinor - salary.laterMinor) : 0;
  const post = () => {
    if (store.postRecurrence({ ruleId: row.ruleId, date: row.dueOn, amountMinor: row.amountMinor })) onNotify?.(`${row.label}: cobro registrado.`);
    else setError(store.getSnapshot().notice?.message ?? "No se pudo registrar el cobro.");
  };
  return (
    <section className="income-to-confirm" aria-label={`${row.label} por confirmar`}>
      <dl className="available-lines">
        <div><dt><span>{row.label}<small>{dayMonthLabel(row.dueOn)}, por confirmar</small></span></dt><dd>+{m(row.amountMinor)}</dd></div>
        {salary && salary.laterMinor > 0 && <div><dt><span>Pagos previstos<small>{until}</small></span></dt><dd>−{m(salary.laterMinor)}</dd></div>}
        {salary && rest !== 0 && <div><dt><span>{rest > 0 ? "Otros ingresos previstos" : "Reservado para pagos posteriores"}</span></dt><dd>{rest > 0 ? "+" : "−"}{m(Math.abs(rest))}</dd></div>}
        {salary && <div className="is-total"><dt><span>Disponible con el sueldo</span></dt><dd>{m(Math.max(0, salary.withMinor))}</dd></div>}
      </dl>
      <div className="income-to-confirm-actions">
        <button type="button" className="button-primary" onClick={post}>Registrar ingreso</button>
        {onReview && <button type="button" className="button-secondary" onClick={onReview} aria-haspopup="dialog">Otras opciones</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

/** La fecha de una fila del recorrido. Un atrasado dice también de cuándo es:
 *  con sólo «Atrasado», dos meses sin pagar del mismo fijo («Diplomado UX»,
 *  «Diplomado UX») se leían como la misma fila repetida (revisión, 12-dic). */
export function pathDateLabel(row: Pick<PathRow, "date" | "overdue" | "dueOn"> & Partial<Pick<PathRow, "kind">>, today: string): string[] {
  if (row.overdue) return [row.kind === "house" ? "Pendiente" : "Atrasado", dayMonthLabel(row.dueOn ?? row.date)];
  return [row.date === today ? "Hoy" : dayMonthLabel(row.date)];
}

/** «¿Cuánto me falta de verdad?» (Gonzalo, 2026-12-12). Lo que tienes hoy,
 *  y cada cosa con fecha hasta el día antes del sueldo, en orden, hasta el
 *  resultado. Es la misma cuenta que la cifra de arriba, escrita entera. */
function MoneyPath({ view, onlyOneCurrency = false, house, onDeclare, onTakeOut, onDeposit }: { view: PersonalCycleView; /** Hay cuentas en otra moneda y aquí no entran: se dice, o la cifra no coincide con «En tus cuentas hoy». */ onlyOneCurrency?: boolean; house?: HomeHouseActions; onDeclare: (part: CuotaPart) => void; onTakeOut: (row: PathRow) => void; onDeposit: (row: PathRow) => void }) {
  const m = (minor: number) => formatMoney(minor, view.currency);
  /* Lo que se paga después del sueldo ya está descontado de lo disponible, así
     que también se ve aquí, con su fecha. Si falta dinero antes del sueldo la
     cuenta es otra: sólo lo que vence hasta ese día. */
  const later = view.shortfallMinor > 0 ? [] : view.laterCards;
  const end = view.path.reduce((sum, row) => sum + row.sign * row.amountMinor, view.openingMinor) - later.reduce((sum, row) => sum + row.amountMinor, 0);
  // Sólo el primero: el siguiente se registra cuando éste ya está hecho.
  const firstDeposit = house && house.accounts.length > 0 ? view.path.find((row) => row.kind === "house") : undefined;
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
            {row === firstDeposit && (
              <span className="money-path-note"><button type="button" className="button-secondary" onClick={() => onDeposit(row)} aria-haspopup="dialog">Registrar aporte</button></span>
            )}
            {row.kind === "back" && row.awaitsDeposit && (
              <span className="money-path-note">
                <span>La otra parte de {row.label.replace(/^.* te devuelve /, "")}. Entra a la cuenta común con el aporte de ese día y se puede retirar desde esa fecha.</span>
              </span>
            )}
            {row.kind === "back" && !row.awaitsDeposit && (
              <span className="money-path-note">
                <span>La otra parte de {row.label.replace(/^.* te devuelve /, "")}. Ya está en la cuenta común. Al pasarla a tu cuenta, tu saldo proyectado no cambia.</span>
                {house && <button type="button" className="button-secondary" onClick={() => onTakeOut(row)} aria-haspopup="dialog">Retirar {m(row.amountMinor)} de la cuenta común</button>}
              </span>
            )}
            {row.parts?.map((part) => (
              <span key={part.planId} className="money-path-note">
                <span>{part.house
                  ? <>Incluye la cuota de <b>{part.label}</b>, {m(part.amountMinor)}. Es de la casa, que te devuelve la parte de los demás.</>
                  : <>Incluye la cuota de <b>{part.label}</b>, {m(part.amountMinor)}.</>}</span>
                {!part.house && house && <button type="button" className="button-secondary" onClick={() => onDeclare(part)} aria-haspopup="dialog">Pasar {part.label} a la casa</button>}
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
    if (!accountId) { setError("Elige la cuenta de destino."); return; }
    const what = row.label.replace(/^.* te devuelve /, "");
    if (house.takeOut(minor, accountId, `${house.name} te devuelve: ${what}`)) {
      publishAviso({ message: `Transferencia de ${formatMoney(minor, currency)} de la cuenta común a ${accountName}.` });
      onDone();
    } else setError("No se pudo registrar. La casa necesita una cuenta común.");
  };
  return (
    <form className="house-detail take-out-form" onSubmit={submit}>
      <p className="detail-note">Corresponde a la parte de los demás en tu tarjeta. Se registra en los dos perfiles y no es un ingreso ni un gasto de {house.name}.</p>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
          <input id={id} inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} />
        </span>
      </label>
      {house.accounts.length > 1 && (
        <div className="field">
          <span>Cuenta de destino</span>
          <Select value={accountId} onChange={setAccountId} ariaLabel="Cuenta de destino" options={house.accounts.map((account) => ({ value: account.id, label: account.name }))} />
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="detail-actions">
        <button type="submit" className="button-primary">Retirar {formatMoney(parseMoneyToMinor(amount, currency) ?? 0, currency)} a {accountName}</button>
      </div>
    </form>
  );
}

/** El aporte a la casa desde Inicio, con el monto ya escrito. Se guarda en los dos perfiles. */
function DepositForm({ row, house, today, currency, onDone }: { row: PathRow; house: HomeHouseActions; today: string; currency: string; onDone: () => void }) {
  const [amount, setAmount] = useState((row.amountMinor / 100).toFixed(2));
  const [accountId, setAccountId] = useState(house.accounts.length === 1 ? house.accounts[0]!.id : "");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string>();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (!minor || minor <= 0) { setError("Escribe un monto mayor que cero."); return; }
    if (!accountId) { setError("Elige la cuenta de origen."); return; }
    if (!house.deposit(minor, accountId, date)) { setError("No se pudo registrar. La casa necesita una cuenta común."); return; }
    publishAviso({ message: `Aporte de ${formatMoney(minor, currency)} a ${house.name} registrado.`, undo: true });
    onDone();
  };
  return (
    <form className="house-detail take-out-form" onSubmit={submit}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
          <input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} />
        </span>
      </label>
      <div className="field">
        <span>Cuenta de origen</span>
        <Select value={accountId} onChange={(value) => { setAccountId(value); setError(undefined); }} ariaLabel="Cuenta de origen" placeholder="Elegir" options={house.accounts.map((account) => ({ value: account.id, label: account.name }))} />
      </div>
      <div className="field">
        <span>Fecha</span>
        <DateField value={date} onChange={setDate} ariaLabel="Fecha del aporte" />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="detail-actions">
        <button type="submit" className="button-primary">Guardar aporte</button>
      </div>
    </form>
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
          <span className="house-eyebrow">Categoría</span>
          <div className="personal-simulate-chips" role="radiogroup" aria-label="Categoría del gasto">
            {planned.map((candidate) => (
              <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === groupId}
                className={`house-chip is-pick ${candidate.id === groupId ? "is-on" : ""}`.trim()}
                onClick={() => setGroupId(candidate.id === groupId ? "" : candidate.id)}><MarcaCategoria color={categoryColor(candidate)} antes />{candidate.name}</button>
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
            : `${card.name} no tiene TEA registrada. Regístrala en Tarjetas para calcular los intereses.`}
        {showFree ? ` "Del saldo" es la proporción de la cuota sobre los ${m(context.freeMonthlyMinor as number)} de saldo del ciclo.` : ""}
      </small>
    </div>
  );
}
