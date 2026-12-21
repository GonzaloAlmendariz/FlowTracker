/* Dos cosas que pasan DESPUÉS de comprar con tarjeta (dic. 2026): la tienda
 * devuelve plata a la tarjeta, o la compra se paga en cuotas con el monto que
 * dice el banco. El formulario de gastos no tenía dónde decir ninguna de las dos. */
import { useId, useMemo, useState } from "react";
import type { CreditCard, ExpenseMovement, ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { addDays, addMonths, compareISO, dayInMonthOf, monthKeyOf, todayISO } from "../data/dates";
import { dayMonthMaybeYear } from "../data/format";
import { cardCloseOf, cardDaysIn, cardDueForClose, isLive } from "../data/selectors";
import { store } from "../state/useStore";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";

const currencyOf = (m: ExpenseMovement, card: CreditCard) => m.cardCurrency ?? card.currency;
const labelOf = (doc: ProfileDocument, m: ExpenseMovement) => m.note?.trim() || doc.categories.find((category) => category.id === m.categoryId)?.name || "Compra";

/** Las compras propias de una tarjeta en el último año, de la más nueva a la más
 *  vieja. Lo de la casa se queda fuera: vive en dos libros y se corrige allá. */
export const cardPurchases = (doc: ProfileDocument, cardId: string, today = todayISO()): ExpenseMovement[] => {
  const from = addDays(today, -365);
  return doc.movements
    .filter((m): m is ExpenseMovement => isLive(m) && m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId && !m.refundOf && !m.linkId && !m.advanceFor && compareISO(m.date, from) >= 0 && compareISO(m.date, today) <= 0)
    .sort((a, b) => compareISO(b.date, a.date) || b.createdAt - a.createdAt);
};
/** Lo que todavía se puede devolver de una compra. */
export const refundableMinor = (doc: ProfileDocument, purchase: ExpenseMovement): number =>
  purchase.amountMinor - doc.movements.reduce((sum, m) => isLive(m) && m.kind === "expense" && m.refundOf === purchase.id ? sum + m.amountMinor : sum, 0);

function PurchaseSelect({ doc, card, purchases, value, onChange }: { doc: ProfileDocument; card: CreditCard; purchases: ExpenseMovement[]; value: string; onChange: (id: string) => void }) {
  const today = todayISO();
  return (
    <label className="field field-wide"><span>Qué compra</span>
      <Select value={value} onChange={onChange} ariaLabel="Qué compra" options={purchases.map((m) => ({ value: m.id, label: `${labelOf(doc, m)} · ${formatMoney(m.amountMinor, currencyOf(m, card))} · ${dayMonthMaybeYear(m.date, today)}` }))} />
    </label>
  );
}

export function CardRefundForm({ doc, cardId, onDone }: { doc: ProfileDocument; cardId: string; onDone: (message: string) => void }) {
  const formId = useId();
  const card = doc.creditCards.find((candidate) => candidate.id === cardId)!;
  const purchases = useMemo(() => cardPurchases(doc, cardId).filter((m) => refundableMinor(doc, m) > 0), [doc, cardId]);
  const [purchaseId, setPurchaseId] = useState(purchases[0]?.id ?? "");
  const purchase = purchases.find((m) => m.id === purchaseId);
  const [amount, setAmount] = useState(() => purchase ? (refundableMinor(doc, purchase) / 100).toFixed(2) : "");
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string>();
  if (!purchase) return <p className="card-ledger-empty">No hay compras tuyas con esta tarjeta en el último año. Las de la casa se corrigen desde la casa.</p>;
  const currency = currencyOf(purchase, card);
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fail = (message: string) => { setError(message); focusFirstInvalid(event.currentTarget); };
    const minor = parseMoneyToMinor(amount, currency);
    const left = refundableMinor(doc, purchase);
    if (!minor || minor <= 0) return fail("Escribe cuánto te devolvieron.");
    if (minor > left) return fail(`De esa compra se pueden devolver hasta ${formatMoney(left, currency)}.`);
    if (!date || compareISO(date, purchase.date) < 0) return fail("La devolución no puede ser anterior a la compra.");
    const ok = store.addMovement({ kind: "expense", amountMinor: minor, date, paymentMethod: "credit", cardId, cardCurrency: currency, categoryId: purchase.categoryId, behavior: purchase.behavior, refundOf: purchase.id, note: `Devolución de ${labelOf(doc, purchase)}` });
    if (!ok) return fail(store.getSnapshot().notice?.message ?? "No se pudo registrar la devolución.");
    onDone(`Listo: ${formatMoney(minor, currency)} devueltos a ${card.name}.`);
  };
  return (
    <form className="inline-category-form" onSubmit={submit} noValidate>
      <PurchaseSelect doc={doc} card={card} purchases={purchases} value={purchaseId} onChange={(id) => { setPurchaseId(id); setAmount((refundableMinor(doc, purchases.find((m) => m.id === id)!) / 100).toFixed(2)); setError(undefined); }} />
      <label className={`field ${error ? "is-error" : ""}`}><span>Cuánto te devolvieron · {currency}</span><span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" autoComplete="off" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} placeholder="0.00" aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span></label>
      <div className="field"><span>Cuándo</span><DateField value={date} onChange={(value) => { setDate(value); setError(undefined); }} ariaLabel="Fecha de la devolución" /></div>
      {(purchase.installments?.count ?? 1) > 1 && <p className="card-ledger-hint field-wide">Es una compra en cuotas: la app quita primero las últimas. Tu banco puede repartirlo de otra forma, así que compáralo con tu próximo estado de cuenta.</p>}
      <div className="field field-wide"><FieldError id={`${formId}-error`}>{error}</FieldError></div>
      <button className="button-primary" type="submit">Registrar devolución</button>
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
  const [purchaseId, setPurchaseId] = useState(purchases[0]?.id ?? "");
  const purchase = purchases.find((m) => m.id === purchaseId);
  const [draft, setDraft] = useState(() => seed(purchase));
  const [error, setError] = useState<string>();
  if (!purchase) return <p className="card-ledger-empty">No hay compras tuyas de una sola cuota con esta tarjeta en el último año.</p>;

  const today = todayISO();
  const currency = currencyOf(purchase, card);
  const first = monthKeyOf(cardCloseOf(card, purchase.date));
  const months = [...new Set([...Array.from({ length: 6 }, (_, offset) => monthKeyOf(addMonths(`${first}-01`, offset))), draft.start])].sort();
  const dueOf = (month: string) => cardDueForClose(card, dayInMonthOf(`${month}-01`, cardDaysIn(card, month).closingDay));
  const count = /^\d+$/.test(draft.count.trim()) ? Number(draft.count) : 0;
  const quotaMinor = parseMoneyToMinor(draft.quota, currency) ?? 0;
  const result = count > 1 && quotaMinor > 0 ? quotaInterest(purchase.amountMinor, count, quotaMinor) : undefined;
  const change = (over: Partial<typeof draft>) => { setDraft((current) => ({ ...current, ...over })); setError(undefined); };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fail = (message: string) => { setError(message); focusFirstInvalid(event.currentTarget); };
    if (count < 1 || count > 120) return fail("Escribe un número de cuotas del 1 al 120.");
    if (count > 1 && !(quotaMinor > 0)) return fail("Escribe cuánto es cada cuota.");
    if (result && "shortMinor" in result) return fail(`Las cuotas suman ${formatMoney(result.shortMinor, currency)} menos que la compra. Revisa el monto o el número de cuotas.`);
    const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = purchase;
    const installments = count === 1 ? undefined : { count, startMonth: draft.start, interestMinor: result && "interestMinor" in result && result.interestMinor > 0 ? result.interestMinor : undefined };
    if (!store.editMovement(purchase.id, { ...rest, installments }, { eligioMesDeCuotas: true })) return fail(store.getSnapshot().notice?.message ?? "No se pudo guardar.");
    onDone(count === 1 ? `Listo: ${labelOf(doc, purchase)} se paga de una sola vez.` : `Listo: ${labelOf(doc, purchase)} va en ${count} cuotas.`);
  };
  return (
    <form className="inline-category-form" onSubmit={submit} noValidate>
      {movementId
        ? <div className="field field-wide"><span>Compra</span><p className="card-ledger-hint">{labelOf(doc, purchase)}, {formatMoney(purchase.amountMinor, currency)} el {dayMonthMaybeYear(purchase.date, today)}</p></div>
        : <PurchaseSelect doc={doc} card={card} purchases={purchases} value={purchaseId} onChange={(id) => { setPurchaseId(id); setDraft(seed(purchases.find((m) => m.id === id))); setError(undefined); }} />}
      <label className="field"><span>Cuántas cuotas</span><input inputMode="numeric" value={draft.count} onChange={(event) => {
        const next = event.target.value;
        // Mientras no se haya escrito otra cosa, la cuota acompaña al número.
        const auto = count > 0 && draft.quota === (Math.round(purchase.amountMinor / count) / 100).toFixed(2);
        const n = /^\d+$/.test(next.trim()) ? Number(next) : 0;
        change({ count: next, ...(auto && n > 0 ? { quota: (Math.round(purchase.amountMinor / n) / 100).toFixed(2) } : {}) });
      }} aria-invalid={Boolean(error) && count < 1} /></label>
      <label className={`field ${error ? "is-error" : ""}`}><span>Cada cuota · {currency}</span><span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" autoComplete="off" value={draft.quota} onChange={(event) => change({ quota: event.target.value })} placeholder="0.00" disabled={count === 1} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span></label>
      <label className="field field-wide"><span>La primera se paga</span><Select value={draft.start} onChange={(start) => change({ start })} ariaLabel="Cuándo se paga la primera cuota" options={months.map((month) => ({ value: month, label: `El ${dayMonthMaybeYear(dueOf(month), today)}` }))} /></label>
      {result && <p className="card-ledger-hint field-wide" role="status">{"shortMinor" in result
        ? `Así pagarías ${formatMoney(quotaMinor * count, currency)}, menos que la compra.`
        : result.interestMinor > 0
          ? `En total pagas ${formatMoney(purchase.amountMinor + result.interestMinor, currency)}: ${formatMoney(result.interestMinor, currency)} son intereses.`
          : "Sin intereses: pagas lo mismo, repartido."}</p>}
      <div className="field field-wide"><FieldError id={`${formId}-error`}>{error}</FieldError></div>
      <button className="button-primary" type="submit">Guardar cuotas</button>
    </form>
  );
}
