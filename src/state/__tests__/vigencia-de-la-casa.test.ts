/* El presupuesto y el porcentaje de la casa cambian desde un ciclo elegido y los
 * anteriores no se mueven (CAS-01 y CAS-05). Ciclo desde el 25, depósito el 30. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { householdAgreementsOf, householdCyclePlan, householdFunding } from "../../data/selectors";
import { parseBackup } from "../../data/schema";
import { conCambios } from "../../sync/camposMarcados";
import type { HouseholdPlanLine } from "../../data/model";

const hoy = (fecha: string) => vi.setSystemTime(new Date(`${fecha}T17:00:00Z`));
beforeEach(() => { vi.useFakeTimers(); hoy("2026-12-26"); });
afterEach(() => { vi.useRealTimers(); });

/* Clave del ciclo por el mes en que termina: el del 25-dic es 2027-01. */
const [DIC, ENE, FEB, MAR, ABR] = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"];

const armar = () => {
  const store = new FlowStore(new MemoryAdapter());
  const ana = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [ana, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  const members = [ana, rocco];
  store.switchProfile(ana);
  store.upsertAccount({ name: "Sueldo", currency: "PEN", openingBalanceMinor: 900_000, openingAsOf: "2026-11-01" } as never);
  const sueldo = store.getSnapshot().document.accounts.find((a) => a.name === "Sueldo")!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: members, openingBalanceMinor: 0, openingAsOf: "2026-11-01" } as never);
  const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
  store.setPreference("startDayOfMonth", 25);
  const [c1, c2] = store.householdCategories(casa);
  store.upsertRecurringRule({ id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 200_000, dueDay: 4, categoryId: c1.id, startDate: "2026-10-04" } as never);
  store.upsertRecurringRule({ id: "mercado", label: "Mercado", type: "expense", amountMinor: 90_000, categoryId: c2.id, startDate: "2026-10-04" } as never);
  const doc = () => store.documentOf(casa)!;
  const linea = (id: string, cycle: string) => householdCyclePlan(doc(), cycle).lines.find((line) => line.ruleId === id);
  const montos = (id: string, ...cycles: string[]) => cycles.map((cycle) => linea(id, cycle)?.plannedMinor);
  const guardar = (id: string, cycle: string, plannedMinor: number, vigencia?: "desde" | "solo", included = true) => {
    const line = linea(id, cycle)!;
    expect(store.setPlanLine({ id: line.lineId, cycle, ruleId: id, label: line.label, categoryId: line.categoryId, plannedMinor, included }, vigencia)).toBe(true);
  };
  const partes = (cycle: string) => householdFunding(doc(), cycle, members).members.map((row) => row.dueMinor);
  return { store, casa, members, ana, rocco, comun, sueldo, doc, linea, montos, guardar, partes, mercado: c2.id };
};

