import { describe, expect, it } from "vitest";
import { houseCycle, houseUpcoming } from "../houseCycle";
import { houseAvailable, houseCategories, houseSpendTotal } from "../houseInsight";
import { addMonths, financialMonthKeyOf } from "../dates";
import { profileKey, type ProfileDocument } from "../model";
import { MemoryAdapter } from "../repository";
import { FlowStore } from "../../state/store";
import { emptyDoc } from "./helpers";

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

/* Con su pago o su depósito ya registrado para una fecha por venir, dejaba de
   salir como pendiente y el saldo de hoy tampoco lo tenía. */
describe("lo registrado con fecha por venir", () => {
  it("un pago fijo sigue saliendo de «Disponible» y un depósito sigue entrando, una sola vez", () => {
    const doc = casa();
    const antes = houseUpcoming(doc, ["g", "r"], "2027-01-01");
    const conPago = { ...doc, movements: [...doc.movements, pago("p3", "alq", 100_000, "2027-01-04")] } as ProfileDocument;
    const despues = houseUpcoming(conPago, ["g", "r"], "2027-01-01");
    expect(despues.rows.filter((row) => row.date === "2027-01-04" && row.kind === "pago").map((row) => row.amountMinor)).toEqual([-100_000]);
    expect(despues.closingMinor).toBe(antes.closingMinor);
    expect(houseAvailable(despues)).toEqual(houseAvailable(antes));

    const conDeposito = { ...doc, movements: [...doc.movements, deposito("d3", "g", 74_000, "2026-12-30")] } as ProfileDocument;
    expect(corto(conDeposito).sort()).toEqual(corto(doc).sort());
  });
});

