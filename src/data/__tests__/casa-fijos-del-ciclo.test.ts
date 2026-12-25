import { describe, expect, it } from "vitest";
import { houseCycle, houseUpcoming } from "../houseCycle";
import type { ProfileDocument } from "../model";
import { householdCyclePlan } from "../selectors";

/* El presupuesto de la casa pedía todos los fijos en todos los ciclos: el seguro
 * anual entero cada mes, y el contrato que ya había terminado. */
const T = 1;
const regla = (id: string, amountMinor: number, extra = {}) => ({ id, label: id, type: "expense", amountMinor, cadence: "monthly", categoryId: `c-${id}`, accountId: "comun", paymentMethod: "debit", behavior: "fixed", fixedPayment: true, startDate: "2026-10-25", updatedAt: T, ...extra });
const pago = (rule: string, amountMinor: number, date: string) => ({ id: `${rule}-${date}`, kind: "expense", amountMinor, date, paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: `c-${rule}`, recurringRuleId: rule, createdAt: T, updatedAt: T });
const casa = (movements: unknown[] = [], householdPlan: unknown[] = []) => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categoryGroups: [],
  accounts: [{ id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 20_000, openingAsOf: "2026-10-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["g", "r"], updatedAt: T }],
  categories: ["alquiler", "seguro", "curso", "limpieza", "gimnasio"].map((id) => ({ id: `c-${id}`, name: id, kind: "expense", colorRole: "housing", iconKey: "housing", updatedAt: T })),
  recurringRules: [
    regla("alquiler", 100_000, { dueDay: 4 }),
    regla("seguro", 120_000, { cadence: "yearly", startDate: "2026-03-10" }),
    regla("curso", 30_000, { dueDay: 4, endDate: "2026-12-31" }),
    regla("limpieza", 5_000, { cadence: "weekly", startDate: "2026-12-01" }),
    regla("gimnasio", 9_000, { dueDay: 10, startDate: "2027-02-01" })
  ],
  householdAgreements: [{ id: "a1", profileId: "g", contributionDay: 30, updatedAt: T }, { id: "a2", profileId: "r", contributionDay: 30, updatedAt: T }],
  householdPlan, movements, preferences: { startDayOfMonth: 25, motion: true, compact: false, updatedAt: T }, meta: { updatedAt: T, schemaVersion: 3 }
}) as unknown as ProfileDocument;
const pedido = (doc: ProfileDocument, cycle: string) => Object.fromEntries(householdCyclePlan(doc, cycle).lines.filter((line) => line.included).map((line) => [line.label, line.plannedMinor]));

