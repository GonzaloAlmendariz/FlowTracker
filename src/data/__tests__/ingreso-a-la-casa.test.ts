import { describe, expect, it } from "vitest";
import { houseCycle, houseReturnables, memberCuotasMinor, nextDeposits } from "../houseCycle";
import { accountBalance, householdFunding, householdPartOfLinked, householdPositions } from "../selectors";
import type { Movement, ProfileDocument } from "../model";

/* Quien se une a la casa participa desde la fecha en que entra (Gonzalo,
   2026-12-25). Rocco entra el 10 de enero; el ciclo va del 1 al 31. */
const ids = ["ana", "rocco"];
const ENTRA = { joinedOn: "2027-01-10", joinedAt: 5_000 };
let n = 0;
const gasto = (date: string, amountMinor: number, over: object = {}) => {
  n += 1;
  return { id: `m${n}`, date, createdAt: n, updatedAt: n, kind: "expense", amountMinor, categoryId: "mercado", behavior: "flexible", paymentMethod: "debit", accountId: "caja", paidBy: "ana", linkId: `l${n}`, ...over } as unknown as Movement & { linkId: string };
};
const bolsa = { id: "r-m", label: "Mercado", type: "expense", amountMinor: 100_000, cadence: "monthly", startDate: "2026-12-01", behavior: "flexible", categoryId: "mercado", updatedAt: 1 };
const alquiler = (dueDay: number, over: object = {}) => ({ id: "r-a", label: "Alquiler", type: "expense", amountMinor: 200_000, cadence: "monthly", dueDay, startDate: "2026-12-01", behavior: "fixed", categoryId: "alquiler", updatedAt: 1, ...over });
const casa = (movements: Movement[], { reglas = [] as object[], ana = {}, rocco = ENTRA as object | null } = {}): ProfileDocument => ({
  profileId: "casa", movements, creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], householdPlan: [], categoryRules: [], assets: [], movementComments: [], refundNotices: [], juntas: [],
  categoryGroups: [{ id: "g", name: "Comida", updatedAt: 1 }, { id: "h", name: "Vivienda", updatedAt: 1 }],
  categories: [{ id: "mercado", name: "Mercado", groupId: "g", updatedAt: 1 }, { id: "alquiler", name: "Alquiler", groupId: "h", updatedAt: 1 }],
  recurringRules: reglas,
  householdAgreements: [{ id: "a0", profileId: "ana", updatedAt: 1, ...ana }, ...(rocco ? [{ id: "a1", profileId: "rocco", updatedAt: 1, ...rocco }] : [])],
  accounts: [
    { id: "comun", name: "Común", kind: "bank", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", holderProfileIds: ids, updatedAt: 1 },
    { id: "caja", name: "Caja", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", holderProfileIds: ids, updatedAt: 1 }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: 1 }, meta: { updatedAt: 1, schemaVersion: 3 }
} as unknown as ProfileDocument);
const partes = (doc: ProfileDocument, cycle = "2027-01") => householdFunding(doc, cycle, ids).members.map((row) => row.dueMinor);

describe("quien se une a la casa participa desde que entra", () => {
  it("los S/ 300 anteriores no se le piden y no aparece un depósito", () => {
    const doc = casa([gasto("2027-01-05", 30_000)]);
    expect(partes(doc)).toEqual([30_000, 0]);
    expect(nextDeposits(doc, ids, "2027-01-10")).toEqual([]);
  });

  it("sin fecha de ingreso, la casa de siempre reparte igual que antes", () => {
    const doc = casa([gasto("2027-01-05", 30_000)], { rocco: null });
    expect(partes(doc)).toEqual([15_000, 15_000]);
    expect(householdFunding(doc, "2027-01", ids).generalWeights).toBeUndefined();
    expect(houseCycle(doc, "2027-01", ids, "2027-01-10").cuotaShares).toBeUndefined();
  });

  it("lo que se gasta después se reparte, y el mismo día decide la hora del registro", () => {
    expect(partes(casa([gasto("2027-01-05", 30_000), gasto("2027-01-12", 10_000)]))).toEqual([35_000, 5_000]);
    expect(partes(casa([gasto("2027-01-10", 30_000, { createdAt: 4_000 }), gasto("2027-01-10", 10_000, { createdAt: 6_000 })]))).toEqual([35_000, 5_000]);
  });

  it("un reembolso posterior sigue a su gasto, y lo que pagó quien entra se reparte", () => {
    const antes = gasto("2027-01-05", 30_000);
    expect(partes(casa([antes, gasto("2027-01-15", 10_000, { refundOf: antes.id })]))).toEqual([20_000, 0]);
    expect(partes(casa([gasto("2027-01-05", 30_000, { paidBy: "rocco" })]))).toEqual([15_000, 15_000]);
  });

  it("de un presupuesto, lo gastado antes es de quien estaba y el resto es de los dos", () => {
    expect(partes(casa([gasto("2027-01-05", 30_000)], { reglas: [bolsa] }))).toEqual([65_000, 35_000]);
    expect(partes(casa([gasto("2027-01-05", 130_000)], { reglas: [bolsa] }))).toEqual([100_000, 0]);
  });

  it("un pago con fecha va por el día en que se paga o en que vence", () => {
    expect(partes(casa([], { reglas: [alquiler(5)] }))).toEqual([200_000, 0]);
    expect(partes(casa([], { reglas: [alquiler(20)] }))).toEqual([100_000, 100_000]);
    expect(partes(casa([gasto("2027-01-08", 200_000, { categoryId: "alquiler", recurringRuleId: "r-a" })], { reglas: [alquiler(20)] }))).toEqual([200_000, 0]);
    expect(partes(casa([gasto("2027-01-12", 200_000, { categoryId: "alquiler", recurringRuleId: "r-a" })], { reglas: [alquiler(5, { householdSplit: { mode: "even" } })] }))).toEqual([100_000, 100_000]);
  });

  it("los ciclos anteriores quedan enteros y el siguiente se reparte completo", () => {
    const doc = casa([gasto("2026-12-15", 40_000)], { reglas: [bolsa] });
    expect(partes(doc, "2026-12")).toEqual([100_000, 0]);
    expect(partes(doc, "2027-02")).toEqual([50_000, 50_000]);
  });

  it("el porcentaje rige desde que entra, y el tope de una persona se cuenta una sola vez", () => {
    expect(partes(casa([gasto("2027-01-05", 30_000)], { reglas: [bolsa], ana: { sharePercent: 60 } }))).toEqual([72_000, 28_000]);
    expect(partes(casa([gasto("2027-01-05", 30_000)], { reglas: [bolsa], ana: { capMinor: 50_000 } }))).toEqual([50_000, 50_000]);
  });

  it("una compra en cuotas anterior la sigue pagando quien estaba, salvo que tenga su propio reparto", () => {
    const cama = (over: object = {}) => gasto("2026-12-15", 100_000, { householdSpread: { count: 5, startCycle: "2026-12" }, ...over });
    const sola = casa([cama()], { reglas: [bolsa] });
    expect(partes(sola, "2027-02")).toEqual([70_000, 50_000]);
    const febrero = houseCycle(sola, "2027-02", ids, "2027-02-10");
    expect(ids.map((id) => memberCuotasMinor(febrero, id, ids))).toEqual([20_000, 0]);
    const doc = sola.movements[0] as Movement & { linkId: string };
    expect(householdPartOfLinked(sola, ids, doc.linkId, "ana", 20_000)).toMatchObject({ mineMinor: 20_000, backMinor: 0, percent: 100 });

    const aMedias = casa([cama({ split: { mode: "even" } })], { reglas: [bolsa] });
    expect(partes(aMedias, "2027-02")).toEqual([60_000, 60_000]);
    // La casa le devuelve a Ana la mitad de enero y febrero, no la de diciembre.
    expect(houseCycle(aMedias, "2027-02", ids, "2027-02-10").members[0]!.owedBackPendingMinor).toBe(20_000);

    const enDeposito = houseCycle(casa([cama({ quotaInDeposit: [{ from: "2027-02", on: true }] })], { reglas: [bolsa] }), "2027-02", ids, "2027-02-10");
    expect(enDeposito.members.map((row) => row.shareMinor)).toEqual([70_000, 50_000]);
    expect(enDeposito.members.map((row) => row.cuotas.map((cuota) => cuota.amountMinor))).toEqual([[20_000], []]);
  });

  it("un gasto anterior fuera del presupuesto no baja el depósito de quien lo pagó", () => {
    const ana = { contributionDay: 20 };
    const deposito = (movements: Movement[], over: object = {}) => houseCycle(casa(movements, { reglas: [bolsa], ana, ...over }), "2027-01", ids, "2027-01-15").members[0]!.toDepositMinor;
    const fuera = (date: string, over: object = {}) => gasto(date, 8_000, { categoryId: "alquiler", ...over });
    const previo = fuera("2027-01-09");
    expect(deposito([previo])).toBe(50_000);
    expect(houseReturnables(casa([previo], { reglas: [bolsa], ana }), "ana", ids, "2027-01-15")).toEqual([]);
    // Con reembolso, tampoco cambia: el reembolso sigue a su gasto.
    expect(deposito([previo, gasto("2027-01-12", 3_000, { categoryId: "alquiler", refundOf: previo.id })])).toBe(50_000);
    // Dentro del presupuesto, después del ingreso o sin nadie nuevo, se descuenta como siempre.
    expect(deposito([gasto("2027-01-09", 8_000)])).toBe(46_000);
    expect(deposito([fuera("2027-01-12")])).toBe(42_000);
    expect(deposito([previo], { rocco: null })).toBe(42_000);
  });

  it("las posiciones siguen sumando lo que hay en la cuenta común", () => {
    const doc = casa([
      gasto("2027-01-05", 30_000), gasto("2027-01-12", 9_999), gasto("2027-01-13", 5_001, { accountId: "comun", paidBy: undefined }),
      { id: "d", kind: "transfer", date: "2027-01-11", createdAt: 1, updatedAt: 1, amountMinor: 20_000, from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" } } as unknown as Movement,
      { id: "t", kind: "transfer", date: "2027-01-05", createdAt: 1, updatedAt: 1, amountMinor: 39_999, from: { kind: "account", id: "ana", profileId: "ana" }, to: { kind: "account", id: "caja" } } as unknown as Movement
    ]);
    const posiciones = householdPositions(doc, ids);
    expect(posiciones.map((row) => row.shareMinor)).toEqual([37_500, 7_500]);
    expect(posiciones.reduce((sum, row) => sum + row.positionMinor, 0)).toBe(accountBalance(doc, "comun") + accountBalance(doc, "caja"));
  });
});