describe("el monto de una partida", () => {
  it("«Desde enero» vale todos los ciclos que siguen y no toca los anteriores", () => {
    const { montos, guardar } = armar();
    guardar("mercado", ENE, 110_000, "desde");
    expect(montos("mercado", DIC, ENE, FEB, MAR, ABR)).toEqual([90_000, 110_000, 110_000, 110_000, 110_000]);
  });

  it("«Solo enero» vuelve después a lo que ya valía", () => {
    const { montos, guardar } = armar();
    guardar("mercado", ENE, 110_000, "desde");
    guardar("mercado", ENE, 130_000, "solo");
    expect(montos("mercado", DIC, ENE, FEB, MAR)).toEqual([90_000, 130_000, 110_000, 110_000]);
    guardar("mercado", FEB, 70_000, "solo");
    expect(montos("mercado", ENE, FEB, MAR)).toEqual([130_000, 70_000, 110_000]);
  });

  it("la vigencia se corrige con el mismo monto, en los dos sentidos", () => {
    const { montos, guardar } = armar();
    guardar("mercado", ENE, 110_000, "desde");
    guardar("mercado", ENE, 110_000, "solo");
    expect(montos("mercado", ENE, FEB, MAR)).toEqual([110_000, 90_000, 90_000]);
    guardar("mercado", ENE, 110_000, "desde");
    expect(montos("mercado", ENE, FEB, MAR)).toEqual([110_000, 110_000, 110_000]);
  });

  it("apagarla vale solo en su ciclo y no decide el monto de los siguientes", () => {
    const { linea, montos, guardar } = armar();
    guardar("mercado", FEB, 90_000, undefined, false);
    expect([ENE, FEB, MAR].map((cycle) => linea("mercado", cycle)!.included)).toEqual([true, false, true]);
    guardar("mercado", ENE, 110_000, "desde");
    expect(montos("mercado", ENE, FEB, MAR)).toEqual([110_000, 110_000, 110_000]);
    expect(linea("mercado", FEB)!.included).toBe(false);
  });

  it("un ciclo cerrado se corrige sin mover los que siguen", () => {
    const { montos, guardar } = armar();
    guardar("mercado", DIC, 150_000, "solo");
    expect(montos("mercado", DIC, ENE, FEB)).toEqual([150_000, 90_000, 90_000]);
  });

  it("lo guardado por una versión anterior sigue: el monto en adelante y lo apagado un ciclo", () => {
    const { store, doc, linea, montos } = armar();
    const vieja = (over: Partial<HouseholdPlanLine>) => ({ id: `v-${over.ruleId}-${over.cycle}`, label: "x", plannedMinor: 0, included: true, updatedAt: 1, ...over }) as HouseholdPlanLine;
    store.replaceActive({ ...doc(), householdPlan: [
      vieja({ cycle: "2026-10", ruleId: "mercado", plannedMinor: 80_000 }),
      vieja({ cycle: DIC, ruleId: "alquiler", plannedMinor: 210_000, included: false })
    ] });
    // Los ciclos anteriores al 25 de diciembre se leen como antes.
    expect(montos("mercado", "2026-10", "2026-11", DIC, ENE, FEB)).toEqual([80_000, 80_000, 90_000, 80_000, 80_000]);
    expect(montos("alquiler", DIC, ENE, FEB)).toEqual([210_000, 210_000, 210_000]);
    expect([DIC, ENE, FEB].map((cycle) => linea("alquiler", cycle)!.included)).toEqual([false, false, true]);
  });
});

describe("retirar una partida", () => {
  it("sale desde el ciclo elegido, los anteriores no cambian y se puede deshacer", () => {
    const { store, linea, guardar, partes } = armar();
    guardar("mercado", ENE, 110_000, "desde");
    const antes = [DIC, ENE].map(partes);
    expect(store.retirePartida({ ruleId: "mercado" }, FEB)).toBe(true);
    expect([DIC, ENE].map(partes)).toEqual(antes);
    expect([ENE, FEB, MAR].map((cycle) => Boolean(linea("mercado", cycle)))).toEqual([true, false, false]);
    store.undo();
    expect(linea("mercado", MAR)?.plannedMinor).toBe(110_000);
  });

  it("también desde el ciclo en curso, y lo que se gaste en su categoría queda como variable", () => {
    const { store, linea, comun, mercado, doc } = armar();
    store.retirePartida({ ruleId: "mercado" }, ENE);
    store.addMovement({ kind: "expense", amountMinor: 5_000, date: "2026-12-26", paymentMethod: "debit", accountId: comun, categoryId: mercado, behavior: "flexible" });
    expect([DIC, ENE].map((cycle) => Boolean(linea("mercado", cycle)))).toEqual([true, false]);
    expect(householdCyclePlan(doc(), ENE).unplanned).toHaveLength(1);
  });

  it("una partida nueva no aparece en los ciclos anteriores, y retirada en el mismo ciclo se va del todo", () => {
    const { store, linea, mercado } = armar();
    store.upsertRecurringRule({ id: "gas", label: "Gas", type: "expense", amountMinor: 5_000, categoryId: mercado, startDate: "2026-12-26" } as never);
    expect([DIC, ENE, FEB].map((cycle) => Boolean(linea("gas", cycle)))).toEqual([false, true, true]);
    expect(store.retirePartida({ ruleId: "gas" }, ENE)).toBe(true);
    expect([DIC, ENE, FEB].map((cycle) => Boolean(linea("gas", cycle)))).toEqual([false, false, false]);
  });
});

