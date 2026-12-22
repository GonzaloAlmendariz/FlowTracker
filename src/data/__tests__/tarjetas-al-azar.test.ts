/* Libros inventados al azar con todo lo que puede pasarle a una tarjeta (dic.
 * 2026): cuotas, días nuevos, devoluciones, pagos y estados del banco anotados.
 * No comprueba montos escritos a mano: comprueba lo que siempre tiene que
 * cumplirse, sea cual sea el libro. */
import { expect, it } from "vitest";
import { cardCloseOf, cardDebt, cardDebtBreakdown, cardLastClose, creditCostReading, currentStatementBalance, futureInstallmentBalance, knownCashForecast, nextStatementAccruing, overdueStatement, statementGap, statementMinimum, statementMinimumParts, statementTotalAt } from "../selectors";
import { cardViews } from "../../state/views";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import { validateDocumentIntegrity } from "../validate";
import { ref } from "./helpers";

let seed = 7;
const chance = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
const between = (a: number, b: number) => a + Math.floor(chance() * (b - a + 1));
const someDay = () => `2026-${String(between(6, 12)).padStart(2, "0")}-${String(between(1, 20)).padStart(2, "0")}`;
const FEES = { categoryId: "other", behavior: "flexible" as const, paymentMethod: "credit" as const, cardId: "v", cardCurrency: "PEN", kind: "expense" as const };

const libroAlAzar = () => {
  const s = new FlowStore(new MemoryAdapter());
  const doc = () => s.getSnapshot().document;
  const card = () => doc().creditCards[0]!;
  let noted = false;
  s.upsertAccount({ id: "b", name: "B", currency: "PEN", openingBalanceMinor: 90_000_000, openingAsOf: "2026-01-01" } as never);
  s.upsertCard({ id: "v", name: "V", currency: "PEN", creditLimitMinor: 9_000_000, closingDay: between(1, 31), dueDay: between(1, 31), openingAsOf: "2026-05-01", openingDebtMinor: between(0, 1) * 50_000, annualRatePercent: chance() < 0.5 ? 80 : undefined });
  for (let i = between(1, 7); i > 0; i -= 1) {
    const date = someDay();
    const count = chance() < 0.5 ? between(2, 12) : 0;
    s.addMovement({ ...FEES, amountMinor: between(1_000, 200_000), date, ...(count ? { installments: { count, startMonth: cardCloseOf(card(), date).slice(0, 7), interestMinor: between(0, 1) * 5_000 } } : {}) });
  }
  if (chance() < 0.4) s.setCardCycle("v", { closingDay: between(1, 31), dueDay: between(1, 31), fromMonth: chance() < 0.5 ? "2026-11" : undefined });
  for (const m of doc().movements) if (m.kind === "expense" && chance() < 0.25) s.addMovement({ ...FEES, amountMinor: Math.ceil(m.amountMinor * (chance() < 0.4 ? 1 : chance())), date: `2026-12-${between(10, 21)}`, refundOf: m.id });
  for (let i = between(0, 4); i > 0; i -= 1) {
    const debt = cardDebt(doc(), "v");
    if (debt > 0) s.payCard({ kind: "transfer", amountMinor: between(1, debt), date: someDay(), from: ref("account", "b"), to: ref("card", "v") });
  }
  if (chance() < 0.6) {
    const closeOn = cardLastClose(card(), "2026-12-21");
    const computed = statementTotalAt(doc(), "v", closeOn)!;
    const totalMinor = Math.max(0, computed) + between(0, 1) * between(1, 9_000);
    const before = cardDebt(doc(), "v");
    expect(s.saveCardStatement("v", { closeOn, totalMinorByCurrency: { PEN: totalMinor }, minimumMinorByCurrency: { PEN: Math.round(totalMinor / 10) }, differenceCategoryId: "fees" })).toBe(true);
    const gap = statementGap(totalMinor, computed);
    expect([statementTotalAt(doc(), "v", closeOn), cardDebt(doc(), "v")]).toEqual([computed + gap, before + gap]);
    noted = true;
  }
  expect(validateDocumentIntegrity(doc()).errors).toEqual([]);
  return { doc: doc(), noted };
};

it("la tarjeta cuadra en 80 libros al azar, cinco fechas cada uno", () => {
  let notedBooks = 0;
  let financed = 0;
  for (let book = 0; book < 80; book += 1) {
    const { doc, noted } = libroAlAzar();
    if (noted) notedBooks += 1;
    const debt = cardDebt(doc, "v");
    for (const today of ["2026-12-21", "2026-12-28", "2027-01-05", "2027-01-19", "2027-02-10"]) {
      const current = currentStatementBalance(doc, "v", today);
      // Las tres casillas suman la deuda, y cada una cuadra con sus líneas.
      if (debt >= 0) expect(current + nextStatementAccruing(doc, "v", today) + futureInstallmentBalance(doc, "v", today)).toBe(debt);
      const parts = cardDebtBreakdown(doc, "v", today)!.parts;
      for (const part of parts) expect(part.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(part.amountMinor);
      if (parts.some((part) => part.lines.some((line) => line.label === "Saldo que financia el banco"))) financed += 1;
      // Lo vencido es parte de lo cerrado; el mínimo también.
      expect(overdueStatement(doc, "v", today)?.amountMinor ?? 0).toBeLessThanOrEqual(current);
      const minimum = statementMinimum(doc, "v", today);
      const minimumParts = statementMinimumParts(doc, "v", today);
      if (minimumParts) {
        expect(Math.min(...Object.values(minimumParts))).toBeGreaterThanOrEqual(0);
        expect(Object.values(minimumParts).reduce((sum: number, part: number) => sum + part, 0)).toBe(minimum!.minimumMinor);
      }
      if (minimum) {
        expect(Number.isInteger(minimum.minimumMinor)).toBe(true);
        expect(minimum.leftMinor).toBeGreaterThanOrEqual(0);
        expect(minimum.leftMinor).toBeLessThanOrEqual(current);
      }
      expect(creditCostReading(doc, "v", "PEN", today)!.payoff?.amortizes ?? true).toBe(true);
      // La proyección nunca cobra más de lo que se debe.
      const forecast = knownCashForecast(doc, today, 75).events.filter((event) => event.kind === "cardDue").reduce((sum, event) => sum + event.amountMinor, 0);
      expect(forecast).toBeLessThanOrEqual(Math.max(0, debt));
      expect(cardViews(doc, today)).toHaveLength(1);
    }
  }
  expect(notedBooks).toBeGreaterThan(30);
  expect(financed).toBeGreaterThan(2);
});
