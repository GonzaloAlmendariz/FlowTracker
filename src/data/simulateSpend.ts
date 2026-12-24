/* «Simular un gasto», mes a mes (PLA-04, 2026-12-24).
 *
 * Un gasto que todavía no existe, puesto en los mismos ciclos de Próximos: el
 * saldo previsto de cada uno con y sin él. Las cuotas caen en el estado y en el
 * mes que diría la app si la compra se registrara, porque se calculan con la
 * misma cuenta (`cardCharges`). No escribe nada. */
import type { ExpenseMovement, ProfileDocument } from "./model";
import type { Minor } from "./money";
import { compareISO, financialMonthKeyOf, financialMonthRange } from "./dates";
import { cardCharges, cardCloseOf, cardDueForClose } from "./selectors";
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

/** El saldo previsto de cada ciclo con esos pagos descontados. */
export const cyclesWithPayments = (rows: readonly UpcomingCycleRow[], payments: readonly SimulatedPayment[], startDay: number): SimulatedCycle[] => {
  const charged = new Map<string, Minor>();
  for (const { dueOn, amountMinor } of payments) {
    const cycle = financialMonthKeyOf(dueOn, startDay);
    charged.set(cycle, (charged.get(cycle) ?? 0) + amountMinor);
  }
  return rows.map((row) => simulated(row, charged.get(row.cycle) ?? 0));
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