describe("el porcentaje de cada persona", () => {
  it("un cambio no toca los ciclos cerrados", () => {
    const { store, ana, rocco, partes } = armar();
    store.setHouseholdAgreement(ana, { sharePercent: 60 }, { restTo: rocco });
    expect([DIC, ENE, FEB].map(partes)).toEqual([[145_000, 145_000], [174_000, 116_000], [174_000, 116_000]]);
  });

  it("si alguien ya depositó, vale desde el siguiente y el total del ciclo cierra", () => {
    const { store, ana, rocco, casa, comun, sueldo, partes } = armar();
    store.setHouseholdAgreement(ana, { sharePercent: 60 }, { restTo: rocco });
    store.switchProfile(ana);
    expect(store.addContribution({ amountMinor: 174_000, date: "2026-12-26", fromAccountId: sueldo, toProfileId: casa, toAccountId: comun })).toBe(true);
    store.switchProfile(casa);
    store.setHouseholdAgreement(ana, { sharePercent: 50 }, { restTo: rocco });
    expect([DIC, ENE, FEB].map(partes)).toEqual([[145_000, 145_000], [174_000, 116_000], [145_000, 145_000]]);
  });

  it("si pasó un día acordado también espera, y elegir el ciclo manda", () => {
    const { store, ana, rocco, partes } = armar();
    for (const id of [ana, rocco]) store.setHouseholdAgreement(id, { contributionDay: 30 });
    hoy("2027-01-02");
    store.setHouseholdAgreement(ana, { sharePercent: 70, contributionDay: 30 }, { restTo: rocco });
    expect([ENE, FEB].map(partes)).toEqual([[145_000, 145_000], [203_000, 87_000]]);
    // Corregir la vigencia con el mismo porcentaje.
    store.setHouseholdAgreement(ana, { sharePercent: 70, contributionDay: 30 }, { restTo: rocco, from: ENE });
    expect([DIC, ENE, FEB].map(partes)).toEqual([[145_000, 145_000], [203_000, 87_000], [203_000, 87_000]]);
    store.setHouseholdAgreement(ana, { sharePercent: 55, contributionDay: 30 }, { restTo: rocco, from: FEB });
    expect([DIC, ENE, FEB].map((cycle) => partes(cycle)[0])).toEqual([145_000, 203_000, 159_500]);
  });

  it("cambiar solo el día no guarda porcentajes, y vaciar el acuerdo conserva los anteriores", () => {
    const { store, ana, rocco, doc, partes } = armar();
    store.setHouseholdAgreement(ana, { contributionDay: 28 });
    expect(doc().householdAgreements.some((row) => row.shareUntil)).toBe(false);
    store.setHouseholdAgreement(ana, { sharePercent: 60 }, { restTo: rocco });
    hoy("2027-02-26");
    store.setHouseholdAgreement(ana, {}, { restTo: rocco });
    expect([DIC, FEB, MAR].map((cycle) => partes(cycle)[0])).toEqual([145_000, 174_000, 145_000]);
    expect(householdAgreementsOf(doc()).some((row) => row.sharePercent != null)).toBe(false);
  });
});

it("los campos nuevos pasan la revisión del respaldo", () => {
  const { store, ana, rocco, guardar, doc } = armar();
  guardar("mercado", ENE, 110_000, "desde");
  guardar("mercado", ENE, 130_000, "solo");
  store.setHouseholdAgreement(ana, { sharePercent: 60 }, { restTo: rocco });
  const parsed = parseBackup({ schema: "flowtracker.local-backup", schemaVersion: 3, data: doc() });
  expect(parsed.ok && parsed.data.householdPlan[0]).toMatchObject({ onlyThisCycle: true, onwardMinor: 110_000 });
  // Un aparato que cambia el monto y su vigencia los lleva juntos.
  const marcada = conCambios(doc().householdPlan[0], { onlyThisCycle: false, onwardMinor: undefined }, 9e12);
  expect(marcada.fieldUpdatedAt).toMatchObject({ plannedMinor: 9e12 });
});
