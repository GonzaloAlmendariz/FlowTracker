import { describe, expect, it } from "vitest";
import { houseCycle, houseUpcoming } from "../houseCycle";
import { houseAvailable, houseCategories } from "../houseInsight";
import type { ProfileDocument } from "../model";

/* Un día antes del cierre la casa no enseñaba nada por delante (Gonzalo,
   2026-12-23). Ciclo del 25: el depósito es el 30 y los pagos caen después. */
const T = 1;
const regla = (id: string, label: string, amountMinor: number, dueDay?: number, extra = {}) => ({ id, label, type: "expense", amountMinor, cadence: "monthly", categoryId: "c", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: "2026-10-25", ...(dueDay ? { dueDay } : {}), updatedAt: T, ...extra });
const deposito = (id: string, quien: string, amountMinor: number, date: string) => ({ id, kind: "transfer", amountMinor, date, from: { kind: "account", id: quien, profileId: quien }, to: { kind: "account", id: "comun" }, createdAt: T, updatedAt: T });
const pago = (id: string, rule: string, amountMinor: number, date: string) => ({ id, kind: "expense", amountMinor, date, paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "c", recurringRuleId: rule, createdAt: T, updatedAt: T });
const casa = (extra: Record<string, unknown> = {}) => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categoryGroups: [],
  accounts: [
    { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 20_000, openingAsOf: "2026-10-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["g", "r"], updatedAt: T },
    { id: "caja", name: "Caja", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-10-01", colorRole: "other", iconKey: "cash", updatedAt: T }],
  categories: [{ id: "c", name: "Vivienda", kind: "expense", colorRole: "housing", iconKey: "housing", updatedAt: T }],
  recurringRules: [regla("alq", "Alquiler", 100_000, 4), regla("luz", "Luz", 8_000, 20, { amountVaries: true }), regla("com", "Comida", 40_000, undefined, { behavior: "flexible" })],
  householdAgreements: [{ id: "a1", profileId: "g", contributionDay: 30, updatedAt: T }, { id: "a2", profileId: "r", contributionDay: 30, updatedAt: T }],
  movements: [deposito("d1", "g", 70_000, "2026-11-30"), deposito("d2", "r", 74_000, "2026-11-30"), pago("p1", "alq", 100_000, "2026-12-04"), pago("p2", "luz", 8_400, "2026-12-20")],
  preferences: { startDayOfMonth: 25, motion: true, compact: false, updatedAt: T }, meta: { updatedAt: T, schemaVersion: 3 }, ...extra
}) as unknown as ProfileDocument;
const HOY = "2026-12-23";
const corto = (doc: ProfileDocument, hoy = HOY) => houseUpcoming(doc, ["g", "r"], hoy).rows.map((row) => [row.date, row.kind, row.profileId ?? row.label, row.amountMinor]);

describe("los próximos días de la casa cruzan el cierre", () => {
  it("un día antes del cierre anuncia el depósito y los pagos del ciclo que abre, por fecha", () => {
    expect(corto(casa())).toEqual([
      ["2026-12-30", "deposito", "g", 74_000],
      ["2026-12-30", "deposito", "r", 74_000],
      ["2027-01-04", "pago", "Alquiler", -100_000],
      ["2027-01-20", "pago", "Luz", -8_000]
    ]);
  });

  it("saldo de hoy + filas = saldo final, sin repartir la comida por día", () => {
    const view = houseUpcoming(casa(), ["g", "r"], HOY);
    expect(view.openingMinor).toBe(houseCycle(casa(), "2026-12", ["g", "r"], HOY).commonBalanceMinor);
    expect(view.closingMinor).toBe(view.openingMinor + view.rows.reduce((sum, row) => sum + row.amountMinor, 0));
    expect(view.rows.some((row) => row.label === "Comida")).toBe(false);
  });

  it("un pago con su día vencido entra hoy y dice desde cuándo; lo ya pagado no se repite", () => {
    const doc = casa();
    doc.movements = doc.movements.filter((movement) => movement.id !== "p2");
    const [primera] = houseUpcoming(doc, ["g", "r"], HOY).rows;
    expect(primera).toMatchObject({ date: HOY, label: "Luz", amountMinor: -8_000, overdueSince: "2026-12-20" });
  });

  it("un depósito ya hecho para el ciclo que abre no se vuelve a anunciar", () => {
    const doc = casa();
    doc.movements.push({ ...deposito("d3", "r", 74_000, "2026-12-23"), houseCycle: "2027-01" } as never);
    const quien = corto(doc).filter(([, kind]) => kind === "deposito").map((row) => row[2]);
    expect(quien).toEqual(["g"]);
  });
});

describe("aportar menos de lo previsto no se anuncia como falta", () => {
  const falta = (doc: ProfileDocument, hoy: string) => houseCycle(doc, "2026-12", ["g", "r"], hoy).members.map((row) => [row.profileId, row.toDepositMinor, row.pendingMinor]);
  it("pasado el día, con un depósito hecho, no queda nada pendiente", () => {
    expect(falta(casa(), HOY)).toEqual([["g", 4_000, 0], ["r", 0, 0]]);
  });
  it("antes del día, o sin ningún depósito, sí", () => {
    expect(falta(casa({ movements: [] }), "2026-11-28")).toEqual([["g", 74_000, 74_000], ["r", 74_000, 74_000]]);
    expect(falta(casa({ movements: [] }), HOY)).toEqual([["g", 74_000, 74_000], ["r", 74_000, 74_000]]);
  });
});

/* Una cama en cinco cuotas de S/ 400, mitad y mitad, pagada con la tarjeta de G. */
const cama = { id: "cama", kind: "expense", amountMinor: 200_000, date: "2026-11-10", note: "Cama", paymentMethod: "debit", behavior: "fixed", accountId: "caja", paidBy: "g", categoryId: "c", householdSpread: { count: 5, startCycle: "2026-12" }, split: { mode: "even" }, createdAt: T, updatedAt: T };
const conCama = (extra: Record<string, unknown> = {}) => { const doc = casa(extra); doc.movements.push({ ...cama } as never); return doc; };

describe("el aporte a la casa y las cuotas se leen por separado", () => {
  const filas = (doc: ProfileDocument, hoy = HOY) => houseCycle(doc, "2026-12", ["g", "r"], hoy).members;
  it("quien paga con su tarjeta la pone directo; el otro, dentro de su depósito", () => {
    const [g, r] = filas(conCama());
    expect(g.cuotas).toMatchObject([{ label: "Cama", amountMinor: 20_000, putMinor: 20_000, index: 1, count: 5, via: "directo" }]);
    expect(r.cuotas).toMatchObject([{ amountMinor: 20_000, putMinor: 20_000, via: "deposito" }]);
    expect([g.aporteMinor, r.aporteMinor]).toEqual([70_000, 54_000]);
  });
  it("las tres partes suman lo puesto", () => {
    for (const row of filas(conCama())) {
      expect(row.aporteMinor + row.cuotasPutMinor + row.gastosMinor).toBe(row.depositedMinor + row.advancedMinor - row.returnedMinor);
    }
  });
  it("sin depósito, la cuota que va en el depósito todavía no está puesta", () => {
    const doc = conCama();
    doc.movements = doc.movements.filter((movement) => movement.id !== "d2");
    expect(filas(doc)[1]).toMatchObject({ aporteMinor: 0, cuotasPutMinor: 0, cuotas: [{ amountMinor: 20_000, putMinor: 0 }] });
  });
});

describe("lo disponible de la cuenta común", () => {
  it("descuenta sólo lo que sale antes del próximo depósito", () => {
    const doc = conCama();
    doc.movements = doc.movements.filter((movement) => movement.id !== "p2");
    const upcoming = houseUpcoming(doc, ["g", "r"], HOY);
    expect(houseAvailable(upcoming)).toEqual({ balanceMinor: upcoming.openingMinor, paymentsMinor: 8_000, returnsMinor: 20_000, availableMinor: upcoming.openingMinor - 28_000, nextDepositOn: "2026-12-30" });
  });
});

describe("gasto de la casa por categoría", () => {
  const lee = (doc: ProfileDocument) => { const view = houseCycle(doc, "2026-12", ["g", "r"], HOY); return { view, reading: houseCategories(doc, view) }; };
  it("suma lo mismo que el gasto del ciclo, con la cuota y no con la compra entera", () => {
    const { view, reading } = lee(conCama());
    expect(reading.totalMinor).toBe(view.spentMinor);
  });
  it("no compara contra un ciclo sin registrar ni anterior al corte", () => {
    expect(lee(casa()).reading.previousKey).toBeUndefined();
    const lleno = (extra = {}) => { const doc = casa(extra); for (const date of ["2026-10-25", "2026-10-31", "2026-11-05", "2026-11-10", "2026-11-15", "2026-11-20", "2026-11-24"]) doc.movements.push(pago(`x${date}`, "otra", 1_000, date) as never); return doc; };
    expect(lee(lleno()).reading).toMatchObject({ previousKey: "2026-11", rows: [{ categoryId: "c", beforeMinor: 6_000 }] });
    const base = casa().preferences;
    expect(lee(lleno({ preferences: { ...base, householdFreshStartOn: "2026-11-30" } })).reading.previousKey).toBeUndefined();
  });
});

describe("tu parte de la cuota, dentro de tu depósito desde enero", () => {
  const conDeposito = () => { const doc = conCama(); Object.assign(doc.movements.at(-1)!, { quotaInDeposit: [{ from: "2027-01", on: true }] }); return doc; };
  const g = (doc: ProfileDocument, cycle: string) => houseCycle(doc, cycle, ["g", "r"], HOY).members[0];
  it("no cambia el ciclo que ya se depositó", () => {
    expect({ ...g(conDeposito(), "2026-12"), ownInDeposit: false }).toEqual(g(conCama(), "2026-12"));
  });
  it("desde enero el depósito sube por su mitad y la casa devuelve la cuota entera: su gasto es el mismo", () => {
    const [antes, ahora] = [g(conCama(), "2027-01"), g(conDeposito(), "2027-01")];
    expect(ahora.toDepositMinor - antes.toDepositMinor).toBe(20_000);
    expect([antes.owedBackMinor, ahora.owedBackMinor]).toEqual([20_000, 40_000]);
    expect(ahora.toDepositMinor - ahora.owedBackMinor).toBe(antes.toDepositMinor - antes.owedBackMinor);
    expect(ahora.cuotas).toMatchObject([{ via: "deposito", amountMinor: 20_000 }]);
  });
  it("sin reparto propio, cada quien pone su parte del acuerdo y la devolución espera también a quien pagó", () => {
    const doc = conDeposito();
    delete (doc.movements.at(-1) as { split?: unknown }).split;
    doc.householdAgreements = doc.householdAgreements!.map((entry) => ({ ...entry, contributionDay: entry.profileId === "g" ? 30 : 27 }));
    const rows = houseCycle(doc, "2027-01", ["g", "r"], HOY).members;
    expect(rows.map((row) => row.cuotas.map((cuota) => [cuota.via, cuota.amountMinor]))).toEqual([[["deposito", 20_000]], [["deposito", 20_000]]]);
    expect(corto(doc).filter(([, kind]) => kind === "devolucion")).toEqual([["2026-12-30", "devolucion", "g", -40_000]]);
  });
  it("la cuenta común termina igual: entra más y sale más", () => {
    const cierre = (doc: ProfileDocument) => houseUpcoming(doc, ["g", "r"], HOY).closingMinor;
    expect(cierre(conDeposito())).toBe(cierre(conCama()));
  });
});
