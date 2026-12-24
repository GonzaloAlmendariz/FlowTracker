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
import { accountBalance, cardCheckpointViews, cardCurrencies, cardDebt, cardDueForClose, cardLastClose, currentStatementBalance, missedDuesBefore, overdueStatement } from "../data/selectors";
import { todayISO } from "../data/dates";
import { dateLong, dayMonthLabel } from "../data/format";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { SwitchRow } from "./ProductPrimitives";
import { Glifo } from "./Glifo";

export type RetakeTarget = { kind: "account" | "card"; id: string } | null;

interface AccountRow { key: string; id: string; name: string; emoji?: string; currency: string; appMinor: number }
interface CardRow { key: string; id: string; name: string; emoji?: string; currency: string; appMinor: number; appStatementMinor: number; lateMinor: number; lateSince?: string; dueOn?: string }

const signed = (minor: number, currency: string) => `${minor > 0 ? "+" : minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor), currency)}`;

/** Lo que la app calcula, hasta que se escribe algo: entonces, si cuadra o cuánto falta. */
function lectura(minor: number | null | undefined, appMinor: number, currency: string): { note: string; tone?: "bad" | "diff" } {
  if (minor === null) return { note: "Monto no válido", tone: "bad" };
  if (minor === undefined) return { note: `En la app: ${formatMoney(appMinor, currency)}` };
  return minor === appMinor ? { note: "Sin diferencia" } : { note: `Sin registrar: ${signed(minor - appMinor, currency)}`, tone: "diff" };
}

/** Una fila: qué es y qué calcula la app a la izquierda, lo del banco a la derecha. */
function SaldoFila({ id, name, emoji, currency, value, onChange, note, tone }: { id: string; name: string; emoji?: string; currency: string; value: string; onChange: (value: string) => void; note: string; tone?: "bad" | "diff" }) {
  return (
    <div className="saldos-fila">
      <label htmlFor={id}><Glifo emoji={emoji} antes />{name}</label>
      <small id={`${id}-nota`} data-tone={tone} aria-live="polite">{note}</small>
      <span className="input-affix"><b>{simboloDeMoneda(currency)}</b>
        <input id={id} inputMode="decimal" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} placeholder="Sin cambio" aria-invalid={tone === "bad"} aria-describedby={`${id}-nota`} />
      </span>
    </div>
  );
}

