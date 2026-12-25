/* Dos cosas que pasan DESPUÉS de comprar con tarjeta (dic. 2026): la tienda
 * devuelve plata a la tarjeta, o la compra se paga en cuotas con el monto que
 * dice el banco. El formulario de gastos no tenía dónde decir ninguna de las dos. */
import { useId, useMemo, useState, type CSSProperties } from "react";
import type { CreditCard, ExpenseMovement, ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addDays, addMonths, compareISO, dayInMonthOf, monthKeyOf, todayISO } from "../data/dates";
import { dayMonthMaybeYear, sinPuntoFinal } from "../data/format";
import { cardCloseOf, cardDaysIn, cardDebt, cardDueForClose, installmentOutlook, isLive } from "../data/selectors";
import { Opcion } from "./HojaTarjeta";
import { store } from "../state/useStore";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";
import { labelOf, PurchasePicker, refundableMinor } from "./PurchasePicker";
import { HojaPie } from "./HojaPie";

const currencyOf = (m: ExpenseMovement, card: CreditCard) => m.cardCurrency ?? card.currency;

/** Las compras propias de una tarjeta en el último año, de la más nueva a la más
 *  vieja. Lo de la casa se queda fuera: vive en dos libros y se corrige allá. */
export const cardPurchases = (doc: ProfileDocument, cardId: string, today = todayISO()): ExpenseMovement[] => {
  const from = addDays(today, -365);
  return doc.movements
    .filter((m): m is ExpenseMovement => isLive(m) && m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId && !m.refundOf && !m.linkId && !m.advanceFor && compareISO(m.date, from) >= 0 && compareISO(m.date, today) <= 0)
    .sort((a, b) => compareISO(b.date, a.date) || b.createdAt - a.createdAt);
};