describe("los fijos de la casa cuentan en el ciclo en que caen", () => {
  it("el anual en su mes, el terminado hasta su fecha, el semanal por semana y el que empieza después, después", () => {
    expect(pedido(casa(), "2026-12")).toEqual({ alquiler: 100_000, curso: 30_000, limpieza: 20_000 });
    expect(pedido(casa(), "2027-01")).toEqual({ alquiler: 100_000, limpieza: 20_000 });
    expect(pedido(casa(), "2027-02")).toEqual({ alquiler: 100_000, limpieza: 25_000, gimnasio: 9_000 });
    expect(pedido(casa(), "2027-03")).toEqual({ alquiler: 100_000, limpieza: 20_000, gimnasio: 9_000, seguro: 120_000 });
  });

  it("uno anotado después de su día se pide desde el siguiente; con su pago registrado o encendido, en éste", () => {
    const con = (movements: unknown[] = [], plan: unknown[] = []) => { const doc = casa(movements, plan); return { ...doc, recurringRules: [regla("alquiler", 100_000, { dueDay: 5, startDate: "2026-12-22" })] } as unknown as ProfileDocument; };
    expect(pedido(con(), "2026-12")).toEqual({});
    expect(pedido(con(), "2027-01")).toEqual({ alquiler: 100_000 });
    expect(houseUpcoming(con(), ["g", "r"], "2026-12-22").rows.filter((row) => row.kind === "pago").map((row) => row.date)).toEqual(["2027-01-05"]);
    expect(pedido(con([pago("alquiler", 100_000, "2026-12-05")]), "2026-12")).toEqual({ alquiler: 100_000 });
    expect(pedido(con([], [{ id: "l1", cycle: "2026-12", ruleId: "alquiler", label: "alquiler", plannedMinor: 100_000, included: true, updatedAt: T }]), "2026-12")).toEqual({ alquiler: 100_000 });
  });

  it("el depósito de cada quien baja con ellos y el anual sale en su fecha", () => {
    expect(houseCycle(casa(), "2027-01", ["g", "r"], "2026-12-26").members.map((row) => row.shareMinor)).toEqual([60_000, 60_000]);
    const rows = houseUpcoming(casa(), ["g", "r"], "2027-02-26").rows;
    expect(rows.find((row) => row.label === "seguro")).toMatchObject({ date: "2027-03-10", amountMinor: -120_000 });
  });

  it("el terminado y el que no empieza no aparecen; el anual queda apagado y se puede encender", () => {
    const lineas = householdCyclePlan(casa(), "2027-01").lines;
    expect(lineas.map((line) => [line.label, line.included])).toEqual([["alquiler", true], ["seguro", false], ["limpieza", true]]);
    const encendido = casa([], [{ id: "l1", cycle: "2027-01", ruleId: "seguro", label: "seguro", plannedMinor: 120_000, included: true, updatedAt: T }]);
    expect(pedido(encendido, "2027-01").seguro).toBe(120_000);
    expect(pedido(encendido, "2027-02").seguro).toBeUndefined();
  });

  it("el semanal sigue a las semanas de cada ciclo, salvo que se haya decidido otro monto", () => {
    const decidido = (plannedMinor: number) => casa([], [{ id: "l1", cycle: "2027-01", ruleId: "limpieza", label: "limpieza", plannedMinor, included: true, onlyThisCycle: false, updatedAt: T }]);
    const montos = (doc: ProfileDocument) => ["2027-01", "2027-02", "2027-03"].map((cycle) => pedido(doc, cycle).limpieza);
    expect(montos(decidido(20_000))).toEqual([20_000, 25_000, 20_000]);
    expect(montos(decidido(18_000))).toEqual([18_000, 18_000, 18_000]);
  });

  it("un pago registrado fuera de su ciclo sigue en su partida, y la semana pagada no salda las demás", () => {
    const doc = casa([pago("seguro", 118_000, "2027-02-20"), pago("curso", 30_000, "2027-01-03"), pago("limpieza", 5_000, "2027-01-28")]);
    const de = (cycle: string, label: string) => houseCycle(doc, cycle, ["g", "r"], "2027-02-22").partidas.find((partida) => partida.label === label)!;
    expect(de("2027-02", "seguro")).toMatchObject({ included: true, paid: true, spentMinor: 118_000 });
    expect(de("2027-01", "curso")).toMatchObject({ included: true, paid: true });
    expect(de("2027-02", "limpieza")).toMatchObject({ spentMinor: 5_000, remainingMinor: 20_000 });
  });
});

describe("dos recibos parecidos en la misma subcategoría", () => {
  const servicios = { categoryId: "c-servicios", dueDay: 10 };
  const recibos = (movements: unknown[]) => ({ ...casa(movements), recurringRules: [regla("Luz", 8_000, servicios), regla("Agua", 7_500, servicios)] }) as unknown as ProfileDocument;
  const pagados = (doc: ProfileDocument) => houseCycle(doc, "2027-01", ["g", "r"], "2027-01-12").partidas.filter((partida) => partida.paid).map((partida) => partida.label);

  it("el pago registrado desde un fijo es de ese fijo", () => {
    const doc = recibos([{ ...pago("Agua", 7_500, "2027-01-09"), categoryId: "c-servicios" }]);
    expect(pagados(doc)).toEqual(["Agua"]);
    expect(houseUpcoming(doc, ["g", "r"], "2027-01-12").rows.filter((row) => row.kind === "pago" && row.date === "2027-01-12").map((row) => row.label)).toEqual(["Luz"]);
  });

  it("el registrado a mano es del que nombra, y sin nombre sigue siendo del primero que se parece", () => {
    const aMano = (note?: string) => recibos([{ ...pago("x", 7_500, "2027-01-09"), recurringRuleId: undefined, categoryId: "c-servicios", note }]);
    expect(pagados(aMano("Agua de enero"))).toEqual(["Agua"]);
    expect(pagados(aMano())).toHaveLength(1);
  });
});
