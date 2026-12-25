/* Juntas (ADR-0017): una junta inventada de 8 cuotas de S/ 150, los días 15 y 30,
 * con el turno en la quinta y la cuota del 28 de febrero sin pagar. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { startedOver } from "../startOver";
import { MemoryAdapter } from "../../data/repository";
import { juntaBalance, juntaDates, juntaReading } from "../../data/juntas";
import type { Junta, ProfileDocument } from "../../data/model";
import { debtReading, upcomingPayments } from "../../data/readings";
import { isValidDocumentShape } from "../../data/schema";
import { accountBalance, convertDocumentTo, knownCashForecast, monthlyCardFlow, netWorthByCurrency, netWorthCompositionTrend, totals } from "../../data/selectors";
import { upcomingCycles } from "../../data/upcomingCycles";
import { validateDocumentIntegrity } from "../../data/validate";
import { buildReminders } from "../../lib/reminders";
import { mergeDocuments } from "../../sync/merge";
import { netWorthParts } from "../views";

const FECHAS = juntaDates([15, 30], "2027-01-15", "2027-04-30");
const en = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00-05:00`));
const nueva = (over: Partial<Junta> = {}) => ({ id: "j", name: "Junta de Rocco", currency: "PEN", quotaMinor: 15_000, dates: FECHAS, turnOn: "2027-03-15", ...over });

const abrir = (over: Partial<Junta> = {}) => {
  en("2027-01-10");
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 200_000, openingAsOf: "2027-01-01" });
  expect(s.upsertJunta(nueva(over))).toBe(true);
  const doc = () => s.getSnapshot().document;
  const motivo = () => s.getSnapshot().notice?.message;
  const pagar = (due: string, on = due, amountMinor = 15_000) => { en(on); return s.payJunta({ juntaId: "j", due, amountMinor, date: on, accountId: "bcp" }); };
  const pozo = (on: string, input: { receivedMinor: number; feeMinor?: number; deducts?: string[] }) => { en(on); return s.receiveJuntaPot({ juntaId: "j", accountId: "bcp", date: on, categoryId: doc().categories[0]!.id, ...input }); };
  return { s, doc, motivo, pagar, pozo, leer: (on: string) => juntaReading(doc(), "j", on)! };
};
const reservado = (doc: ProfileDocument, on: string, days = 10) => knownCashForecast(doc, on, days).events.filter((event) => event.id.startsWith("junta:")).map((event) => [event.label, event.date, event.amountMinor]);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("fechas de una junta", () => {
  it("el 30 de febrero es el último día del mes", () => {
    expect(FECHAS).toEqual(["2027-01-15", "2027-01-30", "2027-02-15", "2027-02-28", "2027-03-15", "2027-03-30", "2027-04-15", "2027-04-30"]);
  });
  it("un solo día al mes, desde y hasta fechas que no son de pago", () => {
    expect(juntaDates([30], "2027-01-31", "2027-04-01")).toEqual(["2027-02-28", "2027-03-30"]);
  });
});

describe("una junta de principio a fin", () => {
  it("cambia de lado al recibir el pozo y termina en cero", () => {
    const { s, doc, pagar, pozo, leer } = abrir();
    const gastoAntes = totals(doc(), "2027-03").expenseAccrualMinor.PEN ?? 0;
    for (const due of FECHAS.slice(0, 3)) expect(pagar(due)).toBe(true);

    // Antes del turno: a favor, y la cuota pendiente se reserva.
    en("2027-03-10");
    expect(leer("2027-03-10")).toMatchObject({ balanceMinor: 45_000, coveredCount: 3, potMinor: 120_000, expectedMinor: 105_000, status: "turno", potLate: false });
    expect(leer("2027-03-10").cuotas.map((cuota) => cuota.state)).toEqual(["pagada", "pagada", "pagada", "pendiente", "por-venir", "por-venir", "por-venir", "por-venir"]);
    expect(reservado(doc(), "2027-03-10")).toEqual([["Cuota 4 de Junta de Rocco", "2027-03-10", 15_000]]);
    expect(netWorthByCurrency(doc(), "2027-03-10").PEN).toBe(200_000);
    expect(netWorthParts(doc(), "PEN", "2027-03-10").find((part) => part.key === "junta-favor")?.minor).toBe(45_000);
    expect(debtReading(doc(), "2027-03-10")).toMatchObject({ juntas: 0, byCurrency: [] });

    // Pasó el turno: el pozo no suma y la cuota del turno no se pide.
    en("2027-03-18");
    expect(leer("2027-03-18")).toMatchObject({ status: "por-recibir", potLate: true, expectedMinor: 105_000, balanceMinor: 45_000 });
    expect(reservado(doc(), "2027-03-18")).toHaveLength(1);
    expect(knownCashForecast(doc(), "2027-03-18", 10).events.some((event) => event.kind === "income")).toBe(false);

    // Llega con dos cuotas descontadas.
    expect(pozo("2027-03-22", { receivedMinor: 90_000, deducts: ["2027-02-28", "2027-03-15"] })).toBe(true);
    expect(accountBalance(doc(), "bcp", "2027-03-22")).toBe(245_000);
    expect(leer("2027-03-22")).toMatchObject({ balanceMinor: -45_000, coveredCount: 5, potDone: true, status: "recibida", expectedMinor: 0, receivedOn: "2027-03-22" });
    expect(leer("2027-03-22").cuotas.slice(3, 5).map((cuota) => cuota.state)).toEqual(["descontada", "descontada"]);
    expect(reservado(doc(), "2027-03-22", 7)).toEqual([]);
    expect(netWorthByCurrency(doc(), "2027-03-22").PEN).toBe(200_000);
    expect(debtReading(doc(), "2027-03-22")).toMatchObject({ juntas: 1, byCurrency: [{ currency: "PEN", juntasMinor: 45_000, totalMinor: 45_000 }] });
    expect(totals(doc(), "2027-03")).toMatchObject({ incomeMinor: {} });
    expect(totals(doc(), "2027-03").expenseAccrualMinor.PEN ?? 0).toBe(gastoAntes);
    expect(monthlyCardFlow(doc(), "2027-03", 1, "PEN", "2027-03-22")[0]).toMatchObject({ totalDebtMinor: 45_000, juntaDebtMinor: 45_000, paymentsMinor: 0 });
    const punto = netWorthCompositionTrend(doc(), "2027-03", 1, "PEN", "2027-03-22")[0]!;
    expect(punto).toMatchObject({ debtMinor: 45_000, netWorthMinor: 200_000 });

    // Se retira solo en cero.
    expect(s.removeJunta("j")).toBe(false);
    for (const due of FECHAS.slice(5)) expect(pagar(due)).toBe(true);
    expect(leer("2027-04-30")).toMatchObject({ balanceMinor: 0, coveredCount: 8, status: "completa" });
    expect(leer("2027-04-30").nextDue).toBeUndefined();
    expect(accountBalance(doc(), "bcp")).toBe(200_000);
    expect(validateDocumentIntegrity(doc())).toMatchObject({ errors: [] });
    expect(isValidDocumentShape(JSON.parse(JSON.stringify(doc())))).toBe(true);
    expect(s.removeJunta("j")).toBe(true);
    expect(netWorthByCurrency(doc()).PEN).toBe(200_000);
  });

  it("se ve en Próximos, en los ciclos y en los avisos", () => {
    const { doc, pagar } = abrir();
    pagar(FECHAS[0]!); pagar(FECHAS[1]!); pagar(FECHAS[2]!);
    en("2027-03-29");
    // El turno pasó sin el pozo: la cuota 5 no se pide.
    expect(upcomingPayments(doc(), "2027-03-29", 14).map((payment) => [payment.kind, payment.date, payment.overdue])).toEqual([["junta", "2027-02-28", false], ["junta", "2027-03-30", false]]);
    const [marzo, abril] = upcomingCycles(doc(), { salaryRules: [], from: "2027-03-29", count: 2, today: "2027-03-29" });
    expect([marzo!.fixedMinor, abril!.fixedMinor]).toEqual([30_000, 30_000]);
    const avisos = buildReminders(doc(), "2027-03-29").filter((one) => one.id.startsWith("junta:"));
    expect(avisos.map((one) => one.title)).toEqual(["Cuota 6 de Junta de Rocco: programado para mañana"]);
  });
});

describe("casos de una junta", () => {
  it("el turno por definir pide todas las cuotas y espera el pozo sin fecha", () => {
    const { doc, leer } = abrir({ turnOn: undefined });
    expect(leer("2027-03-18")).toMatchObject({ potLate: false, status: "turno", expectedMinor: 105_000 });
    expect(reservado(doc(), "2027-01-10")).toHaveLength(1);
  });

  it("con pago aparte, la cuota del turno se pide y el pozo llega completo", () => {
    const { doc, leer } = abrir({ turnPaid: "aparte" });
    expect(leer("2027-03-15").expectedMinor).toBe(120_000);
    expect(reservado(doc(), "2027-03-14", 1).at(-1)).toEqual(["Cuota 5 de Junta de Rocco", "2027-03-15", 15_000]);
  });

  it("una cuota en partes no acepta más de lo que falta ni un segundo pago completo", () => {
    const { doc, pagar, leer, motivo } = abrir();
    expect(pagar(FECHAS[0]!, FECHAS[0]!, 10_000)).toBe(true);
    expect(leer(FECHAS[0]!).cuotas[0]).toMatchObject({ pendingMinor: 5_000, paidMinor: 10_000 });
    expect(pagar(FECHAS[0]!)).toBe(false);
    expect(motivo()).toMatch(/50\.00/);
    expect(pagar(FECHAS[0]!, FECHAS[0]!, 5_000)).toBe(true);
    expect(pagar(FECHAS[0]!)).toBe(false);
    expect(motivo()).toContain("ya está pagada");
    expect(juntaBalance(doc(), "j")).toBe(15_000);
  });

  it("eliminar un pago parcial de una cuota descontada la deja otra vez pendiente", () => {
    const { s, doc, pagar, pozo, leer } = abrir();
    const cuota = FECHAS[4]!;
    for (const due of FECHAS.slice(0, 4)) pagar(due);
    pagar(cuota, cuota, 6_000);
    expect(pozo("2027-03-16", { receivedMinor: 111_000, deducts: [cuota] })).toBe(true);
    expect(leer("2027-03-16").cuotas[4]).toMatchObject({ state: "descontada", paidMinor: 6_000, deductedMinor: 9_000, pendingMinor: 0 });
    const usd = convertDocumentTo({ ...doc(), preferences: { ...doc().preferences, manualFxRate: { base: "PEN", rates: { USD: 4 }, asOf: "2027-01-10" } } }, "USD")!;
    expect(juntaReading(usd, "j", "2027-03-16")!.cuotas[4]).toMatchObject({ deductedMinor: 2_250, pendingMinor: 0 });

    const pago = doc().movements.find((m) => m.kind === "transfer" && m.juntaDue === cuota)!;
    expect(s.removeMovement(pago.id)).toBe(true);
    const reading = leer("2027-03-16");
    expect(reading.cuotas[4]).toMatchObject({ state: "pendiente", deductedMinor: 9_000, pendingMinor: 6_000 });
    expect(reading).toMatchObject({ balanceMinor: -51_000, potLeftMinor: 0 });
    // Lo que se debe es justo lo que se pide.
    expect(reading.cuotas.reduce((sum, one) => sum + one.pendingMinor, 0)).toBe(51_000);
    const id = (prefix: string) => `${prefix}-x`;
    expect(juntaReading(startedOver(doc(), "2027-03-16", Date.now(), id), "j", "2027-03-16")!.cuotas[4]).toMatchObject({ pendingMinor: 6_000 });

    expect(pagar(cuota, "2027-03-17", 6_000)).toBe(true);
    expect(leer("2027-03-17").cuotas[4]).toMatchObject({ state: "descontada", pendingMinor: 0 });
  });

  it("el pozo por partes sigue por recibir hasta completarse", () => {
    const { pozo, leer, motivo } = abrir();
    expect(pozo("2027-03-15", { receivedMinor: 50_000, deducts: ["2027-03-15"] })).toBe(true);
    expect(leer("2027-03-15")).toMatchObject({ potDone: false, expectedMinor: 55_000, status: "por-recibir" });
    expect(pozo("2027-03-20", { receivedMinor: 60_000 })).toBe(false);
    expect(motivo()).toMatch(/550\.00/);
    expect(pozo("2027-03-20", { receivedMinor: 55_000 })).toBe(true);
    expect(leer("2027-03-20")).toMatchObject({ potDone: true, receivedMinor: 105_000, balanceMinor: -105_000 });
  });

  it("el otro descuento es un gasto y se elimina con el pozo", () => {
    const { s, doc, pozo, leer } = abrir();
    expect(pozo("2027-03-15", { receivedMinor: 100_000, feeMinor: 5_000, deducts: ["2027-03-15"] })).toBe(true);
    expect(accountBalance(doc(), "bcp")).toBe(300_000);
    expect(totals(doc(), "2027-03").expenseAccrualMinor.PEN).toBe(5_000);
    expect(leer("2027-03-15")).toMatchObject({ potDone: true, balanceMinor: -105_000 });
    const gasto = doc().movements.find((m) => m.kind === "expense")!;
    expect(s.removeMovement(gasto.id)).toBe(false);
    const entrega = doc().movements.find((m) => m.kind === "transfer")!;
    expect(s.removeMovements([entrega.id, gasto.id])).toBeNull();
    expect(s.removeMovement(entrega.id)).toBe(true);
    expect(accountBalance(doc(), "bcp")).toBe(200_000);
    expect(totals(doc(), "2027-03").expenseAccrualMinor.PEN ?? 0).toBe(0);
    expect(s.restoreMovement(entrega.id)).toBe(true);
    expect(accountBalance(doc(), "bcp")).toBe(300_000);
    // Registrarlo otra vez después de eliminarlo vuelve a contar.
    s.removeMovement(entrega.id);
    expect(pozo("2027-03-16", { receivedMinor: 105_000, deducts: ["2027-03-15"] })).toBe(true);
    expect(accountBalance(doc(), "bcp")).toBe(305_000);
  });

  it("cerrarla sin el pozo deja lo aportado como gasto y no mueve la cuenta", () => {
    const { s, doc, pagar, leer } = abrir();
    pagar(FECHAS[0]!); pagar(FECHAS[1]!);
    en("2027-04-01");
    expect(s.closeJunta({ juntaId: "j", accountId: "bcp", date: "2027-04-01", categoryId: doc().categories[0]!.id })).toBe(true);
    expect(accountBalance(doc(), "bcp")).toBe(170_000);
    expect(netWorthByCurrency(doc()).PEN).toBe(170_000);
    expect(totals(doc(), "2027-04").expenseAccrualMinor.PEN).toBe(30_000);
    expect(leer("2027-04-01")).toMatchObject({ status: "cerrada", balanceMinor: 0, potDone: true });
    expect(reservado(doc(), "2027-04-01", 30)).toEqual([]);
    expect(pagar(FECHAS[2]!, "2027-04-02")).toBe(false);
    const cierre = doc().movements.find((m) => m.kind === "transfer" && m.from.kind === "junta" && m.deletedAt == null)!;
    expect(s.removeMovement(cierre.id)).toBe(true);
    expect(leer("2027-04-02")).toMatchObject({ status: "por-recibir", balanceMinor: 30_000 });
  });

  it("una junta ya empezada no toca las cuentas", () => {
    const { doc, leer } = abrir({ openingPaid: FECHAS.slice(0, 3).map((date) => ({ date, amountMinor: 15_000 })), openingAsOf: "2027-01-10", openingPot: { on: "2027-01-05", amountMinor: 105_000, deducts: [{ date: "2027-02-28", amountMinor: 15_000 }] } });
    expect(accountBalance(doc(), "bcp")).toBe(200_000);
    expect(leer("2027-01-10")).toMatchObject({ balanceMinor: -60_000, coveredCount: 4, status: "recibida" });
  });

  it("con movimientos, la cuota y las fechas no cambian, y el turno sí", () => {
    const { s, pagar } = abrir();
    pagar(FECHAS[0]!);
    expect(s.upsertJunta(nueva({ quotaMinor: 20_000 }))).toBe(false);
    expect(s.upsertJunta(nueva({ turnOn: "2027-04-15", name: "Junta del barrio" }))).toBe(true);
  });

  it("no acepta otra moneda ni una fecha futura", () => {
    const { s, pagar, motivo } = abrir();
    s.upsertAccount({ id: "usd", name: "Dólares", currency: "USD", openingBalanceMinor: 100_000, openingAsOf: "2027-01-01" });
    expect(s.payJunta({ juntaId: "j", due: FECHAS[0]!, amountMinor: 15_000, date: "2027-01-10", accountId: "usd" })).toBe(false);
    expect(motivo()).toContain("misma moneda");
    pagar(FECHAS[0]!, "2027-01-11");
    expect(s.payJunta({ juntaId: "j", due: FECHAS[1]!, amountMinor: 15_000, date: "2027-01-30", accountId: "bcp" })).toBe(false);
  });

  it("empezar de nuevo conserva lo aportado y lo recibido", () => {
    const { doc, pagar, pozo, leer } = abrir();
    for (const due of FECHAS.slice(0, 3)) pagar(due);
    const antes = [leer("2027-03-10")];
    let id = 0;
    const otro = (on: string) => juntaReading(startedOver(doc(), on, Date.now(), (prefix) => `${prefix}-${id++}`), "j", on)!;
    const resumen = (one: ReturnType<typeof leer>) => [one.balanceMinor, one.coveredCount, one.expectedMinor, one.status, one.cuotas.map((cuota) => cuota.state)];
    expect(resumen(otro("2027-03-10"))).toEqual(resumen(antes[0]!));
    pozo("2027-03-22", { receivedMinor: 85_000, feeMinor: 5_000, deducts: ["2027-02-28", "2027-03-15"] });
    expect(resumen(otro("2027-03-22"))).toEqual(resumen(leer("2027-03-22")));
  });

  it("en otra moneda conserva el saldo", () => {
    const { doc, pagar } = abrir();
    pagar(FECHAS[0]!);
    const usd = convertDocumentTo({ ...doc(), preferences: { ...doc().preferences, manualFxRate: { base: "PEN", rates: { USD: 4 }, asOf: "2027-01-10" } } }, "USD")!;
    expect(juntaBalance(usd, "j")).toBe(3_750);
    expect(netWorthByCurrency(usd).USD).toBe(50_000);
  });
});

describe("dos aparatos", () => {
  const dos = () => {
    const uno = abrir();
    const base = uno.doc();
    const registro = uno.s.getSnapshot().registry;
    const guardado = new MemoryAdapter();
    guardado.write("flowtracker.v3.registry", JSON.stringify(registro));
    guardado.write(`flowtracker.v3.profile.${base.profileId}`, JSON.stringify(base));
    return { uno, dos: new FlowStore(guardado) };
  };
  it("la misma cuota anotada en los dos queda una vez", () => {
    const { uno, dos: b } = dos();
    uno.pagar(FECHAS[0]!);
    vi.advanceTimersByTime(60_000);
    expect(b.payJunta({ juntaId: "j", due: FECHAS[0]!, amountMinor: 15_000, date: FECHAS[0]!, accountId: "bcp" })).toBe(true);
    const junto = mergeDocuments(uno.doc(), b.getSnapshot().document);
    expect(juntaBalance(junto, "j")).toBe(15_000);
    expect(JSON.stringify(mergeDocuments(b.getSnapshot().document, uno.doc()).juntas)).toBe(JSON.stringify(junto.juntas));
  });
  it("uno cambia el nombre y el otro el turno: quedan los dos", () => {
    const { uno, dos: b } = dos();
    en("2027-01-11");
    uno.s.upsertJunta(nueva({ name: "Junta del barrio" }));
    vi.advanceTimersByTime(60_000);
    b.upsertJunta(nueva({ turnOn: "2027-04-15" }));
    expect(mergeDocuments(uno.doc(), b.getSnapshot().document).juntas[0]).toMatchObject({ name: "Junta del barrio", turnOn: "2027-04-15" });
  });
  it("un libro de una versión anterior, sin la lista, no borra la junta", () => {
    const { uno } = dos();
    const { juntas: _juntas, ...viejo } = uno.doc();
    expect(mergeDocuments(uno.doc(), viejo as ProfileDocument).juntas).toHaveLength(1);
  });
});

describe("el descuento de un pozo", () => {
  const conDevolucion = () => {
    const una = abrir();
    una.pagar(FECHAS[0]!);
    expect(una.pozo("2027-03-15", { receivedMinor: 100_000, feeMinor: 5_000 })).toBe(true);
    const descuento = una.doc().movements.find((m) => m.kind === "expense" && m.juntaFeeOf)!;
    const recibo = una.doc().movements.find((m) => m.kind === "transfer" && m.from.kind === "junta")!;
    expect(una.s.registerRefund(descuento.id, { accountId: "bcp", amountMinor: 5_000, date: "2027-03-15" })).toBe(true);
    const devolucion = una.doc().movements.find((m) => m.kind === "expense" && m.refundOf)!;
    return { ...una, descuento, recibo, devolucion };
  };
  it("su devolución detiene la eliminación del pozo hasta que se elimina", () => {
    const { s, doc, motivo, recibo, devolucion } = conDevolucion();
    expect(s.removeMovement(recibo.id)).toBe(false);
    expect(motivo()).toContain("Elimina primero su devolución");
    expect(validateDocumentIntegrity(doc()).ok).toBe(true);
    expect(s.removeMovement(devolucion.id)).toBe(true);
    expect(s.removeMovement(recibo.id)).toBe(true);
    expect(accountBalance(doc(), "bcp")).toBe(185_000);
    expect(validateDocumentIntegrity(doc()).ok).toBe(true);
  });
  it("si otro aparato eliminó el pozo, el descuento que quedó se puede eliminar", () => {
    const { s: uno, doc, descuento, recibo, devolucion } = conDevolucion();
    const sinPozo = { ...doc(), movements: doc().movements.map((m) => (m.id === recibo.id || m.id === devolucion.id ? { ...m, deletedAt: Date.now() } : m)) };
    const guardado = new MemoryAdapter();
    guardado.write("flowtracker.v3.registry", JSON.stringify(uno.getSnapshot().registry));
    guardado.write(`flowtracker.v3.profile.${sinPozo.profileId}`, JSON.stringify(sinPozo));
    const s = new FlowStore(guardado);
    expect(s.removeMovement(descuento.id)).toBe(true);
  });
  it("el descuento no se fusiona ni pasa a la casa: el pozo dejaría de encontrarlo", () => {
    const una = abrir();
    una.pagar(FECHAS[0]!);
    una.pozo("2027-03-15", { receivedMinor: 100_000, feeMinor: 5_000 });
    const descuento = una.doc().movements.find((m) => m.kind === "expense" && m.juntaFeeOf)!;
    una.s.addMovement({ kind: "expense", amountMinor: 1_000, date: "2027-03-15", paymentMethod: "debit", accountId: "bcp", categoryId: una.doc().categories[0]!.id, behavior: "flexible" });
    const otro = una.doc().movements.find((m) => m.kind === "expense" && !m.juntaFeeOf)!;
    expect(una.s.mergeMovements([descuento.id, otro.id])).toBeNull();
    expect(una.motivo()).toContain("parte de un pozo");
    // El formulario llama a addHouseholdAdvance directamente, no a moveExpenseToHousehold.
    const yo = una.doc().profileId;
    const casa = una.s.createProfile("Casa", "shared", [yo])!.id;
    const sharedCategoryId = una.s.documentOf(casa)!.categories[0]!.id;
    una.s.switchProfile(yo);
    expect(una.s.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: yo, amountMinor: 5_000, date: descuento.date, sharedCategoryId, behavior: "flexible", instrument: { method: "debit", accountId: "bcp" }, replaces: { movementId: descuento.id, createdAt: descuento.createdAt } })).toBe(false);
    expect(una.motivo()).toContain("parte de un pozo");
    expect(una.s.moveExpenseToHousehold(descuento.id, { sharedProfileId: casa, sharedCategoryId })).toBe(false);
    expect(una.motivo()).toContain("parte de un pozo");
  });
});
