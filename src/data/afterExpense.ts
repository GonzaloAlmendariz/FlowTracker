/* «Después de este gasto» (Gonzalo, 2026-12-22): antes de guardar una compra,
 * cuánto queda del límite de su categoría y cuánto de lo disponible.
 *
 * Con tarjeta se descuenta el mismo día, igual que en Inicio, y se dice cuándo
 * se paga: el plazo no cambia de cuánto se dispone. De una compra en cuotas,
 * de lo disponible sale la primera; del límite, la compra entera, porque el
 * límite cuenta por la fecha de la compra. */
import type { Minor } from "./money";
import { splitMinor } from "./money";
import type { ExpenseBehavior, ExpenseMovement, ProfileDocument } from "./model";
import type { PersonalCycleView } from "./personalCycle";
import { compareISO } from "./dates";
import { inCurrentCycle, type LimitUse } from "./limits";
import { cardCloseOf, cardDueForClose, isLive } from "./selectors";

export interface PlannedExpense {
  amountMinor: Minor;
  currency: string;
  date: string;
  categoryId?: string;
  groupId?: string;
  /** Un gasto de la casa no cuenta contra tus límites, pero sale de tu dinero. */
  forHousehold?: boolean;
  /** Con qué se reconoce un gasto fijo que esperaba su fecha. */
  behavior?: ExpenseBehavior;
  note?: string;
  /** Sin medio elegido no se sabe de dónde sale: sólo se lee el límite. */
  source?: { kind: "account"; id: string } | { kind: "card"; id: string };
  installments?: number;
  interestMinor?: Minor;
}

export interface AfterExpenseContext {
  doc: ProfileDocument;
  view: PersonalCycleView | null;
  limits: readonly LimitUse[];
  /** Los grupos con monto en el plan: valen si la categoría no tiene límite propio. */
  groups?: ReadonlyMap<string, { amountMinor: Minor; spentMinor: Minor; name: string; colorRole?: string }>;
  today: string;
  /** El ciclo leído sobre otro libro: lo disponible se compara con el libro como
   *  quedaría, porque un gasto fijo que esperaba su fecha ya estaba descontado. */
  cycleOf: (doc: ProfileDocument) => PersonalCycleView | null;
}

export interface AfterLimit { name: string; colorRole?: string; limitMinor: Minor; usedMinor: Minor; addMinor: Minor; leftMinor: Minor }
export interface AfterAvailable {
  untilDate: string;
  availableMinor: Minor;
  /** Lo que sale de lo disponible. */
  addMinor: Minor;
  /** La compra, o su primera cuota. */
  chargeMinor: Minor;
  leftMinor: Minor;
  perDayMinor: Minor;
  /** Con tarjeta, cuándo se paga. */
  dueOn?: string;
  installments: number;
}

const draftOf = (doc: ProfileDocument, expense: PlannedExpense, count: number): ExpenseMovement => {
  // El plan de cuotas empieza en el estado que cobra la compra (`installmentPlanOf`).
  const card = expense.source?.kind === "card" ? doc.creditCards.find((candidate) => candidate.id === expense.source?.id) : undefined;
  return {
    kind: "expense", id: "gasto-en-curso", amountMinor: expense.amountMinor, date: expense.date,
    categoryId: expense.categoryId ?? "", behavior: expense.behavior ?? "flexible", ...(expense.note ? { note: expense.note } : {}),
    ...(expense.source?.kind === "card"
      ? { paymentMethod: "credit" as const, cardId: expense.source.id, cardCurrency: expense.currency }
      : { paymentMethod: "debit" as const, accountId: expense.source?.id }),
    ...(count > 1 ? { installments: { count, startMonth: (card ? cardCloseOf(card, expense.date) : expense.date).slice(0, 7), ...(expense.interestMinor ? { interestMinor: expense.interestMinor } : {}) } } : {}),
    createdAt: Date.now(), updatedAt: Date.now()
  };
};

export const afterExpense = (context: AfterExpenseContext, expense: PlannedExpense): { limit?: AfterLimit; available?: AfterAvailable } => {
  const { doc, view, today } = context;
  const base = view?.currency ?? "PEN";
  const rate = expense.currency === base ? 1 : expense.currency === "USD" && base === "PEN" ? doc.preferences.manualFxRate?.rates.USD : undefined;
  if (!rate || expense.amountMinor <= 0) return {};
  const amount = Math.round(expense.amountMinor * rate);
  const out: { limit?: AfterLimit; available?: AfterAvailable } = {};

  if (!expense.forHousehold && inCurrentCycle(doc, expense.date, today)) {
    const own = context.limits.find((use) => use.id === expense.categoryId);
    const group = expense.categoryId && expense.groupId ? context.groups?.get(expense.groupId) : undefined;
    const use = own ?? (group && group.amountMinor > 0
      ? { name: group.name, colorRole: group.colorRole, limitMinor: group.amountMinor, usedMinor: Math.max(0, group.spentMinor) } : undefined);
    if (use) out.limit = { name: use.name, colorRole: use.colorRole, limitMinor: use.limitMinor, usedMinor: use.usedMinor, addMinor: amount, leftMinor: use.limitMinor - use.usedMinor - amount };
  }

  if (!view || !expense.source) return out;
  const { source } = expense;
  const count = source.kind === "card" ? Math.max(1, Math.trunc(expense.installments ?? 1)) : 1;
  let dueOn: string | undefined;
  let chargeMinor = amount;
  if (source.kind === "card") {
    const card = doc.creditCards.find((candidate) => candidate.id === source.id && isLive(candidate));
    if (!card) return out;
    dueOn = cardDueForClose(card, cardCloseOf(card, expense.date));
    chargeMinor = Math.round(splitMinor(expense.amountMinor + (count > 1 ? expense.interestMinor ?? 0 : 0), count)[0] * rate);
  } else {
    const account = doc.accounts.find((candidate) => candidate.id === source.id && isLive(candidate));
    // Lo disponible se cuenta en una moneda y sin CTS ni detracciones: de ahí no baja.
    if (!account || account.currency !== base || account.liquidity === "cts" || account.liquidity === "detracciones") return out;
  }
  /* La casa escribe en dos libros y lo que lleva fecha futura todavía no está en
     el saldo: ahí se resta la compra. Lo demás se lee del libro ya guardado. */
  const saved = expense.forHousehold || compareISO(expense.date, today) > 0
    ? null : context.cycleOf({ ...doc, movements: [draftOf(doc, expense, count), ...doc.movements] });
  const leftMinor = saved?.marginMinor ?? view.marginMinor - chargeMinor;
  const addMinor = Math.max(0, view.marginMinor - leftMinor);
  out.available = {
    untilDate: view.untilDate, availableMinor: view.availableMinor, addMinor, chargeMinor, leftMinor,
    perDayMinor: Math.floor(Math.max(0, leftMinor) / Math.max(1, view.daysLeft)), installments: count, ...(dueOn ? { dueOn } : {})
  };
  return out;
};
