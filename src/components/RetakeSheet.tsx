/* Actualizar saldos (Gonzalo, 2026-12-12: «estuve meses sin llenar y si ahora
 * quiero llenar tengo que hacer trucos matemáticos»). Desde DEU-63 es completa:
 * lo que falta anotar del iPhone, cuentas, tarjetas y préstamos.
 *
 * Una sola hoja para las dos puertas:
 *   · todos los saldos a la vez, con un resultado al final;
 *   · ajustar UNA cuenta, tarjeta o préstamo, desde su detalle.
 *
 * Se escribe lo que muestra el banco. Un campo vacío no cambia nada: la app
 * sólo guarda un punto de partida donde lo escrito difiere de lo que ya
 * calcula, y la diferencia no se registra como gasto ni ingreso. Lo que pide
 * respuesta aparece junto a su saldo, y sólo cuando existe. */

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { cardCheckpointViews, isLargeAdjustment, missedDuesBefore, nextStatementAccruing, registrationPause, sortedCheckpoints } from "../data/selectors";
import { todayISO } from "../data/dates";
import { dateLong, dayMonthLabel } from "../data/format";
import { retakenDocument, type RetakeCard, type RetakeInput } from "../state/retake";
import { missedTotals, nextDebtPayments, retakeRows, type CardRow, type LoanRow, type RetakeTarget } from "../state/retakeView";
import { buzon } from "../account/buzon";
import { publishAviso } from "../account/session";
import { horaDe } from "../lib/cuando";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { SwitchRow } from "./ProductPrimitives";
import { EstadoTag } from "./EstadoTag";
import { Glifo } from "./Glifo";
import { HojaPie } from "./HojaPie";

export type { RetakeTarget };

type Valores = Record<string, string>;
/** Lo escrito cuando se sale a buscar un movimiento que falta: al volver a la hoja, sigue ahí. */
const pendientes = new Map<string, Valores>();
const claveDe = (doc: ProfileDocument, only: NonNullable<RetakeTarget>) => `${doc.profileId}:${only.kind}:${only.id}:${todayISO()}`;
interface Compra { amountMinor: number; count: number }
/** Lo guardado, para el resultado. */
interface Guardado { at: number; diferencias: { key: string; name: string; minor: number; currency: string }[]; fijos: { key: string; title: string; names: string[]; amounts: string[] }[] }

