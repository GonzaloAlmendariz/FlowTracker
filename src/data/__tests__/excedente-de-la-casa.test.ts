import { describe, expect, it } from "vitest";
import { depositAfterExpense, houseCycle, houseReturnables, nextDeposits } from "../houseCycle";
import { addDays, financialMonthKeyOf, financialMonthRange } from "../dates";
import { householdDueInCycle } from "../selectors";
import type { Movement, ProfileDocument } from "../model";

/* DEC-05 (Gonzalo, 2026-12-23): lo que alguien paga por la casa por encima de su
   parte se descuenta de sus próximos depósitos, hasta terminarse. */
const ids = ["ana", "rocco"];
let n = 0;
const base = (date: string) => ({ id: `m${(n += 1)}`, date, createdAt: n, updatedAt: n });
const compra = (date: string, quien: string, amountMinor: number, over: object = {}) => {
  const m = { ...base(date), kind: "expense", amountMinor, categoryId: "hogar", note: `Compra ${n}`, behavior: "flexible", paymentMethod: "debit", accountId: "caja", paidBy: quien, linkId: `l${n}`, ...over };
  return m as unknown as Movement & { linkId: string };
};
const deposito = (date: string, quien: string, amountMinor: number, houseCycle?: string) => ({ ...base(date), kind: "transfer", amountMinor, ...(houseCycle ? { houseCycle } : {}), from: { kind: "account", id: quien, profileId: quien }, to: { kind: "account", id: "comun" } }) as unknown as Movement;
const devolucion = (date: string, quien: string, amountMinor: number, returnOf?: string) => ({ ...base(date), kind: "transfer", amountMinor, returnOf, from: { kind: "account", id: "comun" }, to: { kind: "account", id: quien, profileId: quien } }) as unknown as Movement;

