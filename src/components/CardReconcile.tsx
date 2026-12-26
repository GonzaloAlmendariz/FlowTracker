/* Deudas › Tarjetas › ⋯ › Conciliar con el banco (plan 2027, fase 6).
 * Subes el CSV del estado de cuenta y ves qué coincide con lo que registraste.
 * El archivo se lee en el aparato y no se guarda. Desde el 2026-12-23 una
 * compra que falta se registra ahí mismo, con la categoría que proponen las
 * reglas y el historial (las mismas de «Por anotar»), y pasa a coincidir. */
import { publishAviso } from "../account/session";
import { useId, useMemo, useRef, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { gastoDesdeCaptura, proponerGasto, type CapturaDelAtajo } from "../data/captures";
import { nombreDeComercio } from "../data/comercios";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { cardLedger, cardOpeningDate, cardOpeningDebtForCurrency, type CardEntry } from "../data/selectors";
import { decodeBankFile, parseBankCsv, reconcile, type BankRow, type ParsedBankCsv } from "../data/reconcile";
import { store } from "../state/useStore";
import { accountViews } from "../state/views";
import { IconConfirmed, IconDocument } from "../visual-kit/icons";
import { categoryOptions } from "./CardStatementForm";
import { Select } from "./Select";

/** Si una compra de ese día ya está dentro de la deuda inicial de la tarjeta o
 *  de su último punto de partida: registrarla la contaría dos veces. El mismo
 *  día cuenta como incluido sólo si ese punto traía un saldo; una tarjeta que
 *  empezó en cero no tenía nada adentro. */
export const isInOpeningDebt = (doc: ProfileDocument, cardId: string, date: string, currency: string): boolean => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId);
  if (!card) return false;
  const checkpoint = (card.checkpoints ?? []).map((point) => point.date).sort().at(-1);
  if (checkpoint && date <= checkpoint) return true;
  const since = cardOpeningDate(card, currency);
  return date < since || (date === since && cardOpeningDebtForCurrency(card, currency) > 0);
};

/** Una fila del banco que falta en la app; con `plan`, coincide con la cuota de
 *  una compra ya registrada en cuotas y no se ofrece registrarla. */
export interface MissingRow { row: BankRow; plan?: string }

/** Compara el archivo con la tarjeta. Una compra en cuotas puede venir en el
 *  banco por su precio entero o cuota por cuota: las dos formas son la misma
 *  compra, y registrarla de nuevo duplicaría la deuda. */
export const reconcileCard = (doc: ProfileDocument, cardId: string, currency: string, rows: readonly BankRow[]) => {
  const entries = cardLedger(doc, cardId).filter((entry) => entry.currency === currency);
  const quotas = entries.filter((entry) => entry.installments);
  const line = (entry: CardEntry) => ({ id: entry.id, date: entry.date, description: entry.installments ? `${entry.label}, cuota 1 de ${entry.installments}` : entry.label, amountMinor: entry.type === "payment" ? -entry.amountMinor : entry.amountMinor });
  /* Una compra en cuotas aparece una vez (su primera cuota), no N filas iguales. */
  const lines = entries.filter((entry) => !entry.installments || (entry.installmentIndex ?? 1) <= 1).map(line);
  const first = reconcile([...rows], lines);
  const taken = new Set(first.matched.map((pair) => pair.ledger.id));
  const planOf = new Map(quotas.map((entry) => [entry.id, doc.movements.find((m) => entry.id === `${m.id}:${entry.installmentIndex}`)]));
  const whole = reconcile(first.onlyInBank, lines.filter((item) => !taken.has(item.id)).flatMap((item) => {
    const movement = planOf.get(item.id);
    return movement ? [{ ...item, amountMinor: movement.amountMinor }] : [];
  }));
  const found = new Set(whole.matched.map((pair) => pair.ledger.id));
  return {
    matchedCount: first.matched.length + whole.matched.length,
    onlyInBank: whole.onlyInBank.map((row): MissingRow => ({ row, plan: quotas.find((entry) => entry.amountMinor === row.amountMinor && entry.date <= row.date)?.label })),
    onlyInApp: first.onlyInApp.filter((item) => !found.has(item.id))
  };
};

/** Cada fila con una clave que no depende de su lugar: al registrar una, las
 *  de abajo suben y con el lugar en la clave perdían la subcategoría elegida. */
export const conClave = (missing: readonly MissingRow[]): Array<MissingRow & { key: string }> => {
  const seen = new Map<string, number>();
  return missing.map((item) => {
    const base = `${item.row.date}-${item.row.amountMinor}-${item.row.description}`;
    const nth = (seen.get(base) ?? 0) + 1;
    seen.set(base, nth);
    return { ...item, key: `${base}-${nth}` };
  });
};

