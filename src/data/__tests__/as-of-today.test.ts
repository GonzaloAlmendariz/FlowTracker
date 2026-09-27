/* «A hoy» por defecto (Gonzalo aceptó, 2026-09-27). Un sueldo registrado hoy
 * con fecha del 30 todavía no llegó: el saldo ya lo sabía, pero «Disponible»,
 * el patrimonio y los saldos por moneda lo contaban como si estuviera en la
 * cuenta —«disponible 3,015.20 (2617 %)» con 115.20 reales— y dejaban aportar
 * a una meta con esa plata. Lo futuro es proyección, no saldo. */
import { describe, expect, it } from "vitest";
import { availableReal, balancesByCurrency, liquidBalancesByCurrency, netWorthByCurrency } from "../selectors";
import { addDays, todayISO } from "../dates";
import { emptyDoc } from "./helpers";
import type { ProfileDocument } from "../model";

const hoy = todayISO();
const conSueldoFuturo = (): ProfileDocument => {
  const base = emptyDoc();
  const cuenta = { ...base.accounts[0], id: "acc", currency: "PEN", openingBalanceMinor: 11_520, openingAsOf: addDays(hoy, -30) };
  return {
    ...base,
    accounts: [cuenta],
    incomeSources: base.incomeSources.length ? base.incomeSources : [{ id: "src", name: "Sueldo", updatedAt: 1 }],
    movements: [{ id: "sueldo", kind: "income", amountMinor: 290_000, date: addDays(hoy, 3), accountId: "acc", sourceId: (base.incomeSources[0]?.id ?? "src"), createdAt: 1, updatedAt: 1 }]
  } as unknown as ProfileDocument;
};

describe("sin fecha explícita, las cifras son a hoy", () => {
  it("«Disponible» no cuenta un ingreso que todavía no llegó", () => {
    expect(availableReal(conSueldoFuturo(), "acc")).toBe(11_520);
  });

  it("ni el patrimonio ni los saldos por moneda", () => {
    const doc = conSueldoFuturo();
    expect(netWorthByCurrency(doc).PEN).toBe(11_520);
    expect(balancesByCurrency(doc).PEN).toBe(11_520);
    expect(liquidBalancesByCurrency(doc).PEN).toBe(11_520);
  });

  it("con una fecha explícita futura, sí lo cuentan", () => {
    expect(netWorthByCurrency(conSueldoFuturo(), addDays(hoy, 5)).PEN).toBe(301_520);
  });
});
