/* Un gasto fijo sin pagar se resta hasta registrarlo u omitirlo (decisión 2 de la
 * investigación del 25 de diciembre). Datos inventados. */
import { expect, it } from "vitest";
import { MemoryAdapter } from "../repository";
import { knownCashForecast, missedDuesBefore, upcomingDues } from "../selectors";
import { FlowStore } from "../../state/store";
import { sinReabrirElFijo } from "../../state/storeRules";

const libro = (startDate: string) => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "banco", name: "Banco", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-01-01" });
  const categoryId = s.getSnapshot().document.categories[0]!.id;
  expect(s.upsertRecurringRule({ id: "luz", label: "Luz", type: "expense", amountMinor: 10_000, accountId: "banco", categoryId, paymentMethod: "debit", cadence: "monthly", dueDay: 5, startDate, endDate: "2026-12-05" })).toBeTruthy();
  return s;
};
const restado = (s: FlowStore, hoy: string) => {
  const { events } = knownCashForecast(s.getSnapshot().document, hoy, 7, "PEN");
  return events.filter((e) => e.id.startsWith("rule:luz")).reduce((suma, e) => suma + e.amountMinor, 0);
};

it("sigue restándose pasados los 62 días", () => {
  const s = libro("2026-12-05");
  for (const hoy of ["2026-12-20", "2027-02-05", "2027-02-06", "2027-08-01"]) expect(restado(s, hoy)).toBe(10_000);
  expect(upcomingDues(s.getSnapshot().document, "2027-08-01")).toHaveLength(1);
  expect(missedDuesBefore(s.getSnapshot().document, "2027-08-01")[0]?.dates).toEqual(["2026-12-05"]);
});

it("omitirlo lo deja de restar", () => {
  const s = libro("2026-12-05");
  expect(s.skipRecurrence({ ruleId: "luz", date: "2026-12-05" })).toBe(true);
  expect(restado(s, "2027-08-01")).toBe(0);
});

it("lo que ya había salido del plazo no vuelve", () => {
  const s = libro("2026-08-05");
  expect(restado(s, "2026-12-26")).toBe(20_000);
  expect(restado(s, "2027-08-01")).toBe(20_000);
});

it("un pago que llega pasados los 62 días lo salda, aunque el fijo ya haya terminado", () => {
  const s = libro("2026-12-05");
  const categoryId = s.getSnapshot().document.categories[0]!.id;
  expect(s.addMovement({ kind: "expense", amountMinor: 10_000, date: "2027-03-20", paymentMethod: "debit", accountId: "banco", categoryId, behavior: "fixed", recurringRuleId: "luz" })).toBeTruthy();
  expect(restado(s, "2027-03-25")).toBe(0);
  expect(upcomingDues(s.getSnapshot().document, "2027-03-25")).toHaveLength(0);
});

it("y sigue saldado si ese pago pasa a la casa", () => {
  const s = libro("2026-12-05");
  const doc = s.getSnapshot().document;
  const pago = { id: "pago", kind: "expense", amountMinor: 10_000, date: "2027-03-20", paymentMethod: "debit", accountId: "banco", categoryId: doc.categories[0]!.id, behavior: "fixed", recurringRuleId: "luz", createdAt: 1, updatedAt: 1 } as const;
  expect(sinReabrirElFijo({ ...doc, movements: [pago] }, "pago", 2)[0]?.skippedDates).toEqual(["2026-12-05"]);
});
