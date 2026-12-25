/* «Después de este gasto» (Gonzalo, 2026-12-22): antes de guardar una compra,
 * cuánto queda del límite de su grupo y cuánto de lo disponible.
 *
 * Con tarjeta se descuenta de la capacidad de pago del sueldo que la paga, y de
 * lo disponible sólo lo que ese sueldo no cubra. En cuotas, cada una sale del
 * suyo. El límite sí cuenta la compra entera, por la fecha de la compra. */
import type { Minor } from "./money";
import { splitMinor } from "./money";
import type { ExpenseBehavior, ExpenseMovement, Movement, ProfileDocument, Split } from "./model";
import type { HouseExpenseDraft } from "./houseCycle";
import type { PersonalCycleView } from "./personalCycle";
import { capacityStageAt } from "./paymentCapacity";
import { inCurrentCycle, type LimitUse } from "./limits";
import { cardCloseOf, cardDueForClose, isLive } from "./selectors";

export interface PlannedExpense {
  amountMinor: Minor;
  currency: string;
  date: string;
  categoryId?: string;
  groupId?: string;
  /** Un gasto repartido: cuánto va a cada categoría. Vacío, un reparto a medio llenar. */
  parts?: readonly { groupId?: string; amountMinor: Minor }[];
  /** Un gasto de la casa no cuenta contra tus límites, pero sale de tu dinero. */
  forHousehold?: boolean;
  /** Con qué se reconoce un gasto fijo que esperaba su fecha. */
  behavior?: ExpenseBehavior;
  note?: string;
  /** Sin medio elegido no se sabe de dónde sale: sólo se lee el límite. */
  source?: { kind: "account"; id: string } | { kind: "card"; id: string };
  /** El saldo guardado de esa cuenta ya lo incluye: no baja otra vez. */
  inBalance?: boolean;
  installments?: number;
  interestMinor?: Minor;
  /** El gasto fijo que paga: su fecha deja de esperar, y no se descuenta dos veces. */
  recurringRuleId?: string;
  /** Cómo se reparte entre las personas de la casa; sin él, como el ciclo. */
  split?: Split;
  /** La devolución que ya llegó, y a qué cuenta (A medias, o de la casa). */
  returned?: { accountId: string; amountMinor: Minor };
}

export interface AfterExpenseContext {
  doc: ProfileDocument;
  view: PersonalCycleView | null;
  limits: readonly LimitUse[];
  /** Los grupos con monto en el plan: valen si el límite no vino en `limits`. */
  groups?: ReadonlyMap<string, { amountMinor: Minor; spentMinor: Minor; name: string; emoji?: string; colorRole?: string }>;
  today: string;
  /** El ciclo leído sobre otro libro: lo disponible se compara con el libro como
   *  quedaría, porque un gasto fijo que esperaba su fecha ya estaba descontado. */
  cycleOf: (doc: ProfileDocument, /** Un gasto de la casa cambia también tu depósito. */ house?: HouseExpenseDraft) => PersonalCycleView | null;
}

export interface AfterLimit { name: string; emoji?: string; colorRole?: string; limitMinor: Minor; usedMinor: Minor; addMinor: Minor; leftMinor: Minor }
export interface AfterAvailable {
  untilDate: string;
  availableMinor: Minor;
  /** Lo que sale de lo disponible. */
  addMinor: Minor;
  /** La compra, o su primera cuota. */
  chargeMinor: Minor;
  leftMinor: Minor;
  /** Con tarjeta, cuándo se paga. */
  dueOn?: string;
  installments: number;
}

export interface AfterCapacity {
  monthKey: string;
  sharesMonth: boolean;
  startDate: string;
  capacityMinor: Minor;
  addMinor: Minor;
  /** Negativo es lo que la supera. */
  leftMinor: Minor;
  payOn: string;
}

export interface AfterExpenseResult {
  limit?: AfterLimit;
  /** Las otras categorías de un gasto repartido. */
  moreLimits?: AfterLimit[];
  capacity?: AfterCapacity;
  available?: AfterAvailable;
}

const draftOf = (doc: ProfileDocument, expense: PlannedExpense, count: number): ExpenseMovement => {
  // El plan de cuotas empieza en el estado que cobra la compra (`installmentPlanOf`).
  const card = expense.source?.kind === "card" ? doc.creditCards.find((candidate) => candidate.id === expense.source?.id) : undefined;
  return {
    kind: "expense", id: "gasto-en-curso", amountMinor: expense.amountMinor, date: expense.date,
    categoryId: expense.categoryId ?? "", behavior: expense.behavior ?? "flexible", ...(expense.note ? { note: expense.note } : {}), ...(expense.recurringRuleId ? { recurringRuleId: expense.recurringRuleId } : {}),
    ...(expense.source?.kind === "card"
      ? { paymentMethod: "credit" as const, cardId: expense.source.id, cardCurrency: expense.currency }
      : { paymentMethod: "debit" as const, accountId: expense.source?.id, ...(expense.inBalance ? { inBalance: true } : {}) }),
    ...(count > 1 ? { installments: { count, startMonth: (card ? cardCloseOf(card, expense.date) : expense.date).slice(0, 7), ...(expense.interestMinor ? { interestMinor: expense.interestMinor } : {}) } } : {}),
    createdAt: Date.now(), updatedAt: Date.now()
  };
};

/** La devolución que entra a tu cuenta con el mismo guardado. */
const returnOf = (expense: PlannedExpense): Movement[] => {
  if (!expense.returned) return [];
  const base = { id: "devolucion-en-curso", amountMinor: expense.returned.amountMinor, date: expense.date, createdAt: Date.now(), updatedAt: Date.now() };
  const to = { kind: "account" as const, id: expense.returned.accountId };
  return [expense.forHousehold
    ? { ...base, kind: "transfer", from: { kind: "account", id: "casa", profileId: "casa" }, to }
    : { ...base, kind: "expense", paymentMethod: "debit", accountId: to.id, categoryId: expense.categoryId ?? "", behavior: expense.behavior ?? "flexible", refundOf: "gasto-en-curso" }];
};

