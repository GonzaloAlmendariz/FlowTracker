/* Deudas › Tarjetas › ⋯ › Conciliar con el banco (plan 2027, fase 6).
 * Subes el CSV del estado de cuenta y ves qué coincide con lo que registraste.
 * El archivo se lee en el aparato y no se guarda. Desde el 2026-12-23 una
 * compra que falta se registra ahí mismo, con la categoría que proponen las
 * reglas y el historial (las mismas de «Por anotar»), y pasa a coincidir. */
import { useId, useMemo, useRef, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { gastoDesdeCaptura, proponerGasto, type CapturaDelAtajo } from "../data/captures";
import { nombreDeComercio } from "../data/comercios";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { cardLedger } from "../data/selectors";
import { parseBankCsv, reconcile, type BankRow, type ParsedBankCsv } from "../data/reconcile";
import { store } from "../state/useStore";
import { IconConfirmed, IconDocument } from "../visual-kit/icons";
import { categoryOptions } from "./CardStatementForm";
import { Select } from "./Select";

/** El día desde el que la app cuenta los consumos de la tarjeta: lo de antes ya
 *  está dentro de su deuda inicial o de su último punto de partida. */
export const cardCountsSince = (doc: ProfileDocument, cardId: string): string => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId);
  return [card?.openingAsOf ?? "", ...(card?.checkpoints ?? []).map((checkpoint) => checkpoint.date)].sort().at(-1) ?? "";
};

const asCapture = (row: BankRow, cardName: string, currency: string): CapturaDelAtajo => ({
  id: "conciliar", receivedAt: Date.parse(`${row.date}T12:00:00`), fecha: row.date,
  monto: (row.amountMinor / 100).toFixed(2), moneda: currency, comercio: row.description || undefined, tarjeta: cardName
});

