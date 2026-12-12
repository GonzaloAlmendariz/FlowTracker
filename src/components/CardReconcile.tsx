/* Deudas › Tarjetas › ⋯ › Conciliar con el banco (plan 2027, fase 6).
 * Subes el CSV del estado de cuenta y ves qué coincide con lo que registraste.
 * El archivo se lee en el aparato y no se guarda; el libro no cambia. */
import { useId, useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { cardLedger } from "../data/selectors";
import { parseBankCsv, reconcile, type ParsedBankCsv } from "../data/reconcile";

export function CardReconcile({ doc, cardId, cardName, currency }: { doc: ProfileDocument; cardId: string; cardName: string; currency: string }) {
  const id = useId();
  const [parsed, setParsed] = useState<ParsedBankCsv | null>(null);
  const [fileName, setFileName] = useState("");
  const ledger = useMemo(() => cardLedger(doc, cardId)
    .filter((entry) => entry.currency === currency)
    /* Una compra en cuotas aparece una vez (su primera cuota), no N filas iguales. */
    .filter((entry) => !entry.installments || (entry.installmentIndex ?? 1) <= 1)
    .map((entry) => ({ id: `${entry.id}-${entry.installmentIndex ?? 0}`, date: entry.date, description: entry.installments ? `${entry.label} · cuota de ${entry.installments}` : entry.label, amountMinor: entry.type === "payment" ? -entry.amountMinor : entry.amountMinor })), [doc, cardId, currency]);
  const result = useMemo(() => parsed && !parsed.error ? reconcile(parsed.rows, ledger) : null, [parsed, ledger]);
  const m = (minor: number) => formatMoney(Math.abs(minor), currency);
  const sign = (minor: number) => minor < 0 ? "abono " : "";

  return (
    <div className="card-reconcile">
      <p className="detail-note">Baja de tu banca por internet los movimientos de {cardName} en CSV (BCP, Interbank u otro banco) y súbelos aquí. El archivo se lee en este aparato y no se guarda: no cambia nada de lo que registraste.</p>
      <label className="field" htmlFor={`${id}-file`}>
        <span>Archivo CSV del banco</span>
        <input id={`${id}-file`} type="file" accept=".csv,text/csv,text/plain" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setFileName(file.name);
          setParsed(parseBankCsv(await file.text()));
        }} />
      </label>
      {parsed?.error && <p className="pay-cost" role="alert">{fileName}: {parsed.error} Revisa que sea el CSV de movimientos y no el PDF del estado de cuenta.</p>}
      {result && (
        <div className="card-reconcile-result" role="status">
          <p className="card-reconcile-summary">
            <strong>{result.matched.length} de {parsed!.rows.length}</strong> movimientos del banco coinciden con lo que registraste.
            {parsed!.skipped > 0 && ` ${parsed!.skipped} ${parsed!.skipped === 1 ? "línea no se pudo leer" : "líneas no se pudieron leer"}.`}
          </p>
          {result.onlyInBank.length > 0 && (
            <section aria-label="Están en el banco y no en FlowTracker">
              <h3>Están en el banco y no aquí ({result.onlyInBank.length})</h3>
              <ul>{result.onlyInBank.map((row, i) => <li key={`${row.date}-${i}`}><span>{dayMonthLabel(row.date)}</span><span>{row.description || "Sin descripción"}</span><b>{sign(row.amountMinor)}{m(row.amountMinor)}</b></li>)}</ul>
            </section>
          )}
          {result.onlyInApp.length > 0 && (
            <section aria-label="Están en FlowTracker y no en el banco">
              <h3>Están aquí y no en el banco ({result.onlyInApp.length})</h3>
              <ul>{result.onlyInApp.map((line) => <li key={line.id}><span>{dayMonthLabel(line.date)}</span><span>{line.description}</span><b>{sign(line.amountMinor)}{m(line.amountMinor)}</b></li>)}</ul>
            </section>
          )}
          {result.onlyInBank.length === 0 && result.onlyInApp.length === 0 && <p className="detail-note">Todo cuadra: nada falta de un lado ni del otro.</p>}
          <p className="detail-note">Coinciden si el monto es el mismo al céntimo y las fechas están a 3 días o menos.</p>
        </div>
      )}
    </div>
  );
}
