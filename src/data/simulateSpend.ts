/* «Simular un gasto», mes a mes (PLA-04, 2026-12-24).
 *
 * Un gasto que todavía no existe, puesto en los mismos ciclos de Próximos: el
 * saldo previsto de cada uno con y sin él. Las cuotas caen en el estado y en el
 * mes que diría la app si la compra se registrara, porque se calculan con la
 * misma cuenta (`cardCharges`). No escribe nada. */
import type { ExpenseMovement, ProfileDocument } from "./model";
import { splitMinor, type Minor } from "./money";
import { addDays, compareISO, daysBetween, financialMonthKeyOf, financialMonthRange } from "./dates";
import { cardCharges, cardPaymentsAhead, cardCloseOf, cardDueForClose, householdAgreementsOf, householdShares } from "./selectors";
import { committedOfRow, incomeOfRow, type UpcomingCycleRow } from "./upcomingCycles";

export interface SimulatedPayment { dueOn: string; amountMinor: Minor }

/** Un ciclo con el gasto simulado dentro. */
export interface SimulatedCycle {
  cycle: string;
  /** El saldo previsto sin el gasto: ingresos menos lo que ya tiene destino. */
  beforeMinor: Minor;
  /** Lo que se paga del gasto en ese ciclo. */
  chargeMinor: Minor;
  afterMinor: Minor;
}

const SIMULATED = "simulado";

/** Los pagos de una compra con tarjeta, del primero al último. */
export const cardPaymentsOf = (doc: ProfileDocument, cardId: string, purchase: { amountMinor: Minor; interestMinor?: Minor; count: number; date: string; currency: string }): SimulatedPayment[] => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId);
  if (!card || purchase.amountMinor <= 0) return [];
  const movement: ExpenseMovement = {
    id: SIMULATED, kind: "expense", date: purchase.date, amountMinor: purchase.amountMinor, categoryId: "", behavior: "flexible",
    paymentMethod: "credit", cardId, cardCurrency: purchase.currency, createdAt: 0, updatedAt: 0,
    ...(purchase.count > 1 ? { installments: { count: purchase.count, startMonth: cardCloseOf(card, purchase.date).slice(0, 7), interestMinor: purchase.interestMinor ?? 0 } } : {})
  };
  return cardCharges({ ...doc, movements: [movement] }, cardId, purchase.currency)
    .filter((charge) => charge.movementId === SIMULATED)
    .map((charge) => ({ dueOn: cardDueForClose(card, charge.billedOn), amountMinor: charge.amountMinor }))
    .sort((a, b) => compareISO(a.dueOn, b.dueOn));
};

/** De quién es el gasto simulado. */
export type SimulatedScope = "personal" | "casa" | "medias";

/** La casa de quien simula: su libro, sus personas y quién paga. */
export interface SimulatedHouse { doc: ProfileDocument; members: string[]; me: string }

export interface SharedPayment extends SimulatedPayment {
  /** La tarjeta cobra el pago entero; de tu sueldo sale solo tu parte. */
  mineMinor: Minor;
  otherMinor: Minor;
}

/** Tu parte de cada pago. En la casa, con el acuerdo guardado del ciclo en que
 *  se paga (porcentajes y topes); a medias, con la mitad que registra el formulario. */
export const sharedPayments = (payments: readonly SimulatedPayment[], scope: SimulatedScope, house?: SimulatedHouse): SharedPayment[] => {
  const halves = scope === "medias" && payments.length > 0
    ? splitMinor(Math.floor(payments.reduce((sum, payment) => sum + payment.amountMinor, 0) / 2), payments.length) : [];
  const startDay = house?.doc.preferences.startDayOfMonth ?? 1;
  return payments.map((payment, index) => {
    const mineMinor = scope === "medias" ? payment.amountMinor - halves[index]!
      : scope === "casa" && house
        ? householdShares(payment.amountMinor, house.members, householdAgreementsOf(house.doc, financialMonthKeyOf(payment.dueOn, startDay))).get(house.me) ?? payment.amountMinor
        : payment.amountMinor;
    return { ...payment, mineMinor, otherMinor: payment.amountMinor - mineMinor };
  });
};

/** El saldo a favor que cubriría una compra de hoy: lo que la app no pediría
 *  pagar si se registrara. Se mide con la misma cuenta de los pagos que vienen. */
