/* Retomar desde hoy (Gonzalo, 2026-12-12): «estuve meses sin llenar y si
 * ahora quiero llenar tengo que hacer trucos matemáticos».
 *
 * Una sola hoja para las dos puertas:
 *   · volver después de una pausa: todas las cuentas y tarjetas a la vez, y
 *     los fijos que quedaron sin confirmar mientras tanto;
 *   · ajustar UNA cuenta o tarjeta (desde su detalle).
 *
 * Se escribe lo que muestra el banco. Un campo vacío no cambia nada: la app
 * sólo guarda un punto de partida donde lo escrito difiere de lo que ya
 * calcula. La diferencia se dice al lado, como dato, y no se registra como
 * gasto ni ingreso (ver `AccountCheckpoint`). */

import { useId, useMemo, useState, type FormEvent } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { accountBalance, cardCheckpointViews, cardCurrencies, cardDebt, currentStatementBalance, missedDuesBefore } from "../data/selectors";
import { todayISO } from "../data/dates";
import { dateLong } from "../data/format";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";

export type RetakeTarget = { kind: "account" | "card"; id: string } | null;

interface AccountRow { key: string; id: string; name: string; emoji?: string; currency: string; appMinor: number }
interface CardRow { key: string; id: string; name: string; emoji?: string; currency: string; appMinor: number; appStatementMinor: number }