const asCapture = (row: BankRow, cardName: string, currency: string): CapturaDelAtajo => ({
  id: "conciliar", receivedAt: Date.parse(`${row.date}T12:00:00`), fecha: row.date,
  monto: (row.amountMinor / 100).toFixed(2), moneda: currency, comercio: row.description || undefined, tarjeta: cardName
});

const MONEDA: Record<string, string> = { PEN: "soles", USD: "dólares" };

export function CardReconcile({ doc, cardId, cardName, currency: cardCurrency, currencies = [cardCurrency] }: { doc: ProfileDocument; cardId: string; cardName: string; currency: string; currencies?: string[] }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedBankCsv | null>(null);
  const [fileName, setFileName] = useState("");
  /* Las líneas que no dicen su moneda: en una tarjeta de dos monedas se
     pregunta, porque el monto no alcanza para saberlo (DEU-32). */
  const [chosen, setChosen] = useState<string>();
  const rows = parsed && !parsed.error ? parsed.rows : [];
  const sinMoneda = rows.filter((row) => !row.currency).length;
  const pregunta = sinMoneda > 0 && currencies.length > 1;
  const porDefecto = pregunta ? chosen : currencies[0];
  const listo = parsed && !parsed.error && (!pregunta || chosen);
  const lanes = listo ? currencies.map((currency) => ({ currency, rows: rows.filter((row) => (row.currency ?? porDefecto) === currency) })).filter((lane) => lane.rows.length > 0) : [];
  const ajenas = listo ? rows.filter((row) => row.currency && !currencies.includes(row.currency)).length : 0;

  return (
    <div className="card-reconcile">
      <div className="conciliar-archivo">
        <IconDocument size={20} aria-hidden="true" />
        <span><strong>{fileName || "Movimientos en CSV"}</strong><small>{fileName ? "Se lee en este aparato y no se guarda" : "Descárgalos de la banca por internet de tu banco"}</small></span>
        <input ref={input} id={`${id}-file`} className="sr-only" type="file" accept=".csv,text/csv,text/plain" tabIndex={-1} aria-label="Archivo CSV del banco" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setFileName(file.name);
          setChosen(undefined);
          setParsed(parseBankCsv(decodeBankFile(await file.arrayBuffer())));
          event.target.value = "";
        }} />
        <button type="button" className={parsed ? "button-secondary" : "button-primary"} onClick={() => input.current?.click()}>{parsed ? "Cambiar archivo" : "Elegir archivo"}</button>
      </div>
      {parsed?.error && <p className="pay-cost" role="alert">{parsed.error} Usa el CSV de movimientos. El PDF del estado de cuenta no se puede leer.</p>}
      {pregunta && (
        <div className="field">
          <span id={`${id}-moneda`}>{sinMoneda === rows.length ? "Moneda del archivo" : `Moneda de ${sinMoneda} ${sinMoneda === 1 ? "movimiento" : "movimientos"} sin moneda`}</span>
          <div className="scope-chips selector-moneda" role="radiogroup" aria-labelledby={`${id}-moneda`}>
            {currencies.map((code) => <button key={code} type="button" role="radio" aria-checked={chosen === code} className={`scope-chip ${chosen === code ? "is-on" : ""}`.trim()} onClick={() => setChosen(code)}>{code === "USD" ? "Dólares" : "Soles"}</button>)}
          </div>
        </div>
      )}
      {listo && (
        <>
          {ajenas > 0 && <p className="detail-note">{ajenas === 1 ? "1 movimiento está" : `${ajenas} movimientos están`} en una moneda que esta tarjeta no tiene habilitada.</p>}
          <div className="conciliar-monedas">
            {lanes.map((lane) => <ResultadoDeMoneda key={lane.currency} doc={doc} cardId={cardId} cardName={cardName} currency={lane.currency} rows={lane.rows} named={lanes.length > 1 || currencies.length > 1} />)}
          </div>
          {parsed!.skipped > 0 && <p className="detail-note">{parsed!.skipped} {parsed!.skipped === 1 ? "línea no se pudo leer" : "líneas no se pudieron leer"}</p>}
          <p className="detail-note">Coinciden los movimientos con el mismo monto y hasta 3 días de diferencia.</p>
        </>
      )}
    </div>
  );
}