export const cardCreditOf = (doc: ProfileDocument, cardId: string, currency: string, today: string): Minor => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId);
  if (!card) return 0;
  const probe = 1_000_000_000;
  const purchase: ExpenseMovement = {
    id: SIMULATED, kind: "expense", date: today, amountMinor: probe, categoryId: "", behavior: "flexible",
    paymentMethod: "credit", cardId, cardCurrency: currency, createdAt: Number.MAX_SAFE_INTEGER, updatedAt: 0
  };
  const owed = (book: ProfileDocument) => cardPaymentsAhead(book, card, today, currency).reduce((sum, payment) => sum + payment.amountMinor, 0);
  return Math.max(0, probe - (owed({ ...doc, movements: [purchase, ...doc.movements] }) - owed(doc)));
};

/** El saldo a favor cubre primero los pagos más próximos, como en la tarjeta. */
export const coveredByCredit = (payments: readonly SharedPayment[], creditMinor: Minor): SharedPayment[] => {
  let left = creditMinor;
  return payments.map((payment) => {
    const used = Math.min(left, payment.amountMinor);
    left -= used;
    return { ...payment, amountMinor: payment.amountMinor - used, mineMinor: Math.max(0, payment.mineMinor - used) };
  });
};

export interface CardRouteDates { purchaseOn: string; closeOn: string; dueOn: string }

/** Las tres fechas de una compra: el día, el cierre que la cobra y su pago. */
export const cardRouteOf = (doc: ProfileDocument, cardId: string, purchaseOn: string): CardRouteDates | undefined => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId);
  if (!card) return undefined;
  const closeOn = cardCloseOf(card, purchaseOn);
  return { purchaseOn, closeOn, dueOn: cardDueForClose(card, closeOn) };
};

/** Cuántos días se puede correr la compra, y cuántos muestra la línea para que
 *  el pago más lejano siempre se vea. */
export const routeSpan = (doc: ProfileDocument, cardId: string, today: string, purchaseOn: string): { reachDays: number; axisDays: number } => {
  const reachDays = Math.max(35, daysBetween(today, purchaseOn));
  const last = Array.from({ length: reachDays + 1 }, (_, day) => cardRouteOf(doc, cardId, addDays(today, day))?.dueOn ?? today)
    .reduce((far, due) => (compareISO(due, far) > 0 ? due : far), today);
  return { reachDays, axisDays: daysBetween(today, last) + 2 };
};

/** El saldo previsto de cada ciclo con esos pagos descontados. */
export const cyclesWithPayments = (rows: readonly UpcomingCycleRow[], payments: readonly SimulatedPayment[], startDay: number): SimulatedCycle[] => {
  const charged = new Map<string, Minor>();
  for (const { dueOn, amountMinor } of payments) {
    const cycle = financialMonthKeyOf(dueOn, startDay);
    charged.set(cycle, (charged.get(cycle) ?? 0) + amountMinor);
  }
  return rows.map((row) => simulated(row, charged.get(row.cycle) ?? 0));
};

/** Los ciclos leídos en dos libros: sin el gasto y con él ya guardado. */
export const cyclesBetween = (rows: readonly UpcomingCycleRow[], saved: readonly UpcomingCycleRow[]): SimulatedCycle[] => {
  const after = new Map(saved.map((row) => [row.cycle, simulated(row, 0).beforeMinor]));
  return rows.map((row) => {
    const { beforeMinor } = simulated(row, 0);
    return simulated(row, beforeMinor - (after.get(row.cycle) ?? beforeMinor));
  });
};

/** Lo mismo con un gasto que se repite en cada ciclo desde `from`. */
export const cyclesWithMonthly = (rows: readonly UpcomingCycleRow[], amountMinor: Minor, from: string): SimulatedCycle[] =>
  rows.map((row) => simulated(row, row.cycle >= from ? amountMinor : 0));

const simulated = (row: UpcomingCycleRow, chargeMinor: Minor): SimulatedCycle => {
  const beforeMinor = incomeOfRow(row) - committedOfRow(row);
  return { cycle: row.cycle, beforeMinor, chargeMinor, afterMinor: beforeMinor - chargeMinor };
};

/** El primer día de un gasto fijo que empieza en ese ciclo: hoy, si ya está en curso. */
export const firstDayIn = (cycle: string, startDay: number, today: string): string => {
  const { startDate } = financialMonthRange(cycle, startDay);
  return compareISO(startDate, today) >= 0 ? startDate : today;
};
