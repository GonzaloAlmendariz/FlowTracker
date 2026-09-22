import { describe, expect, it } from "vitest";
import { householdCyclePlan, movementsMeetingRule, upcomingDues } from "../selectors";
import { account, emptyDoc, expense } from "./helpers";
import type { ProfileDocument, RecurringRule } from "../model";

/* Una sola vara para una sola pregunta: «¿esto ya se registró este ciclo?».
 *
 * Había dos y se contradecían EN LA MISMA PANTALLA. En Hogar › Acuerdos, el
 * panel de fechas daba el alquiler por pagado —coincide categoría y monto—
 * mientras el plan, justo encima, decía «Todavía sin registrar» porque sólo
 * miraba `recurringRuleId`. Y ese vínculo sólo lo escribe `postRecurrence`:
 * registrar el alquiler a mano desde Gastos, que es como se hace hoy porque
 * nada se postea solo, dejaba la regla eternamente sin registrar. */
const regla = (over: Partial<RecurringRule> & { id: string }): RecurringRule => ({
  label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 4,
  categoryId: "h-alq", accountId: "comun", paymentMethod: "debit", behavior: "fixed",
  startDate: "2026-09-01", updatedAt: 1, ...over
});

const libro = (movimientos: ProfileDocument["movements"]): ProfileDocument => emptyDoc({
  accounts: [{ ...account("comun", "PEN", 0), openingAsOf: "2026-09-01" }],
  recurringRules: [regla({ id: "r-alq" })],
  movements: movimientos
});

const ciclo = { startDate: "2026-09-01", endDate: "2026-09-30" };

describe("una sola vara para «ya se registró»", () => {
  it("un gasto ATADO a la regla cuenta, con el monto que sea", () => {
    const doc = libro([expense({ amountMinor: 148000, date: "2026-09-04", accountId: "comun", categoryId: "otra", recurringRuleId: "r-alq" })]);
    expect(movementsMeetingRule(doc, regla({ id: "r-alq" }), ciclo)).toHaveLength(1);
  });

  it("y el registrado A MANO, con su categoría y su monto, también", () => {
    const doc = libro([expense({ amountMinor: 150000, date: "2026-09-04", accountId: "comun", categoryId: "h-alq" })]);
    expect(movementsMeetingRule(doc, regla({ id: "r-alq" }), ciclo)).toHaveLength(1);
  });

  it("otro monto en la misma categoría no cuenta: sería adivinar", () => {
    const doc = libro([expense({ amountMinor: 90000, date: "2026-09-04", accountId: "comun", categoryId: "h-alq" })]);
    expect(movementsMeetingRule(doc, regla({ id: "r-alq" }), ciclo)).toHaveLength(0);
  });

  it("LAS DOS PANTALLAS CONTESTAN IGUAL con el gasto registrado a mano", () => {
    const doc = libro([expense({ amountMinor: 150000, date: "2026-09-04", accountId: "comun", categoryId: "h-alq" })]);
    const linea = householdCyclePlan(doc, "2026-09").lines.find((l) => l.ruleId === "r-alq");
    const reclamada = upcomingDues(doc, "2026-09-10").some((due) => due.ruleId === "r-alq");
    expect(linea?.actualMinor).toBe(150000);
    expect(reclamada).toBe(false);
  });

  it("y las dos lo reclaman cuando de verdad no está", () => {
    const doc = libro([]);
    const linea = householdCyclePlan(doc, "2026-09").lines.find((l) => l.ruleId === "r-alq");
    const reclamada = upcomingDues(doc, "2026-09-10").some((due) => due.ruleId === "r-alq");
    expect(linea?.actualMinor).toBe(0);
    expect(reclamada).toBe(true);
  });
});