/* La luz del 20 sin registrar salía en la previsión el 24 y desaparecía el 25. */
describe("un pago sin registrar cruza el cierre", () => {
  const sinLuz = (...extra: unknown[]) => { const doc = casa(); doc.movements = [...doc.movements.filter((movement) => movement.id !== "p2"), ...extra as never[]]; return doc; };
  const luz = (doc: ProfileDocument, hoy: string) => houseUpcoming(doc, ["g", "r"], hoy).rows.filter((row) => row.label === "Luz").map((row) => [row.date, row.amountMinor, row.overdueSince]);
  const suelto = (id: string, date: string) => { const { recurringRuleId: _, ...rest } = pago(id, "luz", 8_000, date); return { ...rest, note: "Luz" }; };

  it("sigue pendiente al día siguiente y «Disponible» no sube", () => {
    const doc = sinLuz();
    expect(luz(doc, "2026-12-24")).toEqual([["2026-12-24", -8_000, "2026-12-20"], ["2027-01-20", -8_000, undefined]]);
    expect(luz(doc, "2026-12-25")).toEqual([["2026-12-25", -8_000, "2026-12-20"], ["2027-01-20", -8_000, undefined]]);
    const libre = (hoy: string) => houseAvailable(houseUpcoming(doc, ["g", "r"], hoy)).availableMinor;
    expect(libre("2026-12-25")).toBe(libre("2026-12-24"));
    expect(houseUpcoming(doc, ["g", "r"], "2026-12-25").rows.find((row) => row.overdueSince)).toMatchObject({ partidaKey: "luz", cycle: "2026-12" });
  });
  it.each([["atado al fijo", pago("tarde", "luz", 8_400, "2026-12-26")], ["anotado a mano", suelto("tarde", "2026-12-26")]])("pagado tarde (%s), salda lo vencido y el de enero sigue por salir", (_, tarde) => {
    expect(luz(sinLuz(tarde), "2026-12-27")).toEqual([["2027-01-20", -8_000, undefined]]);
  });
  it("con los dos pagados no sale ninguno; con el de enero vencido, sólo ése", () => {
    const vencidas = (doc: ProfileDocument, hoy: string) => luz(doc, hoy).filter((row) => row[2]);
    const tarde = pago("tarde", "luz", 8_400, "2026-12-26");
    expect(vencidas(sinLuz(tarde, pago("enero", "luz", 8_000, "2027-01-20")), "2027-01-21")).toEqual([]);
    expect(vencidas(sinLuz(tarde), "2027-01-22")).toEqual([["2027-01-22", -8_000, "2027-01-20"]]);
  });
  it("el de enero, sin pagar, también cruza su propio cierre", () => {
    const doc = sinLuz(pago("tarde", "luz", 8_400, "2026-12-26"));
    for (const hoy of ["2027-01-24", "2027-01-25"]) expect(luz(doc, hoy)[0]).toEqual([hoy, -8_000, "2027-01-20"]);
  });
  it("una fecha omitida no se queda con el pago del ciclo siguiente", () => {
    const doc = sinLuz(pago("tarde", "luz", 8_400, "2026-12-26"));
    doc.recurringRules = doc.recurringRules.map((rule) => (rule.id === "luz" ? { ...rule, skippedDates: ["2026-12-20"] } : rule));
    expect(luz(doc, "2026-12-27")).toEqual([]);
  });
  it("el pago del ciclo nuevo no salda el anterior", () => {
    expect(luz(sinLuz(pago("enero", "luz", 8_000, "2027-01-19")), "2027-01-21").filter((row) => row[2])).toEqual([["2027-01-21", -8_000, "2026-12-20"]]);
  });
  it("lo omitido, lo apagado, lo anterior al corte y lo de un ciclo sin registros no vuelven", () => {
    const vencidas = (doc: ProfileDocument) => luz(doc, "2026-12-25").filter((row) => row[2]);
    const omitida = sinLuz();
    omitida.recurringRules = omitida.recurringRules.map((rule) => (rule.id === "luz" ? { ...rule, skippedDates: ["2026-12-20"] } : rule));
    expect(vencidas(omitida)).toEqual([]);
    const corte = sinLuz();
    corte.preferences = { ...corte.preferences, householdFreshStartOn: "2026-12-22" };
    expect(vencidas(corte)).toEqual([]);
    const apagada = sinLuz();
    apagada.householdPlan = [{ id: "l", cycle: "2026-12", ruleId: "luz", label: "Luz", plannedMinor: 8_000, included: false, updatedAt: T }] as never;
    expect(vencidas(apagada)).toEqual([]);
    expect(vencidas(casa({ movements: [] }))).toEqual([]);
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
  it("Movimientos da el mismo total que Ciclo, también el mes en que se compró en cuotas", () => {
    const doc = conCama();
    doc.movements = doc.movements.map((movement) => (movement.id === "cama" ? { ...movement, date: "2026-12-10" } : movement));
    const view = houseCycle(doc, "2026-12", ["g", "r"], HOY);
    // Alquiler y luz, más la primera cuota de la cama: S/ 1,084 + S/ 400, no los S/ 2,000 de la compra.
    expect(houseSpendTotal(doc, view)).toEqual({ totalMinor: 148_400, cuotasMinor: 40_000, currency: "PEN", spreadIds: new Set(["cama"]) });
    expect(houseSpendTotal(doc, view).totalMinor).toBe(view.spentMinor);
  });
  it("no compara contra un ciclo sin registrar ni anterior al corte", () => {
    expect(lee(casa()).reading.previousKey).toBeUndefined();
    // Un ciclo entero tiene también pagados el alquiler y la luz.
    const lleno = (extra = {}) => { const doc = casa(extra); for (const date of ["2026-10-25", "2026-10-31", "2026-11-05", "2026-11-10", "2026-11-15", "2026-11-20", "2026-11-24"]) doc.movements.push(pago(`x${date}`, "otra", 1_000, date) as never); doc.movements.push(pago("alq-nov", "alq", 100_000, "2026-11-04") as never, pago("luz-nov", "luz", 8_000, "2026-11-20") as never); return doc; };
    expect(lee(lleno()).reading).toMatchObject({ previousKey: "2026-11", rows: [{ categoryId: "c", beforeMinor: 114_000 }] });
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

describe("tu parte de la casa en Plan › Próximos", () => {
  it("el ciclo se escoge por su inicio y lo depositado se mira a hoy", () => {
    const adapter = new MemoryAdapter();
    const perfil = (id: string, kind: string, extra = {}) => ({ id, name: id, kind, currency: "PEN", locale: "es-PE", createdAt: T, updatedAt: T, ...extra });
    adapter.write("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "g", profiles: [perfil("g", "personal"), perfil("r", "personal", { remote: true }), perfil("casa", "shared", { linkedProfileIds: ["g", "r"] })] }));
    adapter.write(profileKey("g"), JSON.stringify({ ...emptyDoc({ profileId: "g" }), meta: { updatedAt: T, schemaVersion: 3 } }));
    adapter.write(profileKey("casa"), JSON.stringify(casa()));
    // Le tocaban S/ 740 y ya depositó S/ 700: pasado el día, no se le resta más.
    const [dic] = new FlowStore(adapter).householdShareByCycle("2026-12", 1, "PEN", HOY);
    expect(dic).toMatchObject({ cycle: "2026-12", shareMinor: 74_000, expectedMinor: 70_000 });
  });

  it.each([[25, 30, "2026-12-26"], [25, 30, "2027-01-10"], [1, 30, "2027-01-10"], [25, 20, "2026-12-26"], [25, 25, "2026-12-26"], [25, 1, "2026-12-26"]])("con el ciclo personal del %i y el de la casa del %i, empieza en el de hoy (%s)", (personal, dela, hoy) => {
    const adapter = new MemoryAdapter();
    const perfil = (id: string, kind: string, extra = {}) => ({ id, name: id, kind, currency: "PEN", locale: "es-PE", createdAt: T, updatedAt: T, ...extra });
    adapter.write("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "g", profiles: [perfil("g", "personal"), perfil("casa", "shared", { linkedProfileIds: ["g", "r"] })] }));
    adapter.write(profileKey("g"), JSON.stringify({ ...emptyDoc({ profileId: "g" }), meta: { updatedAt: T, schemaVersion: 3 } }));
    const libro = casa();
    adapter.write(profileKey("casa"), JSON.stringify({ ...libro, preferences: { ...libro.preferences, startDayOfMonth: dela } }));
    const ciclo = financialMonthKeyOf(hoy, personal);
    const rows = new FlowStore(adapter).householdShareByCycle(ciclo, 6, "PEN", hoy);
    expect(rows.map((row) => row.cycle)).toEqual(Array.from({ length: 6 }, (_, i) => addMonths(`${ciclo}-01`, i).slice(0, 7)));
  });
});