const signed = (minor: number, currency: string) => `${minor > 0 ? "+" : minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;

export function RetakeSheet({ doc, open, only, onClose, onDone }: {
  doc: ProfileDocument;
  open: boolean;
  /** Sólo esta cuenta o tarjeta. Sin él, todas (volver de una pausa). */
  only?: RetakeTarget;
  onClose: () => void;
  onDone?: (message: string) => void;
}) {
  const formId = useId();
  const today = todayISO();
  const [values, setValues] = useState<Record<string, string>>({});
  const [skipMissed, setSkipMissed] = useState(true);
  const [error, setError] = useState<string>();

  const accounts = useMemo<AccountRow[]>(() => doc.accounts
    .filter((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja")
    .filter((a) => !only || (only.kind === "account" && only.id === a.id))
    .map((a) => ({ key: `a:${a.id}`, id: a.id, name: a.name, emoji: a.emoji, currency: a.currency, appMinor: accountBalance(doc, a.id, today) })), [doc, only, today]);
  const cards = useMemo<CardRow[]>(() => doc.creditCards
    .filter((c) => c.deletedAt == null && !c.archived)
    .filter((c) => !only || (only.kind === "card" && only.id === c.id))
    .flatMap((c) => cardCurrencies(c).map((currency) => ({
      key: `c:${c.id}:${currency}`, id: c.id, name: c.name, emoji: c.emoji, currency,
      appMinor: cardDebt(doc, c.id, undefined, currency),
      appStatementMinor: currentStatementBalance(doc, c.id, today, currency)
    }))), [doc, only, today]);
  /* Los puntos de partida ya guardados de ESA tarjeta, para quitarlos. Los de
     una cuenta viven en su detalle, junto a sus movimientos. */
  const cardCheckpoints = useMemo(() => (only?.kind === "card" ? cardCheckpointViews(doc, only.id).slice().reverse() : []), [doc, only]);
  const missed = useMemo(() => (only ? [] : missedDuesBefore(doc, today)), [doc, only, today]);
  const missedCount = missed.reduce((sum, due) => sum + due.dates.length, 0);

  const parsed = (key: string, currency: string): number | null | undefined => {
    const raw = values[key]?.trim();
    if (!raw) return undefined; // vacío: sin cambio
    return parseMoneyToMinor(raw, currency);
  };
  const set = (key: string, value: string) => { setValues((prev) => ({ ...prev, [key]: value })); setError(undefined); };

  const accountChanges = accounts.flatMap((row) => {
    const minor = parsed(row.key, row.currency);
    return minor != null && minor !== row.appMinor ? [{ row, minor }] : [];
  });
  const cardChanges = cards.flatMap((row) => {
    const total = parsed(row.key, row.currency);
    const statement = parsed(`${row.key}:mes`, row.currency);
    if (total == null && statement == null) return [];
    const debt = total ?? row.appMinor;
    const closed = statement ?? Math.min(row.appStatementMinor, debt);
    if (debt === row.appMinor && closed === row.appStatementMinor) return [];
    return [{ row, debt, closed }];
  });
  const invalid = [...accounts.map((r) => [r.key, r.currency] as const), ...cards.flatMap((r) => [[r.key, r.currency] as const, [`${r.key}:mes`, r.currency] as const])]
    .some(([key, currency]) => parsed(key, currency) === null);
  const skipping = !only && skipMissed && missedCount > 0;
  const nothing = accountChanges.length === 0 && cardChanges.length === 0 && !skipping;

  const reset = () => { setValues({}); setError(undefined); setSkipMissed(true); };
  const close = () => { reset(); onClose(); };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (invalid) { setError("Revisa los montos: hay uno que no se entiende."); return; }
    if (nothing) { setError("Escribe al menos un saldo o una deuda distinta de la que calcula la app."); return; }
    const byCard = new Map<string, { id: string; debtMinorByCurrency: Record<string, number>; statementMinorByCurrency: Record<string, number> }>();
    for (const change of cardChanges) {
      const entry = byCard.get(change.row.id) ?? { id: change.row.id, debtMinorByCurrency: {}, statementMinorByCurrency: {} };
      entry.debtMinorByCurrency[change.row.currency] = change.debt;
      entry.statementMinorByCurrency[change.row.currency] = change.closed;
      byCard.set(change.row.id, entry);
    }
    /* Una tarjeta con dos monedas es UN punto de partida: la moneda que no se
       tocó entra con lo que la app ya calcula, para no ponerla en cero. */
    for (const entry of byCard.values()) {
      for (const row of cards.filter((r) => r.id === entry.id && !(r.currency in entry.debtMinorByCurrency))) {
        entry.debtMinorByCurrency[row.currency] = row.appMinor;
        entry.statementMinorByCurrency[row.currency] = row.appStatementMinor;
      }
    }
    const ok = store.retakeFrom({
      accounts: accountChanges.map((change) => ({ id: change.row.id, balanceMinor: change.minor })),
      cards: [...byCard.values()],
      skipDues: skipping ? missed.map((due) => ({ ruleId: due.ruleId, dates: due.dates })) : undefined
    });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return; }
    const count = accountChanges.length + byCard.size;
    reset();
    onClose();
    onDone?.(count === 0 ? "Listo: los fijos atrasados quedaron omitidos." : count === 1 ? "Listo: la app sigue desde el saldo de hoy." : `Listo: ${count} cuentas y tarjetas siguen desde hoy.`);
  };

  const single = only ? (accounts[0]?.name ?? cards[0]?.name) : undefined;
  const title = !only ? "Poner mis saldos al día" : only.kind === "account" ? `Ajustar saldo de ${single ?? "la cuenta"}` : `Ajustar deuda de ${single ?? "la tarjeta"}`;

  return (
    <DetailSheet open={open} title={title} onClose={close}>
      <form className="panel-form retake" onSubmit={submit} noValidate>
        <p className="detail-note">
          Escribe lo que te muestra tu banco hoy, {dateLong(today)}. Deja vacío lo que ya cuadra. La app sigue desde ahí. Lo que registraste antes se queda en su fecha y en tus análisis, y la diferencia no cuenta como gasto ni como ingreso.
        </p>

        {accounts.length > 0 && (
          <fieldset className="retake-group">
            {!only && <legend className="task-block-label">Cuentas</legend>}
            {accounts.map((row) => {
              const minor = parsed(row.key, row.currency);
              const gap = minor != null ? minor - row.appMinor : null;
              return (
                <div key={row.key} className="retake-row">
                  <label className="field">
                    <span>{row.emoji ? `${row.emoji} ` : ""}{row.name} <small>· la app calcula {formatMoney(row.appMinor, row.currency)}</small></span>
                    <span className="input-affix"><b>{simboloDeMoneda(row.currency)}</b>
                      <input inputMode="decimal" autoComplete="off" value={values[row.key] ?? ""} onChange={(e) => set(row.key, e.target.value)} placeholder={(row.appMinor / 100).toFixed(2)} aria-describedby={`${formId}-${row.key}`} />
                    </span>
                  </label>
                  <small id={`${formId}-${row.key}`} className="retake-gap" aria-live="polite">
                    {minor === null ? "No se entiende el monto." : gap == null ? "" : gap === 0 ? "Cuadra con la app." : `Sin registrar: ${signed(gap, row.currency)}`}
                  </small>
                </div>
              );
            })}
          </fieldset>
        )}

        {cards.length > 0 && (
          <fieldset className="retake-group">
            {!only && <legend className="task-block-label">Tarjetas</legend>}
            {cards.map((row) => {
              const total = parsed(row.key, row.currency);
              const gap = total != null ? total - row.appMinor : null;
              const several = cards.filter((r) => r.id === row.id).length > 1;
              return (
                <div key={row.key} className="retake-row is-card">
                  <label className="field">
                    <span>{row.emoji ? `${row.emoji} ` : ""}{row.name}{several ? ` (${row.currency})` : ""} <small>· deuda total, con cuotas · la app calcula {formatMoney(row.appMinor, row.currency)}</small></span>
                    <span className="input-affix"><b>{simboloDeMoneda(row.currency)}</b>
                      <input inputMode="decimal" autoComplete="off" value={values[row.key] ?? ""} onChange={(e) => set(row.key, e.target.value)} placeholder={(row.appMinor / 100).toFixed(2)} aria-describedby={`${formId}-${row.key}`} />
                    </span>
                  </label>
                  <label className="field">
                    <span>De eso, pago de este mes <small>· el estado ya cerrado</small></span>
                    <span className="input-affix"><b>{simboloDeMoneda(row.currency)}</b>
                      <input inputMode="decimal" autoComplete="off" value={values[`${row.key}:mes`] ?? ""} onChange={(e) => set(`${row.key}:mes`, e.target.value)} placeholder={(row.appStatementMinor / 100).toFixed(2)} />
                    </span>
                  </label>
                  <small id={`${formId}-${row.key}`} className="retake-gap" aria-live="polite">
                    {total === null ? "No se entiende el monto." : gap == null ? "" : gap === 0 ? "Cuadra con la app." : `Sin registrar: ${signed(gap, row.currency)} de deuda`}
                  </small>
                </div>
              );
            })}
          </fieldset>
        )}

        {missedCount > 0 && (
          <label className="retake-check">
            <input type="checkbox" checked={skipMissed} onChange={(e) => setSkipMissed(e.target.checked)} />
            <span>
              Dar por cerrados {missedCount === 1 ? "1 fijo que quedó" : `${missedCount} fijos que quedaron`} sin confirmar
              <small>{missed.slice(0, 3).map((due) => due.label).join(", ")}{missed.length > 3 ? "…" : ""}. Se omiten esas fechas, no se registran: el saldo de hoy ya los incluye.</small>
            </span>
          </label>
        )}

        <FieldError id={`${formId}-error`}>{error}</FieldError>
        <button type="submit" className="button-primary">{only ? "Usar este saldo desde hoy" : "Guardar mis saldos"}</button>
        <p className="detail-note">Puedes deshacerlo, y cada cuenta guarda sus puntos de partida para quitarlos después.</p>
      </form>
      {cardCheckpoints.length > 0 && (
        <section className="account-detail-activity" aria-label="Puntos de partida de esta tarjeta">
          <h3 className="task-block-label">Puntos de partida</h3>
          <ul className="task-row-list">
            {cardCheckpoints.map((cp) => (
              <li key={`${cp.id}:${cp.currency}`} className="task-row-item">
                <div className="task-row checkpoint-row">
                  <span className="task-row-name">Deuda desde el {dateLong(cp.date)}<small>{cp.gapMinor === 0 ? "Cuadraba con lo registrado" : `Sin registrar antes: ${signed(cp.gapMinor, cp.currency)} · no cuenta como gasto`}</small></span>
                  <strong className="task-row-amount">{formatMoney(cp.debtMinor, cp.currency)}</strong>
                  <button type="button" className="text-button" onClick={() => store.removeCheckpoint(cp.id)} aria-label={`Quitar el punto de partida del ${dateLong(cp.date)}`}>Quitar</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </DetailSheet>
  );
}
