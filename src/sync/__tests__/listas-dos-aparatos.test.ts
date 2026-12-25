/* Listas y mapas dentro de un registro: dos aparatos sin señal agregan cosas
 * distintas y se conservan las dos. Datos inventados. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import type { ProfileDocument } from "../../data/model";
import { contenidoCompartido } from "../merge";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-22T10:00:00-05:00")); });
afterEach(() => { vi.useRealTimers(); });

const avanzar = () => { vi.setSystemTime(Date.now() + 60_000); };
const doc = (s: FlowStore) => s.getSnapshot().document;
const alquiler = (s: FlowStore) => doc(s).recurringRules.find((rule) => rule.id === "alquiler")!;
const viaje = (s: FlowStore) => doc(s).savingsGoals.find((goal) => goal.id === "viaje")!;

const dosAparatos = () => {
  const a = new FlowStore(new MemoryAdapter());
  a.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 900_000, openingAsOf: "2026-09-01" });
  a.upsertRecurringRule({ id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 150_000, cadence: "monthly", startDate: "2026-11-05", categoryId: doc(a).categories[0]!.id, paymentMethod: "debit", accountId: "bcp", behavior: "fixed" });
  a.upsertGoal({ id: "viaje", name: "Viaje", currency: "PEN", targetAmountMinor: 300_000, targetMode: "fixed", funding: "earmark", backingAccountId: "bcp" });
  a.allocateSavings("viaje", 100_000, "2026-12-01");
  a.addAsset({ name: "Fondo", kind: "inversion", currency: "PEN", valueMinor: 100_000, date: "2026-11-01" });
  avanzar();
  const b = new FlowStore(new MemoryAdapter());
  expect(b.restoreActive({ ...doc(a), profileId: doc(b).profileId })).toBe(true);
  const llevar = (de: FlowStore, hacia: FlowStore) => expect(hacia.mergeRemote({ ...doc(de), profileId: doc(hacia).profileId })).toBe(true);
  const juntar = () => {
    for (let i = 0; i < 2; i += 1) { avanzar(); llevar(a, b); llevar(b, a); }
    expect(contenidoCompartido(doc(a))).toBe(contenidoCompartido({ ...doc(b), profileId: doc(a).profileId }));
  };
  juntar();
  avanzar();
  return { a, b, juntar };
};
const enLosDosOrdenes = (deA: (s: FlowStore) => boolean, deB: (s: FlowStore) => boolean, revisar: (s: FlowStore) => void) => {
  for (const alReves of [false, true]) {
    const { a, b, juntar } = dosAparatos();
    const actos = [() => deA(a), () => deB(b)];
    for (const acto of alReves ? actos.reverse() : actos) { expect(acto()).toBe(true); avanzar(); }
    juntar();
    revisar(a);
  }
};

it("dos meses del alquiler pagados en partes siguen con su saldo pendiente", () => {
  enLosDosOrdenes(
    (s) => s.postRecurrence({ ruleId: "alquiler", date: "2026-11-05", amountMinor: 75_000, partial: true }),
    (s) => s.postRecurrence({ ruleId: "alquiler", date: "2026-12-05", amountMinor: 50_000, partial: true }),
    (s) => expect(alquiler(s).partialDates).toEqual(["2026-11-05", "2026-12-05"]));
});

it("dos fechas omitidas de un fijo se conservan", () => {
  enLosDosOrdenes((s) => s.skipRecurrence({ ruleId: "alquiler", date: "2026-11-05" }), (s) => s.skipRecurrence({ ruleId: "alquiler", date: "2026-12-05" }),
    (s) => expect(alquiler(s).skippedDates).toEqual(["2026-11-05", "2026-12-05"]));
});

it("deshacer una omisión no devuelve la fecha ni quita la del otro aparato", () => {
  const { a, b, juntar } = dosAparatos();
  a.skipRecurrence({ ruleId: "alquiler", date: "2026-11-05" });
  juntar();
  avanzar();
  a.skipRecurrence({ ruleId: "alquiler", date: "2026-12-05" });
  b.skipRecurrence({ ruleId: "alquiler", date: "2027-01-05" });
  avanzar();
  a.undo();
  juntar();
  expect(alquiler(b).skippedDates).toEqual(["2026-11-05", "2027-01-05"]);
});

it("dos valores de una inversión se conservan", () => {
  const valor = (minor: number, date: string) => (s: FlowStore) => s.valueAsset(doc(s).assets[0]!.id, minor, date);
  enLosDosOrdenes(valor(110_000, "2026-12-01"), valor(120_000, "2026-12-20"),
    (s) => expect(doc(s).assets[0]!.valuations.map((one) => one.valueMinor)).toEqual([100_000, 110_000, 120_000]));
});

it("cambiar el nombre de un ahorro no borra lo retirado para la compra", () => {
  enLosDosOrdenes((s) => s.upsertGoal({ ...viaje(s), name: "Viaje a Cusco" }), (s) => s.withdrawSavings("viaje", 20_000, { accountId: "bcp", date: "2026-12-22", purchase: true }),
    (s) => expect(viaje(s)).toMatchObject({ name: "Viaje a Cusco", usedMinor: 20_000 }));
});

it("el tope de dos ciclos de la casa se conserva", () => {
  const tope = (ciclo: string, minor: number) => (s: FlowStore) => {
    const conTope = { ...doc(s), householdAgreements: doc(s).householdAgreements.map((fila) => ({ ...fila, capByCycle: { ...fila.capByCycle, [ciclo]: minor }, updatedAt: Date.now() })) } as ProfileDocument;
    return (s as unknown as { commit(d: ProfileDocument): boolean }).commit(conTope);
  };
  const { a, b, juntar } = dosAparatos();
  (a as unknown as { commit(d: ProfileDocument): boolean }).commit({ ...doc(a), householdAgreements: [{ id: "acuerdo", profileId: doc(a).profileId, sharePercent: 60, updatedAt: Date.now() }] });
  juntar();
  avanzar();
  expect(tope("2026-12", 90_000)(a) && tope("2027-01", 80_000)(b)).toBe(true);
  juntar();
  expect(doc(b).householdAgreements[0]!.capByCycle).toEqual({ "2026-12": 90_000, "2027-01": 80_000 });
});
