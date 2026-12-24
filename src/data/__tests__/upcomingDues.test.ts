// What the house has coming up, and what already passed with nothing recorded against
// it. Built on `RecurringRule`, the expectation layer, which posts nothing on its own —
// so nothing here invents a calendar or a movement.
import { describe, expect, it } from "vitest";
import { upcomingDues } from "../selectors";
import { account, emptyDoc, expense } from "./helpers";
import type { Movement, RecurringRule } from "../model";

const sol = (n: number) => Math.round(n * 100);
const rule = (label: string, dueDay: number, amount: number): RecurringRule => ({
  id: `r-${label}`, label, type: "expense", amountMinor: sol(amount), cadence: "monthly",
  dueDay, startDate: "2026-09-01", categoryId: "housing", updatedAt: 0
});
// Their real dates: Alquiler 4, Agua 20, Internet 20.
const doc = (movements: Movement[] = []) => emptyDoc({
  accounts: [account("a1", "PEN", sol(5000))],
  recurringRules: [rule("Alquiler", 4, 1550), rule("Agua", 20, 70), rule("Internet", 20, 89)],
  movements
});

describe("upcoming household dues", () => {
  it("puts what already passed first, then what is about to fall due", () => {
    const dues = upcomingDues(doc(), "2026-09-17", 7);

    expect(dues.map((due) => [due.label, due.overdue])).toEqual([
      ["Alquiler", true], ["Agua", false], ["Internet", false]
    ]);
    expect(dues[1]).toMatchObject({ dueOn: "2026-09-20", amountMinor: sol(70), daysAway: 3 });
  });

  it("keeps quiet about a date that is still beyond the window", () => {
    // On the 10th, water and internet are ten days out: too far to be an alert yet.
    expect(upcomingDues(doc(), "2026-09-10", 3).map((due) => due.label)).toEqual(["Alquiler"]);
  });

  it("never nags twice for the same rule: one entry each", () => {
    const dues = upcomingDues(doc(), "2026-09-25", 7);

    expect(dues.map((due) => due.label)).toEqual(["Alquiler", "Agua", "Internet"]);
    expect(new Set(dues.map((due) => due.ruleId)).size).toBe(3);
  });

  it("goes quiet once the payment is there, even a day early", () => {
    const paid = doc([expense({ amountMinor: sol(70), date: "2026-09-19", accountId: "a1", categoryId: "housing" })]);

    expect(upcomingDues(paid, "2026-09-17", 7).map((due) => due.label)).toEqual(["Alquiler", "Internet"]);
  });

  it("does not take one payment as proof of another of a different amount", () => {
    const paid = doc([expense({ amountMinor: sol(999), date: "2026-09-19", accountId: "a1" })]);

    expect(upcomingDues(paid, "2026-09-17", 7).map((due) => due.label)).toEqual(["Alquiler", "Agua", "Internet"]);
  });

  it("stops mentioning a rule that already ended", () => {
    const ended = emptyDoc({
      accounts: [account("a1", "PEN", 0)],
      recurringRules: [{ ...rule("Internet viejo", 20, 89), endDate: "2026-06-30" }]
    });

    expect(upcomingDues(ended, "2026-09-17", 7)).toEqual([]);
  });
});

/* Gonzalo, 2026-09-23: «los gastos fijos no se hacen solos, pero requieren
 * confirmación de que se hayan hecho; y si no se hacen, te avisan que llevas
 * retraso en su pago». Antes el aviso se callaba a los 14 días y, en Inicio
 * —que mira 30 días adelante—, la fecha del mes siguiente tapaba la vencida. */
describe("un gasto fijo sin confirmar se sigue avisando como atrasado", () => {
  const agua = (over: Partial<RecurringRule> = {}): RecurringRule => ({
    ...rule("Agua", 20, 70), startDate: "2026-09-01", accountId: "a1", paymentMethod: "debit", ...over
  });
  const conAgua = (over: Partial<RecurringRule> = {}, movements: Movement[] = []) =>
    emptyDoc({ accounts: [account("a1", "PEN", sol(5000))], recurringRules: [agua(over)], movements });

  it("tres semanas después sigue ahí", () => {
    expect(upcomingDues(conAgua(), "2026-10-11", 7)).toEqual([
      expect.objectContaining({ label: "Agua", dueOn: "2026-09-20", overdue: true, daysAway: -21, missedCount: 1 })
    ]);
  });

  it("la fecha del mes que viene no tapa la atrasada", () => {
    const [due] = upcomingDues(conAgua(), "2026-09-23", 30);
    expect(due).toMatchObject({ dueOn: "2026-09-20", overdue: true });
  });

  it("y en Inicio aparece como vencida", async () => {
    const { upcomingPayments } = await import("../readings");
    const pagos = upcomingPayments(conAgua(), "2026-09-23", 30);
    expect(pagos.map((p) => [p.label, p.date, p.overdue])).toEqual([["Agua", "2026-09-20", true], ["Agua", "2026-10-20", false]]);
  });

  it("empieza por la más antigua y dice cuántas lleva", () => {
    const [due] = upcomingDues(conAgua({ startDate: "2026-08-01" }), "2026-09-23", 7);
    expect(due).toMatchObject({ dueOn: "2026-08-20", missedCount: 2 });
  });

  it("confirmar la antigua deja ver la siguiente", () => {
    const pagada = conAgua({ startDate: "2026-08-01" }, [expense({ amountMinor: sol(70), date: "2026-08-20", accountId: "a1", categoryId: "housing" })]);
    expect(upcomingDues(pagada, "2026-09-23", 7)[0]).toMatchObject({ dueOn: "2026-09-20", missedCount: 1 });
  });

  it("una fecha omitida a mano cuenta como confirmada", () => {
    expect(upcomingDues(conAgua({ skippedDates: ["2026-09-20"] }), "2026-09-23", 7)).toEqual([]);
  });

  it("no reclama fechas de hace más de dos ciclos", () => {
    const vieja = conAgua({ startDate: "2026-01-01" });
    const [due] = upcomingDues(vieja, "2026-09-23", 7);
    // 62 días antes del 23 de septiembre es el 23 de julio: el 20 de julio y
    // lo anterior ya no se reclaman.
    expect(due).toMatchObject({ dueOn: "2026-08-20", missedCount: 2 });
  });
});
