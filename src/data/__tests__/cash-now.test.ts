import { describe, expect, it } from "vitest";
import { cashNow, wholeShares } from "../cashNow";
import { demoDocument } from "../model";
import { moneyLens } from "../figures";
import { liquidBalancesByCurrency } from "../selectors";
import { account, emptyDoc } from "./helpers";

const TODAY = "2026-12-13";

describe("wholeShares", () => {
  it("las partes enteras suman 100 aunque el redondeo simple no cuadre", () => {
    expect(wholeShares([342050, 225000, 49770, 18000])).toEqual([54, 35, 8, 3]);
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("sin total positivo no reparte nada", () => {
    expect(wholeShares([0, 0])).toEqual([0, 0]);
  });
});

describe("cashNow", () => {
  /* La cifra de arriba de Inicio es «En tus cuentas»: la misma de la que parte
     la proyección. Si se separaran, la app diría dos saldos de hoy. */
  it("el total es «En tus cuentas» y las cuentas suman el total", () => {
    const lens = moneyLens(demoDocument("cash-now-test", Date.parse(`${TODAY}T12:00:00Z`), TODAY), "PEN");
    const now = cashNow(lens.doc, lens.currency, TODAY);
    expect(now.totalMinor).toBe(liquidBalancesByCurrency(lens.doc, TODAY)[lens.currency] ?? 0);
    expect(now.accounts.reduce((sum, row) => sum + row.minor, 0)).toBe(now.totalMinor);
  });

  it("ordena de mayor a menor, deja fuera las cuentas en cero y las partes suman 100", () => {
    const doc = emptyDoc({ accounts: [account("a", "PEN", 18000), account("b", "PEN", 342050), account("c", "PEN", 0), account("d", "PEN", 225000)] });
    const now = cashNow(doc, "PEN", TODAY);
    expect(now.accounts.map((row) => row.id)).toEqual(["b", "d", "a"]);
    expect(now.accounts.map((row) => row.sharePercent)).toEqual([59, 38, 3]);
    expect(now.totalMinor).toBe(585050);
  });

  it("CTS y detracciones no son plata de hoy: no entran", () => {
    const cts = { ...account("cts", "PEN", 900000), liquidity: "cts" as const };
    const det = { ...account("det", "PEN", 50000), liquidity: "detracciones" as const };
    const now = cashNow(emptyDoc({ accounts: [account("a", "PEN", 10000), cts, det] }), "PEN", TODAY);
    expect(now.totalMinor).toBe(10000);
    expect(now.accounts.map((row) => row.id)).toEqual(["a"]);
  });

  it("una cuenta en rojo resta del total y no tiene parte en la barra", () => {
    const now = cashNow(emptyDoc({ accounts: [account("a", "PEN", 30000), account("b", "PEN", -5000)] }), "PEN", TODAY);
    expect(now.totalMinor).toBe(25000);
    expect(now.accounts.map((row) => [row.id, row.sharePercent])).toEqual([["a", 100], ["b", undefined]]);
  });

  it("los dólares no se suman a los soles: van aparte con su total", () => {
    const now = cashNow(emptyDoc({ accounts: [account("a", "PEN", 30000), account("u", "USD", 125000)] }), "PEN", TODAY);
    expect(now.totalMinor).toBe(30000);
    expect(now.foreign).toEqual([{ currency: "USD", totalMinor: 125000, accounts: [expect.objectContaining({ id: "u", minor: 125000, sharePercent: 100 })] }]);
  });

  it("una cuenta borrada no cuenta", () => {
    const gone = { ...account("x", "PEN", 99900), deletedAt: 1 };
    expect(cashNow(emptyDoc({ accounts: [account("a", "PEN", 100), gone] }), "PEN", TODAY).totalMinor).toBe(100);
  });
});
