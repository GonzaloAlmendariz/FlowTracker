import { describe, expect, it } from "vitest";
import { loanReading } from "../selectors";
import { emptyDoc } from "./helpers";
import type { Loan, ProfileDocument } from "../model";

/* Una deuda cuya cuota no alcanza a cubrir el interés del mes no baja
 * NUNCA. La pantalla lo decía —«No se amortiza»— y se quedaba callada sobre
 * el porqué teniendo el número a mano: el interés ya se calcula dentro del
 * bucle de amortización y se descartaba. Saber que el interés del mes es
 * S/ 568.25 y la cuota S/ 200.00 dice además cuánto hay que subirla. */
const prestamo = (over: Partial<Loan> = {}): Loan => ({
  id: "l1", name: "Deuda", currency: "PEN", openingBalanceMinor: 1000000, openingAsOf: "2026-01-01",
  installmentMinor: 20000, dueDay: 15, colorRole: "debt", iconKey: "card", updatedAt: 1, ...over
});
const libro = (loan: Loan): ProfileDocument => emptyDoc({ loans: [loan] });

describe("un préstamo que no se amortiza dice por qué", () => {
  it("con la cuota por debajo del interés, no hay plazo y sí hay explicación", () => {
    const r = loanReading(libro(prestamo({ annualRatePercent: 60 })), "l1", "2026-09-22")!;
    expect(r.monthsRemaining).toBeNull();
    expect(r.monthlyInterestMinor).toBeGreaterThan(r.installmentMinor);
  });

  it("con una cuota que sí alcanza, hay plazo y no se explica nada", () => {
    const r = loanReading(libro(prestamo({ annualRatePercent: 60, installmentMinor: 200000 })), "l1", "2026-09-22")!;
    expect(r.monthsRemaining).not.toBeNull();
    expect(r.monthlyInterestMinor).toBeUndefined();
  });

  it("sin tasa no hay interés que superar: siempre baja", () => {
    const r = loanReading(libro(prestamo()), "l1", "2026-09-22")!;
    expect(r.monthsRemaining).toBe(50);
    expect(r.monthlyInterestMinor).toBeUndefined();
  });

  it("saldado no necesita explicación", () => {
    const r = loanReading(libro(prestamo({ openingBalanceMinor: 0 })), "l1", "2026-09-22")!;
    expect(r.monthsRemaining).toBe(0);
    expect(r.monthlyInterestMinor).toBeUndefined();
  });
});