/** El monto que se copia del banco o de la tienda, como en «Pagar tarjeta». */
function BigAmount({ id, label, currency, value, onChange, error }: { id: string; label: string; currency: string; value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <div className={`hoja-monto ${error ? "is-error" : ""}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <span className="hoja-monto-cifra">
        <b aria-hidden="true">{simboloDeMoneda(currency)}</b>
        <input id={id} inputMode="decimal" autoComplete="off" value={value} style={{ "--largo": `${Math.max(4, value.length)}ch` } as CSSProperties} onChange={(event) => onChange(event.target.value)} placeholder="0.00" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
      </span>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
/** Qué cuotas quita la devolución: se pregunta a la misma cuenta que usa Deudas,
 *  con la devolución ya puesta, para que la hoja no prometa otra cosa. */
export const planAfterRefund = (doc: ProfileDocument, purchase: ExpenseMovement, amountMinor: number) => {
  const month = monthKeyOf(todayISO());
  const find = (source: ProfileDocument) => installmentOutlook(source, month).plans.find((plan) => plan.movementId === purchase.id);
  const now = find(doc);
  if (!now) return undefined;
  const refund: ExpenseMovement = { ...purchase, id: `${purchase.id}:devolucion`, amountMinor, date: todayISO(), installments: undefined, splits: undefined, refundOf: purchase.id };
  const then = amountMinor > 0 ? find({ ...doc, movements: [...doc.movements, refund] }) : now;
  return { live: now.count - now.refundedCount, paid: now.paidCount, removed: Math.max(0, (then?.refundedCount ?? now.count - now.paidCount) - now.refundedCount) };
};

export function CardRefundForm({ doc, cardId, onDone }: { doc: ProfileDocument; cardId: string; onDone: (message: string) => void }) {
  const formId = useId();
  const card = doc.creditCards.find((candidate) => candidate.id === cardId)!;
  const purchases = useMemo(() => cardPurchases(doc, cardId).filter((m) => refundableMinor(doc, m) > 0), [doc, cardId]);
  const [purchaseId, setPurchaseId] = useState(purchases.length === 1 ? purchases[0]!.id : "");
  const purchase = purchases.find((m) => m.id === purchaseId);
  const [partial, setPartial] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string>();
  if (!purchases.length) return <p className="compra-vacio">No hay compras con esta tarjeta en los últimos 12 meses. Las de la casa se devuelven desde Casa.</p>;
  const picker = <PurchasePicker doc={doc} purchases={purchases} value={purchaseId} onChange={(id) => { setPurchaseId(id); setPartial(false); setAmount(""); setError(undefined); }} />;
  if (!purchase) return picker;
  const currency = currencyOf(purchase, card);
  const left = refundableMinor(doc, purchase);
  const minor = partial ? parseMoneyToMinor(amount, currency) ?? 0 : left;
  const debtMinor = cardDebt(doc, cardId, undefined, currency);
  const refundMinor = Math.min(Math.max(minor, 0), left);
  const afterMinor = debtMinor - refundMinor;
  const plan = (purchase.installments?.count ?? 1) > 1 ? planAfterRefund(doc, purchase, refundMinor) : undefined;
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fail = (message: string) => { setError(message); focusFirstInvalid(event.currentTarget); };
    if (minor <= 0) return fail("Escribe el monto devuelto.");
    if (minor > left) return fail(`El máximo es ${formatMoney(left, currency)}.`);
    if (!date || compareISO(date, purchase.date) < 0) return fail("La devolución no puede ser anterior a la compra.");
    const ok = store.refundCardPurchase(purchase.id, { amountMinor: minor, date, note: `Devolución de ${labelOf(doc, purchase)}` });
    if (!ok) return fail(store.getSnapshot().notice?.message ?? "No se pudo registrar la devolución.");
    onDone(`Devolución de ${formatMoney(minor, currency)} en ${card.name}.`);
  };
  return (
    <form className="hoja-tarjeta" onSubmit={submit} noValidate>
      {picker}
      <BigAmount id={`${formId}-amount`} label="Monto devuelto" currency={currency} value={partial ? amount : (left / 100).toFixed(2)} error={error} onChange={(value) => { setPartial(true); setAmount(value); setError(undefined); }} />
      <div className="hoja-opciones" role="radiogroup" aria-label="Monto devuelto">
        <Opcion on={!partial} onPick={() => { setPartial(false); setError(undefined); }} title={left < purchase.amountMinor ? "Saldo de la compra" : "Toda la compra"} figure={formatMoney(left, currency)} />
        <Opcion on={partial} onPick={() => { setPartial(true); setAmount(""); setError(undefined); window.requestAnimationFrame(() => document.getElementById(`${formId}-amount`)?.focus()); }} title="Una parte" />
      </div>
      <div className="field"><span>Fecha de la devolución</span><DateField value={date} onChange={(value) => { setDate(value); setError(undefined); }} ariaLabel="Fecha de la devolución" /></div>
      <section className="hoja-efecto" aria-label="Deuda con la devolución" aria-live="polite">
        <div className="hoja-efecto-fila"><span>Deuda actual</span><span>{formatMoney(Math.max(0, debtMinor), currency)}</span></div>
        {debtMinor > 0 && <div className="hoja-barra" aria-hidden="true"><i style={{ inlineSize: `${Math.min(100, ((debtMinor - afterMinor) / debtMinor) * 100)}%` }} /></div>}
        <div className="hoja-efecto-fila"><span>{afterMinor < 0 ? "Saldo a favor" : "Deuda después"}</span><strong>{formatMoney(Math.abs(afterMinor), currency)}</strong></div>
      </section>
      {plan && (
        <div className="hoja-bloque">
          <ul className="hoja-cuotas"><li>
            <div><strong>Cuotas</strong><span>{plan.removed === 0 ? "Última cuota menor" : plan.live - plan.removed <= plan.paid ? "Ninguna pendiente" : `${plan.removed} ${plan.removed === 1 ? "cuota" : "cuotas"} menos`}</span></div>
            <div className="hoja-cuotas-tira" aria-hidden="true">{Array.from({ length: plan.live }, (_, i) => <i key={i} className={i < plan.paid ? "is-facturada" : i >= plan.live - plan.removed ? "is-quitada" : undefined} />)}</div>
          </li></ul>
          <p className="compra-nota">Se descuentan las últimas cuotas. El banco puede aplicarlo de otra forma. Revisa tu próximo estado de cuenta.</p>
        </div>
      )}
      <HojaPie><button className="button-primary" type="submit">Registrar devolución</button></HojaPie>
    </form>
  );
}

/** Qué sale de N cuotas de un monto: el interés es lo que pasa de la compra. Un
 *  desvío de menos de un céntimo por cuota es redondeo del banco. */
export const quotaInterest = (amountMinor: number, count: number, quotaMinor: number): { interestMinor: number } | { shortMinor: number } => {
  const extra = quotaMinor * count - amountMinor;
  if (Math.abs(extra) < count) return { interestMinor: 0 };
  return extra > 0 ? { interestMinor: extra } : { shortMinor: -extra };
};

/* Los plazos que más ofrecen los bancos; el resto, en «Otro». Al corregir, el
 * 1 deshace las cuotas. */
const PRESETS_NUEVA = [3, 6, 12, 18, 24];
const PRESETS_CORREGIR = [1, 3, 6, 12, 24];

export function CardInstallmentsForm({ doc, cardId, movementId, onDone }: {
  doc: ProfileDocument; cardId: string;
  /** Con ella se corrige esa compra; sin ella se elige una que se pagaba entera. */
  movementId?: string;
  onDone: (message: string) => void;
}) {
  const formId = useId();
  const card = doc.creditCards.find((candidate) => candidate.id === cardId)!;
  const purchases = useMemo(() => movementId
    ? doc.movements.filter((m): m is ExpenseMovement => m.id === movementId && m.kind === "expense")
    : cardPurchases(doc, cardId).filter((m) => (m.installments?.count ?? 1) < 2 && !m.recurringRuleId), [doc, cardId, movementId]);
  const seed = (m?: ExpenseMovement) => {
    if (!m) return { count: "", quota: "", start: "" };
    const plan = m.installments && m.installments.count > 1 ? m.installments : undefined;
    return {
      count: String(plan?.count ?? 3),
      quota: (Math.round((m.amountMinor + (plan?.interestMinor ?? 0)) / (plan?.count ?? 3)) / 100).toFixed(2),
      start: plan?.startMonth ?? monthKeyOf(cardCloseOf(card, m.date))
    };
  };
  const [purchaseId, setPurchaseId] = useState(purchases.length === 1 ? purchases[0]!.id : "");
  const purchase = purchases.find((m) => m.id === purchaseId);
  const [draft, setDraft] = useState(() => seed(purchase));
  const presets = movementId ? PRESETS_CORREGIR : PRESETS_NUEVA;
  const [other, setOther] = useState(() => draft.count !== "" && !presets.includes(Number(draft.count)));
  const [error, setError] = useState<string>();
  if (!purchases.length) return <p className="compra-vacio">No hay compras para pasar a cuotas en los últimos 12 meses. Los gastos fijos no se incluyen.</p>;
  const picker = <PurchasePicker doc={doc} purchases={purchases} value={purchaseId} onChange={(id) => { setPurchaseId(id); setDraft(seed(purchases.find((m) => m.id === id))); setOther(false); setError(undefined); }} />;
  if (!purchase) return picker;

  const today = todayISO();
  const currency = currencyOf(purchase, card);
  const first = monthKeyOf(cardCloseOf(card, purchase.date));
  const months = [...new Set([...Array.from({ length: 6 }, (_, offset) => monthKeyOf(addMonths(`${first}-01`, offset))), draft.start])].sort();
  const dueOf = (month: string) => cardDueForClose(card, dayInMonthOf(`${month}-01`, cardDaysIn(card, month).closingDay));
  const count = /^\d+$/.test(draft.count.trim()) ? Number(draft.count) : 0;
  const quotaMinor = parseMoneyToMinor(draft.quota, currency) ?? 0;
  const result = count > 1 && quotaMinor > 0 ? quotaInterest(purchase.amountMinor, count, quotaMinor) : undefined;
  const change = (over: Partial<typeof draft>) => { setDraft((current) => ({ ...current, ...over })); setError(undefined); };

  const exact = (n: number) => (Math.round(purchase.amountMinor / n) / 100).toFixed(2);
  const changeCount = (next: string) => {
    const n = /^\d+$/.test(next.trim()) ? Number(next) : 0;
    // La cuota acompaña al número mientras nadie la haya escrito, y también si
    // la escrita ya no alcanza a cubrir la compra con ese número de cuotas.
    const auto = draft.quota === "" || (count > 0 && draft.quota === exact(count)) || (n > 1 && "shortMinor" in quotaInterest(purchase.amountMinor, n, quotaMinor));
    change({ count: next, ...(auto && n > 0 ? { quota: exact(n) } : {}) });
  };
  const interestMinor = result && "interestMinor" in result ? result.interestMinor : 0;
  const shortMinor = result && "shortMinor" in result ? result.shortMinor : 0;
  const lastMonth = monthKeyOf(addMonths(`${draft.start}-01`, Math.min(120, Math.max(1, count)) - 1));

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fail = (message: string) => { setError(message); focusFirstInvalid(event.currentTarget); };
    if (count < 1 || count > 120) return fail("Escribe un número de cuotas del 1 al 120.");
    if (count > 1 && !(quotaMinor > 0)) return fail("Escribe el monto de cada cuota.");
    if (result && "shortMinor" in result) return fail(`Las cuotas suman ${formatMoney(result.shortMinor, currency)} menos que la compra.`);
    const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = purchase;
    const installments = count === 1 ? undefined : { count, startMonth: draft.start, interestMinor: result && "interestMinor" in result && result.interestMinor > 0 ? result.interestMinor : undefined };
    if (!store.editMovement(purchase.id, { ...rest, installments })) return fail(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.");
    onDone(count === 1 ? `${labelOf(doc, purchase)}: un solo pago.` : `${labelOf(doc, purchase)}: ${count} cuotas.`);
  };
  return (
    <form className="hoja-tarjeta" onSubmit={submit} noValidate>
      {picker}
      <div className="field"><span id={`${formId}-count`}>Número de cuotas</span>
        <div className="compra-cuotas" role="group" aria-labelledby={`${formId}-count`}>
          {presets.map((n) => <button key={n} type="button" aria-pressed={!other && count === n} aria-label={n === 1 ? "Un solo pago" : `${n} cuotas`} onClick={() => { setOther(false); changeCount(String(n)); }}>{n}</button>)}
          <button type="button" aria-pressed={other} onClick={() => { setOther(true); window.requestAnimationFrame(() => (document.getElementById(`${formId}-other`) as HTMLInputElement | null)?.select()); }}>Otro</button>
        </div>
        {other && <input id={`${formId}-other`} inputMode="numeric" autoComplete="off" value={draft.count} onChange={(event) => changeCount(event.target.value)} aria-label="Otro número de cuotas" placeholder="Del 1 al 120" aria-invalid={Boolean(error) && (count < 1 || count > 120)} />}
      </div>
      {count !== 1 && <BigAmount id={`${formId}-quota`} label="Monto de cada cuota" currency={currency} value={draft.quota} error={count >= 1 && count <= 120 ? error : undefined} onChange={(quota) => change({ quota })} />}
      {count !== 1 && <label className="field"><span>Primera cuota</span><Select value={draft.start} onChange={(start) => change({ start })} ariaLabel="Primera cuota" options={months.map((month) => ({ value: month, label: dayMonthMaybeYear(dueOf(month), today) }))} /></label>}
      {result && count <= 120 && (
        <section className="hoja-efecto" aria-label="Resumen de las cuotas" aria-live="polite">
          <div className={`compra-meses${count > 36 ? " is-denso" : ""}`} aria-hidden="true" style={{ "--n": count, "--tope": Math.max(interestMinor, shortMinor) / (purchase.amountMinor + interestMinor) } as CSSProperties} data-tope={shortMinor > 0 ? "falta" : interestMinor > 0 ? "interes" : undefined}>
            {Array.from({ length: count }, (_, index) => <i key={index} />)}
          </div>
          <p className="compra-fechas"><span>{dayMonthMaybeYear(dueOf(draft.start), today)}</span><span>{dayMonthMaybeYear(dueOf(lastMonth), today)}</span></p>
          <dl className="compra-suma">
            <div><dt>Compra</dt><dd>{formatMoney(purchase.amountMinor, currency)}</dd></div>
            {shortMinor > 0
              ? <div data-tono="falta"><dt>Pendiente</dt><dd>{formatMoney(shortMinor, currency)}</dd></div>
              : <div data-tono={interestMinor > 0 ? "interes" : undefined}><dt>Intereses</dt><dd>{interestMinor > 0 ? formatMoney(interestMinor, currency) : "Sin intereses"}</dd></div>}
          </dl>
          <div className="hoja-efecto-fila"><span>{shortMinor > 0 ? "Suma de las cuotas" : "Total"}</span><strong>{formatMoney(shortMinor > 0 ? purchase.amountMinor - shortMinor : purchase.amountMinor + interestMinor, currency)}</strong></div>
        </section>
      )}
      {count === 1 && <p className="compra-nota">Un solo pago de {formatMoney(purchase.amountMinor, currency)}, el {sinPuntoFinal(dayMonthMaybeYear(dueOf(first), today))}.</p>}
      {(count === 1 || count < 1 || count > 120) && <FieldError id={`${formId}-error`}>{error}</FieldError>}
      <HojaPie><button className="button-primary" type="submit">Guardar cuotas</button></HojaPie>
    </form>
  );
}
