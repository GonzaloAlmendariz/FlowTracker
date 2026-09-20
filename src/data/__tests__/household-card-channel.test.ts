import { describe, expect, it } from "vitest";
import { householdCardChannels } from "../selectors";
import type { ProfileDocument } from "../model";

const now = 1;
const members = ["yo", "renzo"];

const casa = (movements: unknown[]): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], categoryGroups: [], recurringRules: [], householdPlan: [],
  categories: [{ id: "h-alq", name: "Alquiler", colorRole: "housing" as const, iconKey: "housing" as const, updatedAt: now }],
  accounts: [
    { id: "comun", name: "Común", kind: "bank" as const, liquidity: "sueldo" as const, currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "savings" as const, iconKey: "bank" as const, holderProfileIds: members, updatedAt: now },
    { id: "caja", name: "Caja", kind: "cash" as const, liquidity: "caja" as const, currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "other" as const, iconKey: "cash" as const, holderProfileIds: members, updatedAt: now }
  ],
  movements,
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 as const }
} as unknown as ProfileDocument);

const conTarjeta = (id: string, amountMinor: number, label: string, date = "2026-09-10", owner = "yo") => ({
  kind: "expense" as const, id, amountMinor, date, paymentMethod: "debit" as const, accountId: "caja",
  categoryId: "h-alq", behavior: "flexible" as const, paidBy: owner,
  paidWith: { ownerProfileId: owner, label, kind: "card" as const },
  createdAt: now, updatedAt: now
});

const pagoDeLaComun = (id: string, amountMinor: number, label: string, date = "2026-10-05", owner = "yo") => ({
  kind: "transfer" as const, id, amountMinor, date,
  from: { kind: "account" as const, id: "comun" },
  to: { kind: "account" as const, id: owner, profileId: owner },
  paidWith: { ownerProfileId: owner, label, kind: "card" as const },
  createdAt: now, updatedAt: now
});

describe("lo que la casa tiene pendiente en cada tarjeta", () => {
  it("suma lo gastado por ese plástico", () => {
    const channels = householdCardChannels(casa([
      conTarjeta("g1", 24500, "Visa BCP"), conTarjeta("g2", 8900, "Visa BCP")
    ]), members, "2026-09-30");

    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({ label: "Visa BCP", spentMinor: 33400, paidMinor: 0, pendingMinor: 33400 });
  });

  /* El acto que lo cierra: la cuenta común paga esa tarjeta. Nadie le devuelve
     nada a nadie — la casa le paga a un plástico. */
  it("baja a cero cuando la común paga esa tarjeta", () => {
    const channels = householdCardChannels(casa([
      conTarjeta("g1", 24500, "Visa BCP"), pagoDeLaComun("s1", 24500, "Visa BCP")
    ]), members, "2026-10-31");

    expect(channels[0]).toMatchObject({ spentMinor: 24500, paidMinor: 24500, pendingMinor: 0 });
  });

  /* La razón por la que la liquidación tiene que nombrar la tarjeta: sin
     etiqueta, dos plásticos del mismo miembro serían indistinguibles y habría
     que inventar un FIFO para adivinar cuál se pagó. */
  it("dos tarjetas del mismo miembro no se mezclan", () => {
    const channels = householdCardChannels(casa([
      conTarjeta("g1", 24500, "Visa BCP"), conTarjeta("g2", 15000, "Amex"),
      pagoDeLaComun("s1", 24500, "Visa BCP")
    ]), members, "2026-10-31");

    expect(channels.find((c) => c.label === "Visa BCP")?.pendingMinor).toBe(0);
    expect(channels.find((c) => c.label === "Amex")?.pendingMinor).toBe(15000);
  });

  it("acumula entre ciclos: una compra de setiembre se paga en octubre", () => {
    const enSetiembre = householdCardChannels(casa([conTarjeta("g1", 24500, "Visa BCP")]), members, "2026-09-30");
    const enOctubre = householdCardChannels(casa([
      conTarjeta("g1", 24500, "Visa BCP"), pagoDeLaComun("s1", 24500, "Visa BCP")
    ]), members, "2026-10-31");

    expect(enSetiembre[0].pendingMinor).toBe(24500);
    expect(enOctubre[0].pendingMinor).toBe(0);
  });

  /* ADR-0005 mantiene nombrar el medio OPCIONAL: su ausencia es una decisión,
     no un hueco que rellenar adivinando. */
  it("un gasto que no dice con qué se pagó no entra en ningún canal", () => {
    const sinMedio = { kind: "expense" as const, id: "g9", amountMinor: 5000, date: "2026-09-10",
      paymentMethod: "debit" as const, accountId: "caja", categoryId: "h-alq", behavior: "flexible" as const,
      paidBy: "yo", createdAt: now, updatedAt: now };
    expect(householdCardChannels(casa([sinMedio]), members, "2026-09-30")).toEqual([]);
  });

  it("no cuenta el plástico de alguien que ya no es de la casa", () => {
    const channels = householdCardChannels(casa([conTarjeta("g1", 24500, "Visa", "2026-09-10", "ajeno")]), members, "2026-09-30");
    expect(channels).toEqual([]);
  });

  it("una devolución baja lo pendiente de ese plástico", () => {
    const devolucion = { ...conTarjeta("g2", 5000, "Visa BCP"), refundOf: "g1" };
    const channels = householdCardChannels(casa([conTarjeta("g1", 24500, "Visa BCP"), devolucion]), members, "2026-09-30");
    expect(channels[0].pendingMinor).toBe(19500);
  });
});