const signed = (minor: number, currency: string) => `${minor > 0 ? "+" : minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;
const EN_MONEDA: Record<string, string> = { PEN: "soles", USD: "dólares" };
const enMoneda = (currency: string) => EN_MONEDA[currency] ?? currency;
/** «Luz, Agua e Internet». */
const enLista = (names: string[]) => names.length < 2 ? names.join("") : names.length > 3 ? `${names.slice(0, 3).join(", ")} y ${names.length - 3} más` : `${names.slice(0, -1).join(", ")} ${/^h?i(?!e)/i.test(names.at(-1)!) ? "e" : "y"} ${names.at(-1)}`;
const montos = (currencies: string[], of: (currency: string) => number) => currencies.map((currency) => ({ currency, minor: of(currency) }));

/** Lo que la app calcula, hasta que se escribe algo: entonces, si cuadra o cuánto falta. */
function lectura(minor: number | null | undefined, appMinor: number, currency: string): { note: string; tone?: "bad" | "diff" } {
  if (minor === null) return { note: "Monto no válido", tone: "bad" };
  if (minor === undefined) return { note: `En la app: ${formatMoney(appMinor, currency)}` };
  return minor === appMinor ? { note: "Sin diferencia" } : { note: `Diferencia: ${signed(minor - appMinor, currency)}`, tone: "diff" };
}

/** Una fila: qué es y qué calcula la app a la izquierda, lo del banco a la derecha. */
function SaldoFila({ id, name, emoji, currency, value, placeholder = "Sin cambio", onChange, onSettle, note, tone }: { id: string; name: string; emoji?: string; currency?: string; value: string; placeholder?: string; onChange: (value: string) => void; onSettle?: () => void; note?: string; tone?: "bad" | "diff" }) {
  return (
    <div className="saldos-fila">
      <label htmlFor={id}><Glifo emoji={emoji} antes />{name}</label>
      {note && <small id={`${id}-nota`} data-tone={tone} aria-live="polite">{note}</small>}
      <span className="input-affix" data-escrito={value.trim() ? "" : undefined}>{currency && <b>{simboloDeMoneda(currency)}</b>}
        <input id={id} inputMode={currency ? "decimal" : "numeric"} autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} onBlur={onSettle} placeholder={placeholder} aria-invalid={tone === "bad"} aria-describedby={note ? `${id}-nota` : undefined} />
      </span>
    </div>
  );
}

/** Una cifra que la app dice, sin campo. */
const Dato = ({ name, note, figure }: { name: ReactNode; note?: ReactNode; figure: ReactNode }) => <div className="saldos-dato"><span>{name}{note && <small>{note}</small>}</span><strong>{figure}</strong></div>;

/** Lo vencido, pendiente o ya pagado. «Pendiente» viene elegido porque es lo que la app ya dice. */
function Vencido({ name, note, amount, paid, after, onPay, onChange }: { name: string; note: string; amount: string; paid: boolean; /** Lo que se debe al guardar «Pagado». */ after: { name: string; figure: string }; /** Registrar el pago desde una cuenta, en vez de solo bajar la deuda. */ onPay?: () => void; onChange: (paid: boolean) => void }) {
  return (
    <div className="saldos-vencida">
      <Dato name={name} note={note} figure={amount} />
      <div className="scope-chips selector-moneda" role="radiogroup" aria-label={name}>
        {([[false, "Pendiente"], [true, "Pagado"]] as const).map(([value, label]) => (
          <button key={label} type="button" role="radio" aria-checked={paid === value} className={`scope-chip ${paid === value ? "is-on" : ""}`.trim()} onClick={() => onChange(value)}>{label}</button>
        ))}
      </div>
      {paid && (
        <div className="saldos-efecto" role="status">
          <Dato name={after.name} note="El saldo de tus cuentas no cambia" figure={after.figure} />
          {onPay && <button type="button" className="button-secondary" onClick={onPay}>Registrar pago desde una cuenta</button>}
        </div>
      )}
    </div>
  );
}

/** Una compra en cuotas que la app no tenía: cuánto al mes y cuántas faltan. */
function CompraEnCuotas({ currency, maxMinor, value, onSave, onOpen }: { currency: string; maxMinor: number; value?: Compra; onSave: (value: Compra | undefined) => void; onOpen: (open: boolean) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [count, setCount] = useState("");
  const [error, setError] = useState<string>();
  const toggle = (next: boolean) => { setOpen(next); onOpen(next); setError(undefined); };
  const start = () => { setAmount(value ? (value.amountMinor / 100).toFixed(2) : ""); setCount(value ? String(value.count) : ""); toggle(true); window.requestAnimationFrame(() => { document.getElementById(id)?.scrollIntoView({ block: "center" }); document.getElementById(`${id}-monto`)?.focus({ preventScroll: true }); }); };
  const save = () => {
    const amountMinor = parseMoneyToMinor(amount, currency) ?? 0;
    const cuotas = Number(count);
    if (amountMinor <= 0 || !Number.isInteger(cuotas) || cuotas < 1 || cuotas > 120) { setError("Ingresa la cuota mensual y las cuotas pendientes."); return; }
    if (amountMinor * cuotas > maxMinor) { setError(`Las cuotas no pueden superar ${formatMoney(maxMinor, currency)}.`); return; }
    onSave({ amountMinor, count: cuotas }); toggle(false);
  };
  if (!open) return <button type="button" className="button-secondary" onClick={start}>{value ? "Editar compra en cuotas" : "Registrar compra en cuotas"}</button>;
  return (
    <div id={id} className="saldos-compra" role="group" aria-label="Compra en cuotas">
      <p className="saldos-compra-titulo">Compra en cuotas</p>
      <SaldoFila id={`${id}-monto`} name="Cuota mensual" currency={currency} value={amount} placeholder="0.00" onChange={(next) => { setAmount(next); setError(undefined); }} />
      <SaldoFila id={`${id}-cuotas`} name="Cuotas pendientes" value={count} placeholder="0" onChange={(next) => { setCount(next); setError(undefined); }} />
      <FieldError id={`${id}-error`}>{error}</FieldError>
      <div className="saldos-par">
        <button type="button" className="button-secondary" onClick={() => { if (value) onSave(undefined); toggle(false); }}>{value ? "Quitar compra" : "Cancelar"}</button>
        <button type="button" className="button-secondary" onClick={save}>Guardar compra</button>
      </div>
    </div>
  );
}

/** Lo que llegó del iPhone y espera: anotarlo antes evita que aparezca como diferencia. */
function PorAnotar({ onOpen }: { onOpen: () => void }) {
  const { items } = useSyncExternalStore(buzon.subscribe, buzon.getSnapshot, buzon.getSnapshot);
  const { registry } = store.getSnapshot();
  // El buzón es de una persona: en el libro de la casa no hay nada que revisar.
  if (!items.length || registry.profiles.find((profile) => profile.id === registry.activeProfileId)?.kind === "shared") return null;
  return (
    <div className="saldos-tarjeta saldos-anotar">
      <span>Por anotar<small>{items.length === 1 ? "1 movimiento del iPhone sin registrar" : `${items.length} movimientos del iPhone sin registrar`}</small></span>
      <button type="button" className="button-secondary" onClick={onOpen}>Revisar</button>
    </div>
  );
}

const Grupo = ({ title, children }: { title?: string; children: ReactNode }) => <section className="saldos-grupo" aria-label={title}>{title && <h3 className="task-block-label">{title}</h3>}{children}</section>;

function Resultado({ doc, saved, today, onUndo, onDone, onAnotar }: { doc: ProfileDocument; saved: Guardado; today: string; onUndo: () => void; onDone: () => void; onAnotar: () => void }) {
  const rows = retakeRows(doc, null, today);
  const monedas = (list: { currency: string }[]) => [...new Set(list.map((one) => one.currency))].sort();
  const suma = (list: { currency: string; appMinor: number }[], currency: string) => list.filter((one) => one.currency === currency).reduce((sum, one) => sum + one.appMinor, 0);
  const pagos = nextDebtPayments(doc, today);
  const varias = monedas(rows.accounts).length > 1;
  // El formulario se guardó desde abajo: el resultado se lee desde arriba.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.closest(".detail-body")?.scrollTo?.(0, 0); }, []);
  const PAGO = { pago: "Pago:", estimado: "Pago estimado:" };
  return (
    <div ref={top} className="hoja-tarjeta retake is-completa">
      <div className="saldos-guardado" role="status">
        <span>Saldos guardados<small>{dayMonthLabel(today)}, {horaDe(saved.at)}</small></span>
        <button type="button" className="button-secondary" onClick={onUndo}>Deshacer</button>
      </div>
      <div className="saldos-columnas">
        <div className="saldos-columna">
          <Grupo title="Resumen">
            <div className="saldos-tarjeta">
              {montos(monedas(rows.accounts), (currency) => suma(rows.accounts, currency)).map(({ currency, minor }) => <Dato key={currency} name={varias ? `En tus cuentas, en ${enMoneda(currency)}` : "En tus cuentas"} figure={formatMoney(minor, currency)} />)}
              {montos(monedas(rows.cards), (currency) => suma(rows.cards, currency)).filter(({ minor, currency }) => minor !== 0 || currency === "PEN").map(({ currency, minor }) => <Dato key={currency} name={currency === "PEN" ? "Deuda en tarjetas" : `Deuda en tarjetas, en ${enMoneda(currency)}`} note="Incluye cuotas por vencer" figure={formatMoney(minor, currency)} />)}
              {rows.loans.map((loan) => <Dato key={loan.key} name={loan.name} note="Saldo pendiente" figure={formatMoney(loan.appMinor, loan.currency)} />)}
            </div>
          </Grupo>
          {saved.diferencias.length > 0 && (
            <Grupo title="Diferencias">
              <div className="saldos-tarjeta">{saved.diferencias.map((one) => <Dato key={one.key} name={one.name} figure={signed(one.minor, one.currency)} />)}</div>
              <p className="detail-note">No se registran como gasto ni ingreso.</p>
            </Grupo>
          )}
        </div>
        <div className="saldos-columna">
          {pagos.length > 0 && (
            <Grupo title="Próximos pagos">
              <div className="saldos-tarjeta">{pagos.map((one) => <Dato key={one.key} name={one.name} note={one.state === "vencido" ? <><EstadoTag estado="vencido" /> desde el {dayMonthLabel(one.date)}</> : `${PAGO[one.state]} ${dayMonthLabel(one.date)}`} figure={formatMoney(one.amountMinor, one.currency)} />)}</div>
            </Grupo>
          )}
          {saved.fijos.length > 0 && (
            <Grupo title="Fijos">
              <div className="saldos-tarjeta">{saved.fijos.map((one) => <Dato key={one.key} name={one.title} note={enLista(one.names)} figure={one.amounts.map((amount) => <span key={amount}>{amount}</span>)} />)}</div>
            </Grupo>
          )}
          <PorAnotar onOpen={onAnotar} />
        </div>
      </div>
      <HojaPie><button type="button" className="button-primary" onClick={onDone}>Listo</button></HojaPie>
    </div>
  );
}

export function RetakeSheet({ doc, open, only, onClose, onDone, onPay }: {
  doc: ProfileDocument;
  open: boolean;
  /** Sólo esta cuenta, tarjeta o préstamo. Sin él, todos los saldos. */
  only?: RetakeTarget;
  onClose: () => void;
  onDone?: (message: string) => void;
  /** Con una sola tarjeta o préstamo: abre su hoja de pago. */
  onPay?: () => void;
}) {
  const formId = useId();
  const today = todayISO();
  const [values, setValues] = useState<Valores>({});
  /* Lo escrito al salir del campo: los avisos y bloques nuevos no aparecen
     mientras se escribe, ni mueven un botón que se está tocando. */
  const [settled, setSettled] = useState<Valores>({});
  const [paid, setPaid] = useState<Record<string, boolean>>({});
  const [plans, setPlans] = useState<Record<string, Compra | undefined>>({});
  const [editingPlan, setEditingPlan] = useState<Record<string, boolean>>({});
  const [skipMissed, setSkipMissed] = useState(true);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<Guardado | null>(null);

  const latest = useRef(values);
  latest.current = values;
  const pressing = useRef(false);
  const waiting = useRef(false);
  const settle = () => { if (pressing.current) waiting.current = true; else setSettled(latest.current); };
  useEffect(() => {
    if (!open) return;
    const release = () => window.setTimeout(() => { pressing.current = false; if (waiting.current) { waiting.current = false; setSettled(latest.current); } }, 60);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => { window.removeEventListener("pointerup", release); window.removeEventListener("pointercancel", release); };
  }, [open]);

  const unSolo = Boolean(only);
  useEffect(() => {
    const escritos = open && only ? pendientes.get(claveDe(doc, only)) : undefined;
    if (!escritos) return;
    setValues(escritos); setSettled(escritos);
  }, [open, only?.kind, only?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Con un solo saldo no hay otro campo donde ir: la diferencia sale al dejar de escribir. */
  useEffect(() => {
    if (!open || !unSolo) return;
    const wait = window.setTimeout(settle, 400);
    return () => window.clearTimeout(wait);
  }, [open, unSolo, values]); // eslint-disable-line react-hooks/exhaustive-deps

  const { accounts, cards, loans } = useMemo(() => retakeRows(doc, only, today), [doc, only?.kind, only?.id, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const missed = useMemo(() => (only ? [] : missedDuesBefore(doc, today)), [doc, only, today]);
  const missedCount = missed.reduce((sum, due) => sum + due.dates.length, 0);
  const skipping = !only && skipMissed && missedCount > 0;

  const parse = (source: Valores, key: string, currency: string): number | null | undefined => {
    const raw = source[key]?.trim();
    return raw ? parseMoneyToMinor(raw, currency) : undefined; // vacío: sin cambio
  };
  const enEfectivo = (id: string) => doc.accounts.find((one) => one.id === id)?.kind === "cash";
  const mes = (row: CardRow) => `${row.key}:mes`;
  const set = (key: string, value: string) => { setValues((prev) => ({ ...prev, [key]: value })); setError(undefined); };
  const nombre = (row: CardRow) => `${row.name}${cards.filter((one) => one.id === row.id).length > 1 ? `, en ${enMoneda(row.currency)}` : ""}`;

  /** Lo que se guardaría con esos valores. */
  const leer = (source: Valores) => {
    const accountChanges = accounts.flatMap((row) => {
      const minor = parse(source, row.key, row.currency);
      return minor != null && minor !== row.appMinor ? [{ row, minor }] : [];
    });
    const cardChanges = cards.flatMap((row) => {
      const total = parse(source, row.key, row.currency);
      const statement = parse(source, mes(row), row.currency);
      const paidMinor = paid[row.key] ? row.lateMinor : 0;
      const plan = plans[row.key];
      if (total == null && statement == null && !paidMinor && !plan) return [];
      const debt = total ?? row.appMinor - paidMinor;
      const closed = statement ?? Math.min(row.statementMinor - paidMinor, Math.max(0, debt));
      if (debt === row.appMinor && closed === row.statementMinor && !paidMinor && !plan) return [];
      return [{ row, debt, closed, paidMinor, plan }];
    });
    const loanChanges = loans.flatMap((row) => {
      const total = parse(source, row.key, row.currency);
      const paidMinor = paid[row.key] ? row.lateMinor : 0;
      const balance = total ?? Math.max(0, row.appMinor - paidMinor);
      return (total != null && total !== row.appMinor) || paidMinor ? [{ row, balance, paidMinor }] : [];
    });
    const byCard = new Map<string, RetakeCard & { paidOverdue: string[]; plans: { currency: string; amountMinor: number; count: number }[]; statementMinorByCurrency: Record<string, number> }>();
    for (const { row, debt, closed, paidMinor, plan } of cardChanges) {
      const entry = byCard.get(row.id) ?? { id: row.id, debtMinorByCurrency: {}, statementMinorByCurrency: {}, paidOverdue: [], plans: [] };
      entry.debtMinorByCurrency[row.currency] = debt;
      entry.statementMinorByCurrency[row.currency] = closed;
      if (paidMinor) entry.paidOverdue.push(row.currency);
      if (plan) entry.plans.push({ currency: row.currency, ...plan });
      byCard.set(row.id, entry);
    }
    /* Una tarjeta con dos monedas es UN punto de partida: la moneda que no se
       tocó entra con lo que la app ya calcula, para no ponerla en cero. */
    for (const entry of byCard.values()) for (const row of cards.filter((r) => r.id === entry.id && !(r.currency in entry.debtMinorByCurrency))) {
      entry.debtMinorByCurrency[row.currency] = row.appMinor;
      entry.statementMinorByCurrency[row.currency] = row.statementMinor;
    }
    const input: RetakeInput = {
      accounts: accountChanges.map(({ row, minor }) => ({ id: row.id, balanceMinor: minor })),
      cards: [...byCard.values()],
      loans: loanChanges.map(({ row, balance, paidMinor }) => ({ id: row.id, balanceMinor: balance, paidOverdue: paidMinor > 0 })),
      skipDues: skipping ? missed.map((due) => ({ ruleId: due.ruleId, dates: due.dates })) : undefined
    };
    /* La diferencia es lo que falta registrar: el pago de lo vencido ya se dijo. */
    const diferencias = [
      ...accountChanges.map(({ row, minor }) => ({ key: row.key, name: row.name, minor: minor - row.appMinor, currency: row.currency })),
      ...cardChanges.map(({ row, debt, paidMinor }) => ({ key: row.key, name: nombre(row), minor: debt - row.appMinor + paidMinor, currency: row.currency })),
      ...loanChanges.map(({ row, balance, paidMinor }) => ({ key: row.key, name: row.name, minor: balance - row.appMinor + paidMinor, currency: row.currency }))
    ].filter((one) => one.minor !== 0);
    return { input, cardChanges, loanBalances: new Map(loanChanges.map(({ row, balance }) => [row.key, balance])), diferencias, count: accountChanges.length + byCard.size + loanChanges.length };
  };
  const quieto = leer(settled);
  const exceso = quieto.cardChanges.find((change) => change.closed > Math.max(0, change.debt));

  /* Cómo quedaría el próximo pago de una tarjeta, con la misma cuenta que se guarda. */
  const previa = useMemo(() => {
    if (!quieto.cardChanges.length || exceso) return null;
    let n = 0;
    return retakenDocument(doc, { cards: quieto.input.cards }, today, Date.now(), (prefix) => `${prefix}-previa-${n += 1}`);
  }, [doc, settled, paid, plans, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const pagar = onPay && (() => { close(); onPay(); });
  const reset = () => { if (only) pendientes.delete(claveDe(doc, only)); setValues({}); setSettled({}); setPaid({}); setPlans({}); setEditingPlan({}); setError(undefined); setSkipMissed(true); setSaved(null); };
  const close = () => { reset(); onClose(); };
  const revisar = () => { const escritos = values; close(); if (only) pendientes.set(claveDe(doc, only), escritos); window.location.hash = "movimientos/todos"; };
  const anotar = () => { close(); window.location.hash = "movimientos/por-anotar"; };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSettled(values);
    const campos = [...accounts.map((r) => [r.key, r.currency] as const), ...loans.map((r) => [r.key, r.currency] as const), ...cards.flatMap((r) => [[r.key, r.currency] as const, [mes(r), r.currency] as const])];
    const malo = campos.find(([key, currency]) => parse(values, key, currency) === null);
    const bajoCero = accounts.find((row) => enEfectivo(row.id) && (parse(values, row.key, row.currency) ?? 0) < 0);
    if (bajoCero) { setError("El efectivo no puede ser negativo."); document.getElementById(`${formId}-${bajoCero.key}`)?.focus(); return; }
    if (malo) { const fila = [...accounts, ...loans].find((r) => r.key === malo[0])?.name ?? cards.filter((r) => r.key === malo[0] || mes(r) === malo[0]).map(nombre)[0]; setError(`Corrige el monto de ${fila}. Usa solo números, por ejemplo 45.90.`); document.getElementById(`${formId}-${malo[0]}`)?.focus(); return; }
    const { input, diferencias, count } = leer(values);
    if (count === 0 && !skipping) { setError("No hay cambios por guardar."); return; }
    if (!store.retakeFrom(input)) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); store.clearNotice(); return; }
    if (!only) {
      const fijos = (["expense", "income"] as const).flatMap((type) => {
        const list = missed.filter((due) => due.type === type);
        return list.length ? [{ key: type, title: `${type === "income" ? "Ingresos" : "Gastos"} ${skipping ? "omitidos" : "sin confirmar"}`, names: list.map((due) => due.label), amounts: missedTotals(list) }] : [];
      });
      setSaved({ at: Date.now(), diferencias, fijos });
      return;
    }
    close();
    onDone?.("Saldo guardado");
  };
  /* Vuelve todo junto y la hoja conserva lo escrito, para corregirlo. */
  const undo = () => { if (store.undo()) setSaved(null); };

  const single = only ? (accounts[0]?.name ?? cards[0]?.name ?? loans[0]?.name) : undefined;
  const title = saved ? `Saldos al ${dayMonthLabel(today)}` : !only ? "Actualizar saldos" : only.kind === "card" ? `Ajustar deuda de ${single ?? "la tarjeta"}` : `Ajustar saldo de ${single ?? (only.kind === "loan" ? "el préstamo" : "la cuenta")}`;

  /* Los puntos de partida ya guardados de ESA tarjeta o préstamo, para
     quitarlos. Los de una cuenta viven en su detalle, junto a sus movimientos. */
  const puntos = useMemo(() => {
    if (only?.kind === "card") return cardCheckpointViews(doc, only.id).slice().reverse().map((cp) => ({ key: `${cp.id}:${cp.currency}`, id: cp.id, date: cp.date, label: "Deuda", amount: formatMoney(cp.debtMinor, cp.currency), note: cp.gapMinor === 0 ? "Sin diferencia" : `Diferencia: ${signed(cp.gapMinor, cp.currency)}` }));
    const loan = only?.kind === "loan" ? doc.loans?.find((item) => item.id === only.id) : undefined;
    return sortedCheckpoints(loan?.checkpoints).reverse().map((cp) => ({ key: cp.id, id: cp.id, date: cp.date, label: "Saldo", amount: formatMoney(cp.balanceMinor, loan!.currency), note: undefined }));
  }, [doc, only]);

  const tarjeta = (row: CardRow) => {
    const change = quieto.cardChanges.find((one) => one.row.key === row.key);
    const plan = plans[row.key];
    const nextMinor = previa && change ? nextStatementAccruing(previa, row.id, today, row.currency) : 0;
    /* Lo que no explica ningún registro va al estado abierto. Si son cuotas,
       cobrarlas juntas inflaría ese mes (DEU-45). */
    const sinDetalle = nextMinor - row.nextMinor + (plan ? plan.amountMinor * (plan.count - 1) : 0);
    const restoMinor = sinDetalle - (plan ? plan.amountMinor * plan.count : 0);
    const name = nombre(row);
    return (
      <div key={row.key} className="saldos-tarjeta" role="group" aria-label={name}>
        {(!only || cards.length > 1) && <p className="saldos-nombre"><Glifo emoji={row.emoji} antes />{name}</p>}
        <SaldoFila id={`${formId}-${row.key}`} name="Deuda total" currency={row.currency} value={values[row.key] ?? ""} onChange={(value) => set(row.key, value)} onSettle={settle}
          {...lectura(parse(settled, row.key, row.currency), row.appMinor, row.currency)} />
        <SaldoFila id={`${formId}-${mes(row)}`} name={`Pago del ${dayMonthLabel(row.dueOn)}`} currency={row.currency} value={values[mes(row)] ?? ""} onChange={(value) => set(mes(row), value)} onSettle={settle}
          {...(exceso?.row.key === row.key ? { note: "Supera la deuda total", tone: "bad" as const } : lectura(parse(settled, mes(row), row.currency), row.statementMinor, row.currency))} />
        {(sinDetalle > 0 || plan) && change && previa && (
          <div className="saldos-estimado">
            <Dato name={`Pago estimado del ${dayMonthLabel(row.nextDueOn)}`} note={restoMinor > 0 ? `Incluye ${formatMoney(restoMinor, row.currency)} de compras sin registrar` : undefined} figure={formatMoney(nextMinor, row.currency)} />
            <CompraEnCuotas currency={row.currency} maxMinor={sinDetalle} value={plan} onSave={(next) => { setPlans((prev) => ({ ...prev, [row.key]: next })); setError(undefined); }} onOpen={(isOpen) => setEditingPlan((prev) => ({ ...prev, [row.key]: isOpen }))} />
          </div>
        )}
        {row.lateMinor > 0 && <Vencido name="Deuda vencida" note={`Desde el ${dayMonthLabel(row.lateSince!)}`} amount={formatMoney(row.lateMinor, row.currency)} paid={paid[row.key] === true}
          after={{ name: "Deuda total después", figure: formatMoney(change?.debt ?? row.appMinor, row.currency) }} onPay={pagar}
          onChange={(next) => { setPaid((prev) => ({ ...prev, [row.key]: next })); setError(undefined); }} />}
      </div>
    );
  };
  const prestamo = (row: LoanRow) => (
    <div key={row.key} className="saldos-tarjeta" role="group" aria-label={row.name}>
      {!only && <p className="saldos-nombre"><Glifo emoji={row.emoji} antes />{row.name}</p>}
      <SaldoFila id={`${formId}-${row.key}`} name="Saldo pendiente" currency={row.currency} value={values[row.key] ?? ""} onChange={(value) => set(row.key, value)} onSettle={settle}
        {...lectura(parse(settled, row.key, row.currency), row.appMinor, row.currency)} />
      {row.lateMinor > 0 && <Vencido name={row.lateCount === 1 ? `Cuota del ${dayMonthLabel(row.lateSince!)}` : `${row.lateCount} cuotas desde el ${dayMonthLabel(row.lateSince!)}`} note={row.lateCount === 1 ? "Vencida, sin pago registrado" : "Vencidas, sin pago registrado"} amount={formatMoney(row.lateMinor, row.currency)} paid={paid[row.key] === true}
        after={{ name: "Saldo pendiente después", figure: formatMoney(quieto.loanBalances.get(row.key) ?? row.appMinor, row.currency) }} onPay={pagar}
        onChange={(next) => { setPaid((prev) => ({ ...prev, [row.key]: next })); setError(undefined); }} />}
    </div>
  );

  /* Una diferencia grande suele ser un movimiento que falta. Se ofrece buscarlo y se
     puede guardar igual. Después de semanas sin registrar no: retomar es el punto. */
  const mayor = only && !registrationPause(doc, today) ? quieto.diferencias.find((one) => isLargeAdjustment(one.minor, one.currency)) : undefined;
  const cuenta = only?.kind === "account" ? accounts[0] : undefined;
  const escrito = cuenta && parse(settled, cuenta.key, cuenta.currency);
  const efectivo = cuenta && enEfectivo(cuenta.id);
  const bajoCero = efectivo && escrito != null && escrito < 0;

  const principal = accounts.some((row) => row.currency === "PEN") ? "PEN" : accounts[0]?.currency;
  const enCuentas = accounts.filter((row) => row.currency === principal);
  const antes = enCuentas.reduce((sum, row) => sum + row.appMinor, 0);
  // El total acompaña lo que se escribe; los avisos de cada fila esperan a salir del campo.
  const ahora = enCuentas.reduce((sum, row) => sum + (parse(values, row.key, row.currency) ?? row.appMinor), 0);

  return (
    <DetailSheet open={open} title={title} onClose={close} wide={!only} focusField={only?.kind === "account"}>
      {saved ? <Resultado doc={doc} saved={saved} today={today} onUndo={undo} onDone={close} onAnotar={anotar} /> : (
        <form className={`hoja-tarjeta retake ${only ? "" : "is-completa"}`.trim()} onSubmit={submit} noValidate
          onPointerDown={(event) => { pressing.current = Boolean((event.target as Element).closest("button")); }}>
          <p className="detail-note">{efectivo ? "Saldo" : cuenta ? "Saldo del banco" : "Saldos de tu banco"} al {dayMonthLabel(today)}</p>
          {!only && <PorAnotar onOpen={anotar} />}
          <div className="saldos-columnas">
            {(accounts.length > 0 || loans.length > 0 || missedCount > 0) && (
              <div className="saldos-columna">
                {accounts.length > 0 && (
                  <Grupo title={only ? undefined : "Cuentas"}>
                    <div className="saldos-tarjeta">
                      {cuenta ? <>
                        <SaldoFila id={`${formId}-${cuenta.key}`} name="Saldo de hoy" currency={cuenta.currency} value={values[cuenta.key] ?? ""} placeholder="0.00" onChange={(value) => set(cuenta.key, value)} onSettle={settle}
                          {...(escrito === null ? { note: "Monto no válido", tone: "bad" as const } : bajoCero ? { note: "No puede ser negativo", tone: "bad" as const } : { note: `En la app: ${formatMoney(cuenta.appMinor, cuenta.currency)}` })} />
                        <div aria-live="polite"><Dato name="Diferencia" figure={escrito == null || bajoCero ? "" : escrito === cuenta.appMinor ? "Sin diferencia" : signed(escrito - cuenta.appMinor, cuenta.currency)} /></div>
                      </> : accounts.map((row) => <SaldoFila key={row.key} id={`${formId}-${row.key}`} name={row.name} emoji={row.emoji} currency={row.currency} value={values[row.key] ?? ""} onChange={(value) => set(row.key, value)} onSettle={settle}
                        {...lectura(parse(settled, row.key, row.currency), row.appMinor, row.currency)} />)}
                    </div>
                  </Grupo>
                )}
                {loans.length > 0 && <Grupo title={only ? undefined : "Préstamos"}>{loans.map(prestamo)}</Grupo>}
                {missedCount > 0 && (
                  <Grupo title="Fijos">
                    <SwitchRow className="retake-check" checked={skipMissed} onChange={setSkipMissed}
                      label={`Omitir ${missedCount === 1 ? "1 fijo" : `${missedCount} fijos`} sin confirmar`}
                      detail={<>{missed.map((due) => <span key={due.ruleId}>{due.label}, {due.type === "income" ? "+" : ""}{formatMoney(due.amountMinor, due.currency)}</span>)}</>} />
                  </Grupo>
                )}
              </div>
            )}
            {cards.length > 0 && <div className="saldos-columna"><Grupo title={only ? undefined : "Tarjetas"}>{cards.map(tarjeta)}</Grupo></div>}
          </div>
          {mayor && !bajoCero && (
            <div className="saldos-tarjeta saldos-anotar" role="status">
              <span>Diferencia mayor<small>Puede faltar un movimiento</small></span>
              <button type="button" className="button-secondary" onClick={revisar}>Ver movimientos</button>
            </div>
          )}
          {only && <p className="detail-note saldos-pie">{only.kind === "loan" ? "Los pagos registrados se conservan." : store.getSnapshot().registry.profiles.some((profile) => profile.id === doc.profileId && profile.kind === "shared") ? "No se registra como gasto ni ingreso. Los aportes no cambian." : "No se registra como gasto ni ingreso."}</p>}
          {puntos.length > 0 && (
            <section className="account-detail-activity" aria-label="Ajustes de saldo">
              <h3 className="task-block-label">Ajustes de saldo</h3>
              <ul className="task-row-list">
                {puntos.map((cp) => (
                  <li key={cp.key} className="task-row-item">
                    <div className="task-row checkpoint-row">
                      <span className="task-row-name">{cp.label} al {dayMonthLabel(cp.date)}{cp.note && <small>{cp.note}</small>}</span>
                      <strong className="task-row-amount">{cp.amount}</strong>
                      <button type="button" className="button-secondary" onClick={() => { if (store.removeCheckpoint(cp.id)) publishAviso({ message: "Ajuste retirado.", undo: true }); else setError(store.getSnapshot().notice?.message ?? "No se pudo quitar el ajuste."); }} aria-label={`Quitar el ajuste del ${dateLong(cp.date)}`}>Quitar</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <HojaPie>
            {!only && principal && <Dato name={`En tus cuentas, en ${enMoneda(principal)}`} note={`Antes: ${formatMoney(antes, principal)}`} figure={formatMoney(ahora, principal)} />}
            <FieldError id={`${formId}-error`}>{error}</FieldError>
            <button type="submit" className="button-primary" disabled={Object.values(editingPlan).some(Boolean) || Boolean(exceso)}>{only ? "Guardar saldo" : "Guardar saldos"}</button>
          </HojaPie>
        </form>
      )}
    </DetailSheet>
  );
}