function ResultadoDeMoneda({ doc, cardId, cardName, currency, rows, named }: { doc: ProfileDocument; cardId: string; cardName: string; currency: string; rows: BankRow[]; named: boolean }) {
  const result = useMemo(() => reconcileCard(doc, cardId, currency, rows), [rows, doc, cardId, currency]);
  const total = rows.length;
  const amount = (minor: number) => `${minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;
  return (
    <div className="card-reconcile-result" role={named ? "group" : undefined} aria-label={named ? `Movimientos en ${MONEDA[currency] ?? currency}` : undefined}>
      <section className="conciliar-resumen" role="status">
        <div className="hoja-efecto-fila"><span>{named ? `Coinciden en ${MONEDA[currency] ?? currency}` : "Coinciden"}</span><strong>{result.matchedCount} de {total}</strong></div>
        <div className="hoja-barra conciliar-barra" aria-hidden="true"><i style={{ inlineSize: `${total > 0 ? (result.matchedCount / total) * 100 : 0}%` }} /></div>
        {result.onlyInBank.length === 0 && result.onlyInApp.length === 0 && <p className="pay-outcome is-clear"><IconConfirmed size={16} aria-hidden="true" /><span>Tus registros coinciden con el banco.</span></p>}
      </section>
      {result.onlyInBank.length > 0 && (
        <section className="conciliar-grupo" aria-label="Solo en el banco">
          <h3>Solo en el banco <b>{result.onlyInBank.length}</b></h3>
          <ul>{conClave(result.onlyInBank).map(({ row, plan, key }) => <BankOnlyRow key={key} doc={doc} row={row} cardId={cardId} cardName={cardName} currency={currency} plan={plan} absorbed={isInOpeningDebt(doc, cardId, row.date, currency)} amount={amount(row.amountMinor)} />)}</ul>
        </section>
      )}
      {result.onlyInApp.length > 0 && (
        <section className="conciliar-grupo" aria-label="Solo en FlowTracker">
          <h3>Solo en FlowTracker <b>{result.onlyInApp.length}</b></h3>
          <ul>{result.onlyInApp.map((line) => <li key={line.id}><span className="conciliar-texto"><strong>{line.description}</strong><small>{dayMonthLabel(line.date)}</small></span><b>{amount(line.amountMinor)}</b></li>)}</ul>
        </section>
      )}
    </div>
  );
}

function BankOnlyRow({ doc, row, cardId, cardName, currency, plan, absorbed, amount }: { doc: ProfileDocument; row: BankRow; cardId: string; cardName: string; currency: string; plan?: string; absorbed: boolean; amount: string }) {
  const capture = useMemo(() => asCapture(row, cardName, currency), [row, cardName, currency]);
  const isPurchase = row.amountMinor > 0 && !absorbed && !plan;
  const isPayment = row.amountMinor < 0 && !absorbed;
  const accounts = accountViews(doc).filter((account) => account.currency === currency);
  const proposed = useMemo(() => isPurchase ? proponerGasto(doc, capture).categoryId : undefined, [doc, capture, isPurchase]);
  const [chosen, setChosen] = useState<string>();
  const [fromId, setFromId] = useState("");
  const [error, setError] = useState<string>();
  const registerPayment = () => {
    if (!store.addMovement({ kind: "transfer", amountMinor: -row.amountMinor, date: row.date, note: `Pago ${cardName}`, from: { kind: "account", id: fromId }, to: { kind: "card", id: cardId, currency } })) setError(store.getSnapshot().notice?.message ?? "No se pudo registrar.");
    else publishAviso({ message: `Pago de ${amount} registrado.`, undo: true });
  };
  const categoryId = chosen ?? proposed ?? "";
  const name = nombreDeComercio(row.description) ?? "Sin descripción";
  const register = () => {
    const expense = gastoDesdeCaptura(doc, capture, { pagoKey: `card:${cardId}`, categoryId });
    if ("error" in expense) { setError(expense.error); return; }
    if (!store.addMovement(expense)) setError(store.getSnapshot().notice?.message ?? "No se pudo registrar.");
    else publishAviso({ message: `${name}: gasto registrado.`, undo: true });
  };
  return (
    <li className={isPurchase || isPayment ? "is-registrable" : undefined}>
      <span className="conciliar-texto"><strong>{name}</strong><small>{dayMonthLabel(row.date)}{row.amountMinor < 0 ? ", pago o devolución" : absorbed ? ", incluido en la deuda inicial" : plan ? `, cuota de ${plan}` : ""}</small></span>
      <b>{amount}</b>
      {isPurchase && (
        <span className="conciliar-acciones">
          <Select value={categoryId} placeholder="Subcategoría" ariaLabel={`Subcategoría de ${name}`} options={categoryOptions(doc)} onChange={(value) => { setChosen(value); setError(undefined); }} />
          <button type="button" className="button-secondary" onClick={register} disabled={!categoryId} aria-label={`Registrar ${name}, ${amount}`}>Registrar</button>
        </span>
      )}
      {isPayment && accounts.length > 0 && (
        <span className="conciliar-acciones">
          <Select value={fromId} placeholder="Cuenta de origen" ariaLabel={`Cuenta de origen de ${name}`} options={accounts.map((account) => ({ value: account.id, label: account.name }))} onChange={(value) => { setFromId(value); setError(undefined); }} />
          <button type="button" className="button-secondary" onClick={registerPayment} disabled={!fromId} aria-label={`Registrar pago de ${amount}`}>Registrar pago</button>
        </span>
      )}
      {error && <small className="due-post-error" role="alert">{error}</small>}
    </li>
  );
}