/** Con la devolución ya recibida, al límite solo le pesa tu parte. Repartido, se
 *  descuenta en proporción, como la guarda `refundSplits`. */
const netOfReturn = (parts: NonNullable<PlannedExpense["parts"]>, returnedMinor: Minor): NonNullable<PlannedExpense["parts"]> => {
  const total = parts.reduce((sum, part) => sum + part.amountMinor, 0);
  if (returnedMinor <= 0 || total <= 0) return parts;
  const cuts = parts.map((part) => Math.floor((returnedMinor * part.amountMinor) / total));
  let rest = returnedMinor - cuts.reduce((sum, cut) => sum + cut, 0);
  return parts.map((part, index) => {
    const more = Math.min(rest, part.amountMinor - cuts[index]!);
    rest -= more;
    return { ...part, amountMinor: part.amountMinor - cuts[index]! - more };
  });
};

/** El libro como quedaría al guardar el gasto, y lo que cambia en el de la casa.
 *  Un gasto de la casa con tarjeta deja en el tuyo ese mismo consumo, como
 *  adelanto; con cuenta, una transferencia a la casa. Y cambia tu depósito. */
export const bookWithExpense = (doc: ProfileDocument, expense: PlannedExpense): { book: ProfileDocument; house?: HouseExpenseDraft } => {
  const { source } = expense;
  const count = source?.kind === "card" ? Math.max(1, Math.trunc(expense.installments ?? 1)) : 1;
  const draft: Movement = expense.forHousehold && source?.kind === "account"
    ? { kind: "transfer", id: "gasto-en-curso", amountMinor: expense.amountMinor, date: expense.date, from: { kind: "account", id: source.id }, to: { kind: "account", id: "casa", profileId: "casa" }, ...(expense.inBalance ? { inBalance: true } : {}), createdAt: Date.now(), updatedAt: Date.now() }
    : { ...draftOf(doc, expense, count), ...(expense.forHousehold ? { advanceFor: "casa" } : {}) };
  return {
    book: { ...doc, movements: [...returnOf(expense), draft, ...doc.movements] },
    ...(expense.forHousehold ? { house: {
      amountMinor: expense.amountMinor, date: expense.date, categoryId: expense.categoryId, split: expense.split, installmentCount: count, returned: Boolean(expense.returned)
    } } : {})
  };
};

export const afterExpense = (context: AfterExpenseContext, expense: PlannedExpense): AfterExpenseResult => {
  const { doc, view, today } = context;
  const base = view?.currency ?? "PEN";
  const rate = expense.currency === base ? 1 : expense.currency === "USD" && base === "PEN" ? doc.preferences.manualFxRate?.rates.USD : undefined;
  if (!rate || expense.amountMinor <= 0) return {};
  const amount = Math.round(expense.amountMinor * rate);
  const out: AfterExpenseResult = {};

  if (!expense.forHousehold && inCurrentCycle(doc, expense.date, today)) {
    const byGroup = new Map<string | undefined, Minor>();
    const parts = expense.parts ?? (expense.categoryId ? [{ groupId: expense.groupId, amountMinor: expense.amountMinor }] : []);
    for (const part of netOfReturn(parts, expense.returned?.amountMinor ?? 0)) {
      byGroup.set(part.groupId, (byGroup.get(part.groupId) ?? 0) + part.amountMinor);
    }
    const touched = [...byGroup].flatMap(([groupId, partMinor]): AfterLimit[] => {
      const own = context.limits.find((use) => use.id === groupId);
      const group = groupId ? context.groups?.get(groupId) : undefined;
      const use = own ?? (group && group.amountMinor > 0
        ? { name: group.name, emoji: group.emoji, colorRole: group.colorRole, limitMinor: group.amountMinor, usedMinor: Math.max(0, group.spentMinor) } : undefined);
      const addMinor = Math.round(partMinor * rate);
      return use ? [{ name: use.name, emoji: use.emoji, colorRole: use.colorRole, limitMinor: use.limitMinor, usedMinor: use.usedMinor, addMinor, leftMinor: use.limitMinor - use.usedMinor - addMinor }] : [];
    });
    if (touched.length > 0) out.limit = touched[0];
    if (touched.length > 1) out.moreLimits = touched.slice(1);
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
  /* Se lee del libro como quedaría al guardarlo. */
  const payOn = dueOn ?? expense.date;
  const { book, house } = bookWithExpense(doc, expense);
  const saved = context.cycleOf(book, house);
  const leftMinor = saved?.marginMinor ?? view.marginMinor - chargeMinor;
  out.available = {
    untilDate: view.untilDate, availableMinor: view.availableMinor, addMinor: Math.max(0, view.marginMinor - leftMinor), chargeMinor, leftMinor,
    installments: count, ...(dueOn ? { dueOn } : {})
  };
  /* Lo que se paga con un sueldo posterior, contra lo que ese sueldo cubre. */
  const stage = capacityStageAt(view.capacity, payOn);
  const after = stage && saved?.capacity?.stages.find((candidate) => candidate.startDate === stage.startDate);
  if (stage && after && !stage.current) out.capacity = {
    monthKey: stage.monthKey, sharesMonth: stage.sharesMonth, startDate: stage.startDate,
    capacityMinor: stage.amountMinor, addMinor: Math.max(0, stage.marginMinor - after.marginMinor), leftMinor: after.marginMinor, payOn
  };
  return out;
};