const casa = (movements: Movement[] = [], { startDay = 26, days = [30, 30], share = 60, preferences = {} }: { startDay?: number; days?: number[]; share?: number; preferences?: object } = {}): ProfileDocument => ({
  profileId: "casa", movements, creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], householdPlan: [], categoryRules: [], assets: [], movementComments: [], refundNotices: [],
  categoryGroups: [{ id: "g", name: "Hogar", updatedAt: 1 }],
  categories: [{ id: "hogar", name: "Hogar", groupId: "g", updatedAt: 1 }, { id: "alquiler", name: "Alquiler", groupId: "g", updatedAt: 1 }],
  recurringRules: [{ id: "r", label: "Alquiler", type: "expense", amountMinor: 200_000, cadence: "monthly", dueDay: 5, startDate: "2026-01-01", behavior: "fixed", categoryId: "alquiler", updatedAt: 1 }],
  householdAgreements: ids.map((profileId, i) => ({ id: `a${i}`, profileId, contributionDay: days[i], sharePercent: i ? 100 - share : share, updatedAt: 1 })),
  accounts: [
    { id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", holderProfileIds: ids, colorRole: "savings", iconKey: "bank", updatedAt: 1 },
    { id: "caja", name: "Caja", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", holderProfileIds: ids, colorRole: "other", iconKey: "cash", updatedAt: 1 }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: 1, ...preferences }, meta: { updatedAt: 1, schemaVersion: 3 }
} as unknown as ProfileDocument);

const de = (doc: ProfileDocument, cycle: string, hoy: string, quien = "ana") => houseCycle(doc, cycle, ids, hoy).members.find((row) => row.profileId === quien)!;

describe("el excedente en compras se descuenta de los próximos depósitos", () => {
  // La parte de Ana es S/ 1,200 y paga una refrigeradora de S/ 3,000 antes de depositar.
  const refrigeradora = compra("2026-12-28", "ana", 300_000, { note: "Refrigeradora" });

  it("pasa de un ciclo al otro hasta terminarse", () => {
    const doc = casa([refrigeradora]);
    expect(de(doc, "2027-01", "2027-01-28")).toMatchObject({ carriedMinor: 0, carryOutMinor: 180_000, toDepositMinor: 0 });
    expect(de(doc, "2027-02", "2027-01-28")).toMatchObject({ carriedMinor: 180_000, carryOutMinor: 60_000, toDepositMinor: 0 });
    expect(de(doc, "2027-03", "2027-01-28")).toMatchObject({ carriedMinor: 60_000, carryOutMinor: 0, toDepositMinor: 60_000 });
    expect(de(doc, "2027-02", "2027-01-28", "rocco")).toMatchObject({ carriedMinor: 0, toDepositMinor: 80_000 });
  });

  it("cuenta la compra hecha entre el depósito y el día acordado, también el mismo día", () => {
    const doc = casa([deposito("2026-12-27", "ana", 120_000), compra("2026-12-27", "ana", 5_000), compra("2026-12-29", "ana", 15_000)]);
    expect(de(doc, "2027-02", "2027-01-05")).toMatchObject({ carriedMinor: 20_000, toDepositMinor: 100_000 });
  });

  it("un gasto personal que pasó a la casa después del depósito cuenta desde que entró", () => {
    const antes = compra("2026-12-27", "ana", 5_000);
    const abono = deposito("2026-12-27", "ana", 120_000);
    const pasado = { ...antes, inHouseSince: abono.createdAt + 1 } as Movement;
    expect(de(casa([pasado, abono]), "2027-02", "2027-01-05")).toMatchObject({ carriedMinor: 5_000, toDepositMinor: 115_000 });
  });

  it("un depósito mayor al previsto se queda en la cuenta común", () => {
    const doc = casa([compra("2026-12-27", "ana", 20_000), deposito("2026-12-30", "ana", 110_000)]);
    expect(de(doc, "2027-01", "2027-01-05")).toMatchObject({ overMinor: 10_000, carryOutMinor: 0 });
    expect(de(doc, "2027-02", "2027-01-05").toDepositMinor).toBe(120_000);
  });

  it("no mira los ciclos anteriores al 25 de diciembre de 2026", () => {
    const doc = casa([compra("2026-11-28", "ana", 300_000)]);
    expect(de(doc, "2026-12", "2026-12-20").carryOutMinor).toBe(180_000);
    expect(de(doc, "2027-01", "2026-12-28")).toMatchObject({ carriedMinor: 0, toDepositMinor: 120_000 });
  });

  it("empezar de cero sin contar las compras anteriores tampoco trae su excedente", () => {
    const corte = (forgive?: boolean) => casa([refrigeradora], { preferences: { householdFreshStartOn: "2027-01-26", householdFreshStartForgive: forgive } });
    expect(de(corte(true), "2027-02", "2027-01-28").toDepositMinor).toBe(120_000);
    expect(de(corte(), "2027-02", "2027-01-28").toDepositMinor).toBe(0);
  });

  it("la devolución quita el descuento, y la compra se ofrece sólo por lo que sigue pendiente", () => {
    const antes = casa([refrigeradora]);
    expect(houseReturnables(antes, "ana", ids, "2027-01-10")).toMatchObject([{ linkId: refrigeradora.linkId, amountMinor: 180_000 }]);
    expect(houseReturnables(antes, "ana", ids, "2027-01-28")).toMatchObject([{ linkId: refrigeradora.linkId, amountMinor: 180_000 }]);
    const parte = casa([refrigeradora, devolucion("2027-01-28", "ana", 100_000, refrigeradora.linkId)]);
    expect(houseReturnables(parte, "ana", ids, "2027-01-28")).toMatchObject([{ amountMinor: 80_000 }]);
    const toda = casa([refrigeradora, devolucion("2027-01-28", "ana", 180_000, refrigeradora.linkId)]);
    expect(houseReturnables(toda, "ana", ids, "2027-01-28")).toEqual([]);
    expect(de(toda, "2027-02", "2027-01-28").toDepositMinor).toBe(120_000);
  });

  it("la vista previa del gasto muestra el primer depósito que baja", () => {
    const doc = casa([refrigeradora]);
    expect(nextDeposits(doc, ids, "2027-01-28").find((entry) => entry.row.profileId === "ana")).toMatchObject({ cycle: "2027-03", amountMinor: 60_000 });
    expect(depositAfterExpense(doc, "ana", ids, { amountMinor: 10_000, date: "2027-01-28", categoryId: "hogar" }, "2027-01-28")).toMatchObject({ beforeMinor: 60_000, afterMinor: 50_000 });
  });
});

/* Cada sol cuadra: lo que alguien puso, menos lo que la casa le devolvió, es lo que
   le tocaba más lo que tiene por descontar o por recibir. */
describe("libros al azar", () => {
  it("nada se pierde ni se cuenta dos veces", () => {
    let seed = 7;
    const al = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const entre = (a: number, b: number) => a + Math.floor(al() * (b - a + 1));
    let conExcedente = 0;
    for (let caso = 0; caso < 30; caso += 1) {
      const startDay = entre(25, 28), days = [entre(1, 28), entre(1, 28)], share = entre(35, 65);
      let doc = casa([], { startDay, days, share });
      const suma = (m: Movement) => { doc = { ...doc, movements: [...doc.movements, m] }; };
      const puesto = [0, 0], tocaba = [0, 0], adicional = [0, 0];
      let day = financialMonthRange(financialMonthKeyOf("2026-12-29", startDay), startDay).startDate;
      for (let k = 0; k < 200; k += 1, day = addDays(day, 1)) {
        const cycle = financialMonthKeyOf(day, startDay), range = financialMonthRange(cycle, startDay);
        const i = entre(0, 1);
        if (al() < 0.12) { const minor = al() < 0.15 ? entre(100_000, 400_000) : entre(500, 12_000); suma(compra(day, ids[i]!, minor)); puesto[i]! += minor; }
        if (al() < 0.08) {
          const items = houseReturnables(doc, ids[i]!, ids, day);
          if (items.length) { const item = items[entre(0, items.length - 1)]!; const minor = al() < 0.4 ? Math.ceil(item.amountMinor / 2) : item.amountMinor; suma(devolucion(day, ids[i]!, minor, item.linkId)); puesto[i]! -= minor; }
        }
        ids.forEach((id, j) => {
          const due = householdDueInCycle(cycle, days[j]!, startDay);
          if (day !== due && !(day < due && al() < 0.05)) return;
          const pide = de(doc, cycle, day, id).toDepositMinor;
          if (pide <= 0) return;
          const deMas = al() < 0.3 ? entre(100, 20_000) : 0;
          suma(deposito(day, id, pide + deMas, cycle)); puesto[j]! += pide + deMas; adicional[j]! += deMas;
        });
        if (day !== range.endDate) continue;
        ids.forEach((id, j) => {
          const row = de(doc, cycle, day, id);
          tocaba[j]! += row.shareMinor;
          if (row.carryOutMinor > 0) conExcedente += 1;
          /* Un depósito adicional puede cubrir parte de una compra posterior del
             mismo ciclo: queda entre lo que le tocaba y ese adicional. */
          const resto = puesto[j]! - tocaba[j]! - row.nextCreditMinor - row.carryOutMinor;
          expect(resto, `caso ${caso}, ${id}, ${cycle}`).toBeGreaterThanOrEqual(0);
          expect(resto, `caso ${caso}, ${id}, ${cycle}`).toBeLessThanOrEqual(adicional[j]!);
        });
      }
    }
    expect(conExcedente).toBeGreaterThan(50);
  });
});
