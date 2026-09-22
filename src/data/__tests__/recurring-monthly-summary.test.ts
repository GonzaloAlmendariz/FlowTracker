import { describe, expect, it } from "vitest";
import { recurringMonthlySummary } from "../selectors";
import { account, emptyDoc } from "./helpers";
import type { RecurringRule } from "../model";

const rule = (over: Partial<RecurringRule> & { amountMinor: number }): RecurringRule => ({
  id: over.id ?? `r-${over.amountMinor}-${over.cadence ?? "monthly"}-${over.accountId ?? "x"}`,
  label: over.label ?? "Regla",
  type: over.type ?? "income",
  amountMinor: over.amountMinor,
  cadence: over.cadence ?? "monthly",
  accountId: over.accountId,
  startDate: over.startDate ?? "2026-01-01",

  updatedAt: 1
});

/* El selector toma el documento y el subconjunto de reglas, porque la vista
   ya separa Ingresos de Gastos y no debe sumarlos. */
const resumenDe = (rules: RecurringRule[]) => {
  const documento = emptyDoc({ accounts: [account("pen", "PEN", 0), account("usd", "USD", 0)], recurringRules: rules });
  return recurringMonthlySummary(documento, rules);
};

/* La casilla decía «Equivalente mensual de TODAS tus reglas» mientras sumaba
 * una sola moneda. Con una regla de USD 500 junto a la de S/ 2,900 de
 * la demo, la cifra seguía siendo S/ 2,900 y los dólares no salían por
 * ningún lado. El filtro es correcto —dos monedas no se suman—; lo que
 * faltaba era decir sobre cuántas reglas se calculó. */
describe("recurringMonthlySummary", () => {
  it("dice cuántas reglas quedaron fuera por ser de otra moneda", () => {
    const r = resumenDe([
      rule({ amountMinor: 290000, accountId: "pen" }),
      rule({ amountMinor: 50000, accountId: "usd" })
    ]);
    expect(r.currency).toBe("PEN");
    expect(r.monthlyMinor).toBe(290000);
    expect(r.countedRules).toBe(1);
    expect(r.totalRules).toBe(2);
  });

  it("con una sola moneda no queda ninguna fuera", () => {
    const r = resumenDe([
      rule({ amountMinor: 290000, accountId: "pen" }),
      rule({ amountMinor: 20000, accountId: "pen" })
    ]);
    expect(r.monthlyMinor).toBe(310000);
    expect(r.countedRules).toBe(r.totalRules);
  });

  it("semanal y anual se traen a su equivalente mensual", () => {
    expect(resumenDe([rule({ amountMinor: 10000, cadence: "weekly", accountId: "pen" })]).monthlyMinor)
      .toBe(Math.round((10000 * 52) / 12));
    expect(resumenDe([rule({ amountMinor: 120000, cadence: "yearly", accountId: "pen" })]).monthlyMinor)
      .toBe(10000);
  });

  it("una regla SIN cuenta cuenta en la moneda del resumen: es una expectativa declarada", () => {
    const r = resumenDe([
      rule({ amountMinor: 290000, accountId: "pen" }),
      rule({ amountMinor: 5000, accountId: undefined })
    ]);
    expect(r.monthlyMinor).toBe(295000);
    expect(r.countedRules).toBe(2);
  });

  it("sin reglas no hay cifra ni moneda que inventar: PEN y cero", () => {
    const r = resumenDe([]);
    expect(r).toEqual({ currency: "PEN", monthlyMinor: 0, countedRules: 0, totalRules: 0 });
  });
});
