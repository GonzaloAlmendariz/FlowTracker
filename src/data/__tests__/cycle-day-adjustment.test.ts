import { describe, expect, it } from "vitest";
import { paydayOutlook } from "../outlook";
import { cycleDayDetail, personalCycleView } from "../personalCycle";
import type { ProfileDocument } from "../model";

/* Un punto de partida mueve el saldo sin ser un movimiento. La lista del día
   debe decirlo: saldo de la víspera + filas = saldo al cierre. */
const at = (iso: string) => Date.parse(`${iso}:00Z`);
const gasto = (id: string, date: string, amountMinor: number, createdAt: number) =>
  ({ kind: "expense", id, amountMinor, date, paymentMethod: "debit", accountId: "a", categoryId: "c", behavior: "flexible", createdAt, updatedAt: createdAt });
const doc = {
  profileId: "yo", loans: [], creditCards: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [], recurringRules: [],
  incomeSources: [{ id: "s", name: "Sueldo", updatedAt: 1 }],
  categories: [{ id: "c", name: "Comida", updatedAt: 1 }],
  accounts: [
    { id: "a", name: "Cuenta uno", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 100000, openingAsOf: "2026-11-01", updatedAt: 1,
      checkpoints: [{ id: "k", date: "2026-12-12", at: at("2026-12-12T15:00"), balanceMinor: 40000 }] },
    { id: "b", name: "Cuenta dos", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 7000, openingAsOf: "2026-12-05", updatedAt: 1 }
  ],
  movements: [
    gasto("antes", "2026-12-12", 1500, at("2026-12-12T10:00")), // ya dentro de lo declarado
    gasto("despues", "2026-12-12", 2500, at("2026-12-12T20:00")),
    gasto("tarde", "2026-12-10", 3000, at("2026-12-14T10:00")), // anotado tarde, también dentro
    { kind: "income", id: "i", amountMinor: 20000, date: "2026-12-15", accountId: "b", sourceId: "s", createdAt: 1, updatedAt: 1 }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: 1 },
  meta: { updatedAt: 1, schemaVersion: 3 }
} as unknown as ProfileDocument;
const view = personalCycleView(doc, paydayOutlook(doc, "2026-12-20", "PEN"));
const day = (date: string) => cycleDayDetail(doc, view, date);

describe("el ajuste al saldo del banco en la lista del día", () => {
  it("aparece el día declarado, con la cuenta y la diferencia que no se anotó", () => {
    // 1000 − 30 = 970 la víspera; cierra en 400 − 25 = 375; listados 15 + 25.
    const row = day("2026-12-12").rows.find((item) => item.label === "Ajuste al saldo del banco");
    expect(row).toMatchObject({ detail: "Cuenta uno", amountMinor: 55500, sign: -1, pending: false });
  });

  it("una cuenta que empieza a mitad del ciclo dice su saldo inicial", () => {
    expect(day("2026-12-05").rows).toMatchObject([{ label: "Saldo inicial", detail: "Cuenta dos", amountMinor: 7000, sign: 1 }]);
  });

  it("víspera + filas = cierre, todos los días", () => {
    for (let n = 26; n <= 49; n += 1) {
      const iso = (k: number) => new Date(Date.UTC(2026, 10, k)).toISOString().slice(0, 10);
      const today = day(iso(n));
      const sum = today.rows.reduce((total, row) => total + row.sign * row.amountMinor, 0);
      expect(day(iso(n - 1)).balanceMinor + sum, today.date).toBe(today.balanceMinor);
    }
  });

  it("sin diferencia no añade ninguna fila", () => {
    const igual = { ...doc, accounts: doc.accounts.map((account) => account.id === "a" ? { ...account, checkpoints: [{ id: "k", date: "2026-12-12", at: at("2026-12-12T15:00"), balanceMinor: 95500 }] } : account) } as ProfileDocument;
    const v = personalCycleView(igual, paydayOutlook(igual, "2026-12-20", "PEN"));
    expect(cycleDayDetail(igual, v, "2026-12-12").rows.map((row) => row.id)).toEqual(["antes", "despues"]);
  });

  it("cambiar dólares y mover dinero a la CTS también cuadran con la línea", () => {
    const cuenta = (id: string, currency: string, liquidity: string) => ({ id, name: id, kind: "bank", liquidity, currency, openingBalanceMinor: 90000, openingAsOf: "2026-11-01", updatedAt: 1 });
    const pasa = (id: string, date: string, from: string, to: string, amountMinor: number, amountToMinor?: number) =>
      ({ kind: "transfer", id, date, amountMinor, ...(amountToMinor ? { amountToMinor } : {}), from: { kind: "account", id: from }, to: { kind: "account", id: to }, createdAt: at(`${date}T10:00`), updatedAt: 1 });
    const libro = { ...doc, accounts: [cuenta("soles", "PEN", "sueldo"), cuenta("dolares", "USD", "sueldo"), cuenta("cts", "PEN", "cts")],
      movements: [
        pasa("vende", "2026-12-14", "dolares", "soles", 10000, 37500), pasa("compra", "2026-12-15", "soles", "dolares", 3800, 1000), pasa("guarda", "2026-12-16", "soles", "cts", 5000),
        { kind: "income", id: "cts", amountMinor: 60000, date: "2026-12-17", accountId: "cts", sourceId: "s", createdAt: 1, updatedAt: 1 }
      ] } as unknown as ProfileDocument;
    const v = personalCycleView(libro, paydayOutlook(libro, "2026-12-20", "PEN"));
    const filas = (date: string) => cycleDayDetail(libro, v, date).rows.map(({ id, sign, amountMinor }) => [id, sign, amountMinor]);
    expect(filas("2026-12-14")).toEqual([["vende", 1, 37500]]);
    expect(filas("2026-12-15")).toEqual([["compra", -1, 3800]]);
    expect(filas("2026-12-16")).toEqual([["guarda", -1, 5000]]);
    expect(filas("2026-12-17")).toEqual([["cts", 0, 60000]]);
    for (const [vispera, date] of [["2026-12-13", "2026-12-14"], ["2026-12-14", "2026-12-15"], ["2026-12-15", "2026-12-16"], ["2026-12-16", "2026-12-17"]]) {
      const hoy = cycleDayDetail(libro, v, date!);
      const sum = hoy.rows.reduce((total, row) => total + row.sign * row.amountMinor, 0);
      expect(cycleDayDetail(libro, v, vispera!).balanceMinor + sum, date).toBe(hoy.balanceMinor);
    }
  });
});