/** Lo vencido de la tarjeta: pendiente o ya pagado, y cómo queda el ajuste. */
function DeudaVencida({ row, paid, change, onChange }: { row: CardRow; paid: boolean; change?: { closed: number }; onChange: (paid: boolean) => void }) {
  const id = useId();
  const keptMinor = change && !paid ? Math.min(row.lateMinor, change.closed) : 0;
  return (
    <>
      <div className="saldos-vencida">
        <span id={id}>Deuda vencida</span><strong>{formatMoney(row.lateMinor, row.currency)}</strong>
        <small>Desde el {dayMonthLabel(row.lateSince!)}</small>
        <div className="scope-chips selector-moneda" role="radiogroup" aria-labelledby={id}>
          {([[false, "Pendiente"], [true, "Pagado"]] as const).map(([value, label]) => (
            <button key={label} type="button" role="radio" aria-checked={paid === value} className={`scope-chip ${paid === value ? "is-on" : ""}`.trim()} onClick={() => onChange(value)}>{label}</button>
          ))}
        </div>
      </div>
      {change && (
        <dl className="cost-figures saldos-despues" aria-label="Después del ajuste" aria-live="polite">
          <div><dt>Vencido después del ajuste</dt><dd>{formatMoney(keptMinor, row.currency)}</dd></div>
          <div><dt>Pago de este mes{row.dueOn && row.dueOn >= todayISO() && <small>Vence el {dayMonthLabel(row.dueOn)}</small>}</dt><dd>{formatMoney(Math.max(0, change.closed - keptMinor), row.currency)}</dd></div>
        </dl>
      )}
    </>
  );
}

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
  /* Lo vencido sigue pendiente mientras no se diga que ya se pagó: ajustar la
     deuda no la paga (DEU-54). */
  const [latePaid, setLatePaid] = useState<Record<string, boolean>>({});
  const [skipMissed, setSkipMissed] = useState(true);
  const [error, setError] = useState<string>();

  const accounts = useMemo<AccountRow[]>(() => doc.accounts
    .filter((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja")
    .filter((a) => !only || (only.kind === "account" && only.id === a.id))
    .map((a) => ({ key: `a:${a.id}`, id: a.id, name: a.name, emoji: a.emoji, currency: a.currency, appMinor: accountBalance(doc, a.id, today) })), [doc, only, today]);
  const cards = useMemo<CardRow[]>(() => doc.creditCards
    .filter((c) => c.deletedAt == null && !c.archived)
    .filter((c) => !only || (only.kind === "card" && only.id === c.id))
    .flatMap((c) => cardCurrencies(c).map((currency) => { const late = overdueStatement(doc, c.id, today, currency); return ({
      key: `c:${c.id}:${currency}`, id: c.id, name: c.name, emoji: c.emoji, currency,
      appMinor: cardDebt(doc, c.id, undefined, currency),
      appStatementMinor: currentStatementBalance(doc, c.id, today, currency),
      lateMinor: late?.amountMinor ?? 0, lateSince: late?.dueOn, dueOn: cardDueForClose(c, cardLastClose(c, today))
    }); })), [doc, only, today]);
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
    const paidLate = row.lateMinor > 0 && latePaid[row.key] === true;
    if (total == null && statement == null && !paidLate) return [];
    const debt = total ?? row.appMinor - (paidLate ? row.lateMinor : 0);
    const closed = statement ?? Math.min(row.appStatementMinor - (paidLate ? row.lateMinor : 0), debt);
    if (debt === row.appMinor && closed === row.appStatementMinor && !paidLate) return [];
    return [{ row, debt, closed, paidLate }];
  });
  const invalid = [...accounts.map((r) => [r.key, r.currency] as const), ...cards.flatMap((r) => [[r.key, r.currency] as const, [`${r.key}:mes`, r.currency] as const])]
    .some(([key, currency]) => parsed(key, currency) === null);
  const skipping = !only && skipMissed && missedCount > 0;
  const nothing = accountChanges.length === 0 && cardChanges.length === 0 && !skipping;

  const reset = () => { setValues({}); setLatePaid({}); setError(undefined); setSkipMissed(true); };
  const close = () => { reset(); onClose(); };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (invalid) { setError("Hay un monto no válido"); return; }
    if (nothing) { setError("No hay cambios por guardar"); return; }
    const byCard = new Map<string, { id: string; debtMinorByCurrency: Record<string, number>; statementMinorByCurrency: Record<string, number>; paidOverdue: string[] }>();
    for (const change of cardChanges) {
      const entry = byCard.get(change.row.id) ?? { id: change.row.id, debtMinorByCurrency: {}, statementMinorByCurrency: {}, paidOverdue: [] };
      entry.debtMinorByCurrency[change.row.currency] = change.debt;
      entry.statementMinorByCurrency[change.row.currency] = change.closed;
      if (change.paidLate) entry.paidOverdue.push(change.row.currency);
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
    onDone?.(count === 0 ? "Fijos atrasados omitidos" : count === 1 ? "Saldo guardado" : `${count} saldos guardados`);
  };

  const single = only ? (accounts[0]?.name ?? cards[0]?.name) : undefined;
  const title = !only ? "Actualizar saldos" : only.kind === "account" ? `Ajustar saldo de ${single ?? "la cuenta"}` : `Ajustar deuda de ${single ?? "la tarjeta"}`;

  return (
    <DetailSheet open={open} title={title} onClose={close}>
      <form className="panel-form retake" onSubmit={submit} noValidate>
        <p className="detail-note">Saldos de tu banco al {dayMonthLabel(today)}</p>

        {accounts.length > 0 && (
          <fieldset className="saldos-grupo">
            {!only && <legend className="task-block-label">Cuentas</legend>}
            <div className="saldos-tarjeta">
              {accounts.map((row) => {
                const minor = parsed(row.key, row.currency);
                return <SaldoFila key={row.key} id={`${formId}-${row.key}`} name={row.name} emoji={row.emoji} currency={row.currency} value={values[row.key] ?? ""} onChange={(value) => set(row.key, value)}
                  {...lectura(minor, row.appMinor, row.currency)} />;
              })}
            </div>
          </fieldset>
        )}

        {cards.length > 0 && (
          <fieldset className="saldos-grupo">
            {!only && <legend className="task-block-label">Tarjetas</legend>}
            {cards.map((row) => {
              const several = cards.filter((r) => r.id === row.id).length > 1;
              const name = `${row.name}${several ? ` (${row.currency})` : ""}`;
              const month = `${row.key}:mes`;
              return (
                <div key={row.key} className="saldos-tarjeta" role="group" aria-label={name}>
                  {(!only || several) && <p className="saldos-nombre"><Glifo emoji={row.emoji} antes />{name}</p>}
                  <SaldoFila id={`${formId}-${row.key}`} name="Deuda con cuotas" currency={row.currency} value={values[row.key] ?? ""} onChange={(value) => set(row.key, value)}
                    {...lectura(parsed(row.key, row.currency), row.appMinor, row.currency)} />
                  <SaldoFila id={`${formId}-${month}`} name="Pago de este mes" currency={row.currency} value={values[month] ?? ""} onChange={(value) => set(month, value)}
                    {...lectura(parsed(month, row.currency), row.appStatementMinor, row.currency)} />
                  {row.lateMinor > 0 && <DeudaVencida row={row} paid={latePaid[row.key] === true} change={cardChanges.find((one) => one.row.key === row.key)}
                    onChange={(paid) => { setLatePaid((prev) => ({ ...prev, [row.key]: paid })); setError(undefined); }} />}
                </div>
              );
            })}
          </fieldset>
        )}

        {missedCount > 0 && (
          <SwitchRow className="retake-check" checked={skipMissed} onChange={setSkipMissed}
            label={`Omitir ${missedCount === 1 ? "1 fijo" : `${missedCount} fijos`} sin confirmar`}
            detail={`${missed.slice(0, 3).map((due) => due.label).join(", ")}${missed.length > 3 ? ` y ${missed.length - 3} más` : ""}. No se registran como gasto.`} />
        )}

        <FieldError id={`${formId}-error`}>{error}</FieldError>
        <button type="submit" className="button-primary">{only ? "Guardar saldo" : "Guardar saldos"}</button>
        <p className="detail-note saldos-pie">La diferencia no se registra como gasto ni ingreso.</p>
      </form>
      {cardCheckpoints.length > 0 && (
        <section className="account-detail-activity" aria-label="Puntos de partida de esta tarjeta">
          <h3 className="task-block-label">Puntos de partida</h3>
          <ul className="task-row-list">
            {cardCheckpoints.map((cp) => (
              <li key={`${cp.id}:${cp.currency}`} className="task-row-item">
                <div className="task-row checkpoint-row">
                  <span className="task-row-name">Deuda desde el {dateLong(cp.date)}<small>{cp.gapMinor === 0 ? "Sin diferencia con lo registrado" : `Sin registrar antes: ${signed(cp.gapMinor, cp.currency)}. Sin efecto en los gastos`}</small></span>
                  <strong className="task-row-amount">{formatMoney(cp.debtMinor, cp.currency)}</strong>
                  <button type="button" className="button-secondary" onClick={() => store.removeCheckpoint(cp.id)} aria-label={`Quitar el punto de partida del ${dateLong(cp.date)}`}>Quitar</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </DetailSheet>
  );
}