export function CardReconcile({ doc, cardId, cardName, currency: initialCurrency, currencies = [initialCurrency] }: { doc: ProfileDocument; cardId: string; cardName: string; currency: string; currencies?: string[] }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [currency, setCurrency] = useState(initialCurrency);
  const [parsed, setParsed] = useState<ParsedBankCsv | null>(null);
  const [fileName, setFileName] = useState("");
  const ledger = useMemo(() => cardLedger(doc, cardId)
    .filter((entry) => entry.currency === currency)
    /* Una compra en cuotas aparece una vez (su primera cuota), no N filas iguales. */
    .filter((entry) => !entry.installments || (entry.installmentIndex ?? 1) <= 1)
    .map((entry) => ({ id: `${entry.id}-${entry.installmentIndex ?? 0}`, date: entry.date, description: entry.installments ? `${entry.label}, cuota 1 de ${entry.installments}` : entry.label, amountMinor: entry.type === "payment" ? -entry.amountMinor : entry.amountMinor })), [doc, cardId, currency]);
  const result = useMemo(() => parsed && !parsed.error ? reconcile(parsed.rows, ledger) : null, [parsed, ledger]);
  const since = useMemo(() => cardCountsSince(doc, cardId), [doc, cardId]);
  const total = parsed?.rows.length ?? 0;
  const amount = (minor: number) => `${minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;

  return (
    <div className="card-reconcile">
      {currencies.length > 1 && (
        <div className="scope-chips" role="radiogroup" aria-label="Moneda a conciliar">
          {currencies.map((code) => <button key={code} type="button" role="radio" aria-checked={currency === code} className={`scope-chip ${currency === code ? "is-on" : ""}`.trim()} onClick={() => setCurrency(code)}>{code === "USD" ? "Dólares" : "Soles"}</button>)}
        </div>
      )}
      <div className="conciliar-archivo">
        <IconDocument size={20} aria-hidden="true" />
        <span><strong>{fileName || "Movimientos en CSV"}</strong><small>{fileName ? "Se lee en este aparato y no se guarda" : "Descárgalos de la banca por internet de tu banco"}</small></span>
        <input ref={input} id={`${id}-file`} className="sr-only" type="file" accept=".csv,text/csv,text/plain" tabIndex={-1} aria-label="Archivo CSV del banco" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setFileName(file.name);
          setParsed(parseBankCsv(await file.text()));
          event.target.value = "";
        }} />
        <button type="button" className={parsed ? "button-secondary" : "button-primary"} onClick={() => input.current?.click()}>{parsed ? "Cambiar archivo" : "Elegir archivo"}</button>
      </div>
      {parsed?.error && <p className="pay-cost" role="alert">{parsed.error} Revisa que sea el CSV de movimientos y no el PDF del estado de cuenta.</p>}
      {result && (
        <div className="card-reconcile-result">
          <section className="conciliar-resumen" role="status">
            <div className="hoja-efecto-fila"><span>Coinciden</span><strong>{result.matched.length} de {total}</strong></div>
            <div className="hoja-barra conciliar-barra" aria-hidden="true"><i style={{ inlineSize: `${total > 0 ? (result.matched.length / total) * 100 : 0}%` }} /></div>
            {result.onlyInBank.length === 0 && result.onlyInApp.length === 0 && <p className="pay-outcome is-clear"><IconConfirmed size={16} aria-hidden="true" /><span>Tus registros coinciden con el banco.</span></p>}
            {parsed!.skipped > 0 && <small>{parsed!.skipped} {parsed!.skipped === 1 ? "línea no se pudo leer" : "líneas no se pudieron leer"}</small>}
          </section>
          {result.onlyInBank.length > 0 && (
            <section className="conciliar-grupo" aria-label="Solo en el banco">
              <h3>Solo en el banco <b>{result.onlyInBank.length}</b></h3>
              <ul>{result.onlyInBank.map((row, i) => <BankOnlyRow key={`${row.date}-${row.amountMinor}-${row.description}-${i}`} doc={doc} row={row} cardId={cardId} cardName={cardName} currency={currency} absorbed={row.date <= since} amount={amount(row.amountMinor)} />)}</ul>
            </section>
          )}
          {result.onlyInApp.length > 0 && (
            <section className="conciliar-grupo" aria-label="Solo en FlowTracker">
              <h3>Solo en FlowTracker <b>{result.onlyInApp.length}</b></h3>
              <ul>{result.onlyInApp.map((line) => <li key={line.id}><span className="conciliar-texto"><strong>{line.description}</strong><small>{dayMonthLabel(line.date)}</small></span><b>{amount(line.amountMinor)}</b></li>)}</ul>
            </section>
          )}
          <p className="detail-note">Coinciden los movimientos con el mismo monto y hasta 3 días de diferencia.</p>
        </div>
      )}
    </div>
  );
}

function BankOnlyRow({ doc, row, cardId, cardName, currency, absorbed, amount }: { doc: ProfileDocument; row: BankRow; cardId: string; cardName: string; currency: string; absorbed: boolean; amount: string }) {
  const capture = useMemo(() => asCapture(row, cardName, currency), [row, cardName, currency]);
  const isPurchase = row.amountMinor > 0 && !absorbed;
  const proposed = useMemo(() => isPurchase ? proponerGasto(doc, capture).categoryId : undefined, [doc, capture, isPurchase]);
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState<string>();
  const categoryId = chosen ?? proposed ?? "";
  const name = nombreDeComercio(row.description) ?? "Sin descripción";
  const register = () => {
    const expense = gastoDesdeCaptura(doc, capture, { pagoKey: `card:${cardId}`, categoryId });
    if ("error" in expense) { setError(expense.error); return; }
    if (!store.addMovement(expense)) setError(store.getSnapshot().notice?.message ?? "No se pudo registrar.");
  };
  return (
    <li className={isPurchase ? "is-registrable" : undefined}>
      <span className="conciliar-texto"><strong>{name}</strong><small>{dayMonthLabel(row.date)}{row.amountMinor < 0 ? ", pago o devolución" : absorbed ? ", incluido en la deuda inicial" : ""}</small></span>
      <b>{amount}</b>
      {isPurchase && (
        <span className="conciliar-acciones">
          <Select value={categoryId} placeholder="Categoría" ariaLabel={`Categoría de ${name}`} options={categoryOptions(doc)} onChange={(value) => { setChosen(value); setError(undefined); }} />
          <button type="button" className="button-secondary" onClick={register} disabled={!categoryId} aria-label={`Registrar ${name}, ${amount}`}>Registrar</button>
        </span>
      )}
      {error && <small className="due-post-error" role="alert">{error}</small>}
    </li>
  );
}
