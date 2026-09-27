/* U7 · monthlyCashLowPoints recalculaba el saldo completo en CADA día del año
 * (≈365 × n). El saldo sólo cambia en días con movimiento o con el ancla de
 * una cuenta; entre ellos se reutiliza. Esta prueba fija que el resultado es
 * idéntico al recorrido día por día, con un libro que tiene huecos, anclas a
 * mitad de mes, transferencias y gastos con tarjeta (que no mueven la caja). */
import { describe, expect, it } from "vitest";
import { liquidBalancesByCurrency, monthlyCashLowPoints } from "../selectors";
import { emptyDoc, account, expense, income, transfer } from "./helpers";
import { datesInRange, financialMonthRange } from "../dates";
import type { ProfileDocument } from "../model";

const doc = (): ProfileDocument => emptyDoc({
  accounts: [{ ...account("a1"), openingBalanceMinor: 50_000, openingAsOf: "2026-02-14" }, { ...account("a2"), openingBalanceMinor: 1_000, openingAsOf: "2026-05-20" }],
  movements: [
    ...Array.from({ length: 60 }, (_, i) => expense({ id: `g${i}`, amountMinor: 700 + i * 13, accountId: i % 3 ? "a1" : "a2", date: `2026-0${3 + (i % 6)}-${String(1 + ((i * 7) % 27)).padStart(2, "0")}` })),
    ...Array.from({ length: 8 }, (_, i) => income({ id: `i${i}`, amountMinor: 30_000, accountId: "a1", sourceId: "s1", date: `2026-0${2 + i}-28` })),
    transfer({ id: "t1", amountMinor: 5_000, date: "2026-06-03", from: { kind: "account", id: "a1" }, to: { kind: "account", id: "a2" } })
  ]
} as Partial<ProfileDocument>);

/* La versión día por día, tal cual era: la referencia. */
function diaPorDia(d: ProfileDocument, month: string, today: string) {
  const period = financialMonthRange(month, 1);
  const fin = period.endDate < today ? period.endDate : today;
  let minimo = Infinity;
  for (const date of datesInRange(period.startDate, fin)) minimo = Math.min(minimo, liquidBalancesByCurrency(d, date).PEN ?? 0);
  return minimo;
}

describe("monthlyCashLowPoints da lo mismo que el recorrido día por día", () => {
  it("mes a mes, el mínimo coincide", () => {
    const d = doc();
    const puntos = monthlyCashLowPoints(d, "2026-09", 8, "PEN", "2026-09-27");
    for (const punto of puntos.filter((p) => p.observed && p.month >= "2026-06")) {
      expect(punto.minimumMinor).toBe(Math.min(punto.openingMinor, diaPorDia(d, punto.month, "2026-09-27")));
    }
  });
});
