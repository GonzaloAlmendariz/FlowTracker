import { describe, expect, it } from "vitest";
import { ciclosDelAbono, cicloSugeridoDelAbono, houseCuotas, houseCycle, householdBackEvents, houseReturnables } from "../houseCycle";
import { addDays, datesInRange, financialMonthKeyOf, financialMonthRange } from "../dates";
import { householdContributions } from "../selectors";
import { gastosRepetidos } from "../gastoRepetido";
import type { ProfileDocument } from "../model";

/* El caso de Gonzalo y Rocco, 2026-09-26: ciclo del 25 al 24, abono el 30,
   mitad y mitad. Gonzalo ya puso el gas (Plin) y la comida (tarjeta) antes del
   abono, y la comida está en Despensa aunque la bolsa de Alimentación nació
   mirando Mercado. */
const now = 1;
const G = "gonzalo";
const R = "rocco";

const regla = (id: string, label: string, amountMinor: number, categoryId: string, dueDay?: number, amountVaries?: boolean) => ({
  id, label, type: "expense" as const, amountMinor, cadence: "monthly" as const, dueDay, amountVaries,
  categoryId, accountId: "comun", paymentMethod: "debit" as const, behavior: "fixed" as const,
  startDate: "2026-01-01", updatedAt: now
});

const adelanto = (id: string, amountMinor: number, date: string, categoryId: string, paidBy = G, over: Record<string, unknown> = {}) => ({
  kind: "expense" as const, id, amountMinor, date, paymentMethod: "debit" as const, accountId: "caja",
  categoryId, behavior: "flexible" as const, paidBy, createdAt: now, updatedAt: now, ...over
});

const abono = (id: string, amountMinor: number, date: string, from: string) => ({
  kind: "transfer" as const, id, amountMinor, date, from: { kind: "account" as const, id: from, profileId: from },
  to: { kind: "account" as const, id: "comun" }, createdAt: now, updatedAt: now
});

const casa = (movements: unknown[] = [], over: Partial<ProfileDocument> = {}): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], householdPlan: [], movements,
  categoryGroups: [{ id: "g-ali", name: "Alimentación", updatedAt: now }, { id: "g-viv", name: "Vivienda", updatedAt: now }],
  categories: [
    { id: "mercado", name: "Mercado", groupId: "g-ali", emoji: "🥕", updatedAt: now },
    { id: "despensa", name: "Despensa", groupId: "g-ali", emoji: "🍽️", updatedAt: now },
    { id: "alquiler", name: "Alquiler", groupId: "g-viv", emoji: "🏠", updatedAt: now },
    { id: "servicios", name: "Servicios de la casa", groupId: "g-viv", emoji: "🧾", updatedAt: now }
  ],
  recurringRules: [
    regla("r-ali", "Alimentación", 30000, "mercado"),
    regla("r-alq", "Alquiler", 155000, "alquiler", 4),
    regla("r-gas", "Gas", 6000, "servicios", 26, true)
  ],
  householdAgreements: [
    { id: "a-g", profileId: G, contributionDay: 30, updatedAt: now },
    { id: "a-r", profileId: R, contributionDay: 30, updatedAt: now }
  ],
  accounts: [
    { id: "comun", name: "Mancomunada", kind: "bank", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-09-01", holderProfileIds: [G, R], updatedAt: now },
    { id: "caja", name: "Caja", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-09-01", holderProfileIds: [G, R], updatedAt: now }
  ],
  preferences: { motion: true, compact: false, startDayOfMonth: 25, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 },
  ...over
} as unknown as ProfileDocument);

const members = [G, R];
const compra = [
  adelanto("gas", 6000, "2026-09-25", "servicios"),
  adelanto("comida", 8159, "2026-09-25", "despensa")
];

describe("el ciclo de la casa", () => {
  it("la bolsa de Alimentación cuenta la Despensa, porque mira el grupo", () => {
    const view = houseCycle(casa(compra), "2026-10", members, "2026-09-26");
    const alimentacion = view.partidas.find((p) => p.label === "Alimentación")!;
    expect(alimentacion.kind).toBe("bolsa");
    expect(alimentacion.spentMinor).toBe(8159);
    expect(alimentacion.remainingMinor).toBe(21841);
    expect(alimentacion.movementIds).toEqual(["comida"]);
  });

  it("una partida con fecha se da por pagada y dice quién la pagó", () => {
    const view = houseCycle(casa(compra), "2026-10", members, "2026-09-26");
    const gas = view.partidas.find((p) => p.label === "Gas")!;
    expect(gas).toMatchObject({ kind: "fecha", paid: true, estimated: true, remainingMinor: 0, payers: [G], paidOn: "2026-09-25" });
  });

  it("un pago de fecha fija devuelto entero no vuelve a quedar pendiente", () => {
    const pago = { ...adelanto("alq", 155000, "2026-10-04", "alquiler", undefined, { accountId: "comun", recurringRuleId: "r-alq", behavior: "fixed" }) };
    const devuelto = { ...adelanto("alq-dev", 155000, "2026-10-08", "alquiler", undefined, { accountId: "comun", behavior: "fixed", refundOf: "alq" }) };
    const alquiler = (movements: unknown[]) => houseCycle(casa(movements), "2026-10", members, "2026-10-10").partidas.find((p) => p.label === "Alquiler")!;
    expect(alquiler([])).toMatchObject({ paid: false, remainingMinor: 155000 });
    expect(alquiler([pago, devuelto])).toMatchObject({ paid: true, spentMinor: 0, remainingMinor: 0 });
  });

  /* La regla que acordaron: lo adelantado se descuenta del abono. */
  it("el abono de cada uno es su parte menos lo que ya adelantó", () => {
    const view = houseCycle(casa(compra), "2026-10", members, "2026-09-26");
    // Plan: 300 + 1,550 + 60 = 1,910 → 955 cada uno.
    const g = view.members.find((row) => row.profileId === G)!;
    const r = view.members.find((row) => row.profileId === R)!;
    expect(g).toMatchObject({ dueOn: "2026-09-30", shareMinor: 95500, advancedMinor: 14159, toDepositMinor: 81341, nextCreditMinor: 0 });
    expect(r).toMatchObject({ shareMinor: 95500, advancedMinor: 0, toDepositMinor: 95500 });
  });

  it("un ciclo cerrado no descuenta del depósito siguiente los gastos de los ciclos posteriores", () => {
    const movements = [
      ...compra,
      adelanto("octubre", 16000, "2026-10-05", "mercado"),
      adelanto("noviembre", 9500, "2026-11-12", "mercado"),
      adelanto("enero", 7000, "2027-01-09", "mercado")
    ];
    const g = houseCycle(casa(movements), "2026-10", members, "2027-01-10").members.find((row) => row.profileId === G)!;
    expect(g.nextCreditMinor).toBe(16000);
    expect(houseCycle(casa(movements), "2026-11", members, "2027-01-10").members.find((row) => row.profileId === G)!.advancedMinor).toBe(16000);
  });

  it("después del abono, lo adelantado queda a favor para el siguiente", () => {
    const movements = [
      ...compra,
      abono("ab-g", 81341, "2026-09-30", G),
      adelanto("antonia", 16000, "2026-10-05", "mercado"),
      adelanto("mercado", 9500, "2026-10-12", "mercado")
    ];
    const view = houseCycle(casa(movements), "2026-10", members, "2026-10-13");
    const g = view.members.find((row) => row.profileId === G)!;
    expect(g).toMatchObject({ advancedMinor: 14159, depositedMinor: 81341, toDepositMinor: 0, nextCreditMinor: 25500 });

    // Y el ciclo siguiente se los descuenta.
    const next = houseCycle(casa(movements), "2026-11", members, "2026-10-26");
    expect(next.members.find((row) => row.profileId === G)?.advancedMinor).toBe(25500);
  });

  it("la línea del ciclo trae el abono y los pagos con fecha, en orden", () => {
    const view = houseCycle(casa(compra), "2026-10", members, "2026-09-26");
    expect(view.events.map((e) => [e.date, e.kind, e.label])).toEqual([
      ["2026-09-26", "pago", "Gas"],
      ["2026-09-30", "abono", "Depósito"],
      ["2026-10-04", "pago", "Alquiler"]
    ]);
    expect(view.day).toBe(2);
    expect(view.days).toBe(30);
  });

  it("una cuota pesa lo de su ciclo, en la partida y en lo adelantado", () => {
    const lavadora = adelanto("lav", 72000, "2026-10-26", "servicios", G, { householdSpread: { count: 3, startCycle: "2026-11" }, note: "Lavadora" });
    const doc = casa([...compra, lavadora]);
    const nov = houseCycle(doc, "2026-11", members, "2026-10-27");
    expect(nov.partidas.find((p) => p.kind === "cuota")).toMatchObject({ label: "Lavadora", plannedMinor: 24000, spread: { index: 1, count: 3 } });
    expect(nov.members.find((row) => row.profileId === G)?.advancedMinor).toBe(24000);

    expect(houseCuotas(doc, "2026-10", 5).map((c) => c.totalMinor)).toEqual([0, 24000, 24000, 24000, 0]);
  });

  /* La cama (Gonzalo, 2026-12-12): la hoja de su cuota decía «Pagado el 17
     oct.» en el ciclo del 25 nov. y ponía esa fecha, fuera del ciclo, encima
     del «25 nov.». Una cuota no tiene fecha de pago en el ciclo: tiene la
     compra de la que sale, para explicar S/ 400.07 junto a S/ 2,000.35. */
  it("una cuota no se da por pagada en la fecha de la compra y dice de qué compra sale", () => {
    const cama = adelanto("cama", 200035, "2026-10-17", "servicios", G, { householdSpread: { count: 5, startCycle: "2026-10" }, note: "Cama" });
    const dic = houseCycle(casa([...compra, cama]), "2026-12", members, "2026-12-12");
    const partida = dic.partidas.find((p) => p.kind === "cuota")!;
    expect(partida).toMatchObject({ label: "Cama", spentMinor: 40007, spread: { index: 3, count: 5 } });
    expect(partida.paidOn).toBeUndefined();
    expect(partida.purchase).toEqual({ amountMinor: 200035, date: "2026-10-17" });
    // Cinco cuotas iguales vuelven a dar la compra entera.
    expect(partida.spentMinor * partida.spread!.count).toBe(partida.purchase!.amountMinor);
  });
});

describe("la bolsa y los recibos del mismo grupo", () => {
  it("una bolsa no se abre a un grupo donde vive un recibo con fecha", () => {
    // Una bolsa en Vivienda, donde el Alquiler tiene fecha: no se abre al grupo.
    const doc = casa([adelanto("luz", 8000, "2026-09-27", "servicios"), adelanto("alq", 155000, "2026-09-28", "alquiler")], {
      categories: [
        { id: "alquiler", name: "Alquiler", groupId: "g-viv", updatedAt: now },
        { id: "servicios", name: "Servicios de la casa", groupId: "g-viv", updatedAt: now },
        { id: "gas", name: "Gas", groupId: "g-viv", updatedAt: now }
      ],
      recurringRules: [regla("r-alq", "Alquiler", 155000, "alquiler", 4), regla("r-gas", "Gas", 6000, "gas")]
    } as Partial<ProfileDocument>);
    const view = houseCycle(doc, "2026-10", members, "2026-09-29");
    expect(view.partidas.find((p) => p.label === "Alquiler")?.spentMinor).toBe(155000);
    // La luz, sin partida, queda fuera del plan: la bolsa no la reclama.
    expect(view.partidas.find((p) => p.label === "Gas")?.spentMinor ?? 0).toBe(0);
    expect(view.unplannedMinor).toBe(8000);
  });
});

describe("un gasto fijo que todavía no tiene día", () => {
  it("se lee como gasto fijo, no como presupuesto, y no se abre a su grupo", () => {
    const luz = { ...regla("r-luz", "Luz", 8000, "servicios"), fixedPayment: true, amountVaries: true };
    const doc = casa([adelanto("recibo", 7400, "2026-10-18", "servicios")], { recurringRules: [luz] } as Partial<ProfileDocument>);
    const view = houseCycle(doc, "2026-10", members, "2026-10-19");
    expect(view.partidas.find((p) => p.label === "Luz")).toMatchObject({ kind: "fecha", dueOn: undefined, estimated: true, paid: true, spentMinor: 7400 });
  });
});

describe("una partida sin día no avisa vencimientos", () => {
  it("ni el presupuesto ni el gasto fijo que espera su fecha salen como atrasados", async () => {
    const { upcomingDues } = await import("../selectors");
    const internet = { ...regla("r-int", "Internet", 8900, "servicios"), fixedPayment: true, startDate: "2026-09-25" };
    const doc = casa([], { recurringRules: [regla("r-ali", "Alimentación", 30000, "mercado"), internet] } as Partial<ProfileDocument>);
    expect(upcomingDues(doc, "2026-09-26", 31)).toEqual([]);
  });
});

/* Gonzalo, 2026-12-12: «esos 230 adicionales los puso Rocco explícitamente por
   la cama». Una cuota con reparto propio no baja el abono de quien la paga con
   su tarjeta: la parte del otro entra a la cuenta común y la casa se la devuelve. */
describe("una cuota con reparto propio se devuelve, no se descuenta", () => {
  const tope = {
    householdAgreements: [
      { id: "a-g", profileId: G, contributionDay: 30, updatedAt: now },
      { id: "a-r", profileId: R, capMinor: 50000, contributionDay: 30, updatedAt: now }
    ]
  } as Partial<ProfileDocument>;
  const cama = adelanto("cama", 200035, "2026-10-17", "servicios", G,
    { householdSpread: { count: 5, startCycle: "2026-11" }, note: "Cama", split: { mode: "even" } });
  const devolucion = (amountMinor: number) => ({
    kind: "transfer" as const, id: "dev", amountMinor, date: "2026-12-10",
    from: { kind: "account" as const, id: "comun" }, to: { kind: "account" as const, id: G, profileId: G }, createdAt: now, updatedAt: now
  });

  it("cuenta como puesta sólo su mitad y la otra queda por devolver", () => {
    const view = houseCycle(casa([cama], tope), "2026-12", members, "2026-12-12");
    const gonzalo = view.members.find((row) => row.profileId === G)!;
    const rocco = view.members.find((row) => row.profileId === R)!;
    expect(rocco.shareMinor).toBe(50000 + 20003);
    expect(gonzalo.advancedMinor).toBe(20004);
    expect(gonzalo.owedBackMinor).toBe(20003);
    expect(gonzalo.owedBackItems).toEqual([{ movementId: "cama", label: "Cama", amountMinor: 20003 }]);
    expect(gonzalo.toDepositMinor).toBe(gonzalo.shareMinor - 20004);
  });

  it("dos compras con la misma nota no se confunden, y sin nota vale su categoría", () => {
    const reparto = (count: number, startCycle: string) => ({ householdSpread: { count, startCycle }, split: { mode: "even" } });
    const doc = casa([
      adelanto("vieja", 60000, "2026-08-10", "servicios", G, { ...reparto(2, "2026-09"), note: "Ferretería", linkId: "l-vieja" }),
      adelanto("nueva", 80000, "2026-11-28", "servicios", G, { ...reparto(2, "2026-12"), note: "Ferretería", linkId: "l-nueva" }),
      adelanto("sin-nota", 20000, "2026-11-28", "mercado", G, { ...reparto(2, "2026-12"), linkId: "l-sin" }),
      { ...devolucion(30000), id: "dev-vieja" }
    ], tope);
    const mine = houseCycle(doc, "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    expect(mine.owedBackPendingMinor).toBe(25000);
    expect(mine.owedBackItems.map((item) => item.label)).toEqual(["Ferretería", doc.categories.find((c) => c.id === "mercado")!.name]);
    expect(houseReturnables(doc, G, members, "2026-12-12").filter((item) => item.kind === "cuota").map((item) => [item.linkId, item.amountMinor]))
      .toEqual([["l-nueva", 20000], ["l-sin", 5000]]);
  });

  it("la devolución salda lo que la casa le debía (cuota 1 y 2) y no le sube el abono", () => {
    const sin = houseCycle(casa([cama], tope), "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    const con = houseCycle(casa([cama, devolucion(20003)], tope), "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    expect(sin.owedBackPendingMinor).toBe(2 * 20003);
    expect(con.owedBackPendingMinor).toBe(20003);
    expect(con.returnedMinor).toBe(0);
    expect(con.toDepositMinor).toBe(sin.toDepositMinor);
  });

  it("retomar la cuenta común desde el banco da por saldadas las cuotas de ciclos ya cerrados", () => {
    const base = casa([cama], tope);
    const retomada = { ...base, accounts: base.accounts.map((account) => account.id === "comun"
      ? { ...account, checkpoints: [{ id: "cp", date: "2026-12-12", at: now, balanceMinor: 54020 }] } : account) } as ProfileDocument;
    const gonzalo = houseCycle(retomada, "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    // Sólo la cuota de diciembre: la de noviembre quedó antes de empezar de cero.
    expect(gonzalo.owedBackPendingMinor).toBe(20003);
    expect(gonzalo.owedBackMinor).toBe(20003);
  });

  it("ajustar el saldo de la cuenta común no da por saldadas las cuotas pendientes", () => {
    const base = casa([cama]);
    const con = (extra: object) => ({ ...base, accounts: base.accounts.map((account) => account.id === "comun"
      ? { ...account, checkpoints: [{ id: "cp", date: "2026-12-12", at: now, balanceMinor: 54020, ...extra }] } : account) } as ProfileDocument);
    const pendiente = (doc: ProfileDocument) => houseCycle(doc, "2026-12", members, "2026-12-20").members.find((row) => row.profileId === G)!.owedBackPendingMinor;
    expect(pendiente(con({ adjust: true }))).toBe(pendiente(base));
    expect(pendiente(con({}))).toBeLessThan(pendiente(base));
  });

  it("una cuota sin reparto propio se sigue descontando entera", () => {
    const lavadora = adelanto("lav", 72000, "2026-10-26", "servicios", G, { householdSpread: { count: 3, startCycle: "2026-11" }, note: "Lavadora" });
    const gonzalo = houseCycle(casa([lavadora], tope), "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    expect(gonzalo.advancedMinor).toBe(24000);
    expect(gonzalo.owedBackMinor).toBe(0);
  });
});

/* Quien deposita el 24 lo del ciclo que abre el 25 veía «puso el doble» en el
   que cerraba y «no llegó» en el que abría. */
/* Gonzalo, 2026-12-22: Inicio restaba el abono y la Visa que vienen, pero no
   sumaba la mitad de la cama que el otro pone ese mismo día, porque sólo miraba
   el ciclo de la casa en curso. */
describe("lo que la casa te devuelve entra a la proyección ciclo por ciclo", () => {
  const tope = {
    householdAgreements: [
      { id: "a-g", profileId: G, contributionDay: 30, updatedAt: now },
      { id: "a-r", profileId: R, capMinor: 50000, contributionDay: 30, updatedAt: now }
    ]
  } as Partial<ProfileDocument>;
  const cama = (startCycle: string, count = 5) => adelanto("cama", 200035, "2026-10-17", "servicios", G,
    { householdSpread: { count, startCycle }, note: "Cama", split: { mode: "even" } });
  const devolucion = (amountMinor: number, date: string) => ({
    kind: "transfer" as const, id: `dev-${date}`, amountMinor, date,
    from: { kind: "account" as const, id: "comun" }, to: { kind: "account" as const, id: G, profileId: G }, createdAt: now, updatedAt: now
  });
  const casita = { id: "casa", name: "La casa" };
  const eventos = (doc: ProfileDocument, from: string, days: number) => householdBackEvents(doc, G, members, from, days, "PEN", casita);
  const actual = houseCycle(casa([], tope), "2026-12", members, "2026-12-12").range;
  const siguiente = addDays(actual.endDate, 1);

  it("suma la mitad del ciclo que viene el día en que el otro abona", () => {
    const events = eventos(casa([cama("2027-01")], tope), "2026-12-12", 60);
    expect(events[0]).toMatchObject({ kind: "income", amountMinor: 20003, awaitsDeposit: true, label: "La casa te devuelve Cama" });
    expect(events[0].date.slice(-2)).toBe("30");
    expect(events[0].date >= siguiente).toBe(true);
  });

  it("cada mitad se cuenta una sola vez y termina con la última cuota", () => {
    const events = eventos(casa([cama("2026-12", 2)], tope), "2026-12-12", 150);
    const total = houseCycle(casa([cama("2026-12", 2)], tope), "2027-03", members, "2026-12-12").members.find((row) => row.profileId === G)!.owedBackPendingMinor;
    expect(events.reduce((sum, event) => sum + event.amountMinor, 0)).toBe(total);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
  });

  it("lo de un ciclo anterior ya está en la cuenta común: entra hoy y se puede sacar", () => {
    const events = eventos(casa([cama("2026-11", 2)], tope), "2026-12-12", 0);
    expect(events[0]).toMatchObject({ id: "house-back:casa", date: "2026-12-12" });
    expect(events[0].awaitsDeposit).toBeUndefined();
  });

  it("con la parte del ciclo siguiente ya puesta, su mitad entra cuando abre y no hoy", () => {
    const pago = { ...abono("adelantado", 900_000, "2026-12-10", R), houseCycle: "2027-01" };
    const doc = casa([cama("2026-11"), pago], tope);
    const events = eventos(doc, "2026-12-12", 30);
    const hoy = events.filter((event) => event.date === "2026-12-12").reduce((sum, event) => sum + event.amountMinor, 0);
    const fila = (d: ProfileDocument) => houseCycle(d, "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    expect(hoy).toBeLessThanOrEqual(fila(doc).owedBackPendingMinor);
    expect(events.find((event) => event.id === "house-back:casa:2027-01")).toMatchObject({ date: siguiente, amountMinor: 20003 });
    // Retirar lo que se anuncia hoy no sube el próximo depósito.
    expect(fila(casa([cama("2026-11"), pago, devolucion(hoy, "2026-12-12")], tope)).toDepositMinor).toBe(fila(doc).toDepositMinor);
  });

  it("lo que ya sacaste no vuelve a entrar", () => {
    const doc = casa([cama("2026-11", 2), devolucion(20003, "2026-12-10")], tope);
    const suma = (d: ProfileDocument) => eventos(d, "2026-12-12", 60).reduce((sum, event) => sum + event.amountMinor, 0);
    expect(suma(casa([cama("2026-11", 2)], tope)) - suma(doc)).toBe(20003);
  });

  it("lo que cae después de la ventana no se anuncia", () => {
    expect(eventos(casa([cama("2027-02")], tope), "2026-12-12", 20)).toEqual([]);
  });
});

/* Gonzalo, 2026-12-22: Rocco pone 700 en vez de 500 «solo por este mes». */
describe("un tope distinto sólo en un ciclo", () => {
  const con = (capByCycle?: Record<string, number>) => casa([], {
    householdAgreements: [
      { id: "a-g", profileId: G, contributionDay: 30, updatedAt: now },
      { id: "a-r", profileId: R, capMinor: 40000, capByCycle, contributionDay: 30, updatedAt: now }
    ]
  } as Partial<ProfileDocument>);
  const parte = (doc: ProfileDocument, cycle: string, who: string) => houseCycle(doc, cycle, members, "2026-12-12").members.find((row) => row.profileId === who)!.shareMinor;

  it("mueve la diferencia entre los dos y el ciclo siguiente vuelve solo", () => {
    const antes = con();
    const doc = con({ "2027-01": 45000 });
    expect(parte(doc, "2027-01", R)).toBe(45000);
    expect(parte(doc, "2027-01", G)).toBe(parte(antes, "2027-01", G) - 5000);
    for (const cycle of ["2026-12", "2027-02"]) {
      expect(parte(doc, cycle, R)).toBe(40000);
      expect(parte(doc, cycle, G)).toBe(parte(antes, cycle, G));
    }
  });
});

describe("el abono que llega antes de que abra su ciclo", () => {
  // Ciclo 2026-10: del 25 set. al 24 oct. A cada uno le tocan S/ 955.
  const parte = 95_500;
  const puesta = [abono("a1", parte, "2026-09-30", G)];

  it("con la parte de este ciclo ya puesta, es del que viene", () => {
    const doc = casa(puesta);
    expect(ciclosDelAbono(doc, "2026-10-23")).toEqual(["2026-10", "2026-11"]);
    expect(cicloSugeridoDelAbono(doc, members, G, "2026-10-23")).toBe("2026-11");
    const con = casa([...puesta, { ...abono("a2", parte, "2026-10-23", G), houseCycle: "2026-11" }]);
    const este = houseCycle(con, "2026-10", members, "2026-10-26").members[0];
    const que = houseCycle(con, "2026-11", members, "2026-10-26").members[0];
    expect([este.depositedMinor, este.overMinor]).toEqual([parte, 0]);
    expect(que.depositedMinor).toBe(parte);
    expect(que.toDepositMinor).toBe(0);
    expect(householdContributions(con, "2026-11", members)).toMatchObject([{ movementId: "a2", early: true }]);
    // La plata es la misma: el saldo de la cuenta común no depende del ciclo.
    expect(houseCycle(con, "2026-11", members, "2026-10-26").commonBalanceMinor).toBe(parte * 2);
  });

  it("si todavía le falta poner en éste, o falta mucho para el siguiente, es de éste", () => {
    expect(cicloSugeridoDelAbono(casa([]), members, G, "2026-10-23")).toBeUndefined();
    expect(cicloSugeridoDelAbono(casa(puesta), members, G, "2026-10-05")).toBeUndefined();
    expect(cicloSugeridoDelAbono(casa(puesta), members, R, "2026-10-23")).toBeUndefined();
  });

  it("lo puesto de más en el ciclo se dice", () => {
    const fila = houseCycle(casa([abono("a1", parte + 20_000, "2026-09-30", G)]), "2026-10", members, "2026-10-05").members[0];
    expect([fila.toDepositMinor, fila.overMinor]).toEqual([0, 20_000]);
  });
});

/* El ciclo con cualquier día de apertura y de depósito, incluidos 29, 30 y 31 y
   el paso por febrero: cada día pertenece a un ciclo y sólo a uno, y cada sol
   adelantado se descuenta de un depósito y sólo de uno. */
describe("ningún día ni ningún sol se cuenta dos veces", () => {
  const ciclos = (desde: string, cuantos: number, startDay: number) => Array.from({ length: cuantos }).reduce<string[]>((lista) =>
    [...lista, financialMonthKeyOf(addDays(financialMonthRange(lista.at(-1)!, startDay).endDate, 1), startDay)], [desde]);

  it.each([1, 5, 15, 25, 28, 29, 30, 31])("abriendo el día %i", (startDay) => {
    const lista = ciclos("2027-11", 6, startDay); // cruza un febrero bisiesto
    for (let i = 1; i < lista.length; i += 1) {
      expect(financialMonthRange(lista[i], startDay).startDate).toBe(addDays(financialMonthRange(lista[i - 1], startDay).endDate, 1));
    }
    const dias = datesInRange("2027-12-15", "2028-03-15");
    for (const dia of dias) expect(lista.filter((c) => { const r = financialMonthRange(c, startDay); return dia >= r.startDate && dia <= r.endDate; })).toEqual([financialMonthKeyOf(dia, startDay)]);

    for (const contributionDay of [1, 14, 24, 28, 29, 30, 31]) {
      const doc = casa(dias.map((dia, i) => adelanto(`m${i}`, 100, dia, "mercado")), {
        preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: now },
        householdAgreements: [{ id: "a", profileId: G, contributionDay, updatedAt: now }]
      } as Partial<ProfileDocument>);
      const adelantado = lista.reduce((suma, c) => suma + houseCycle(doc, c, members, "2028-12-31").members[0].advancedMinor, 0);
      expect(adelantado, `depósito el ${contributionDay}`).toBe(dias.length * 100);
    }
  });
});

describe("¿es el mismo gasto?", () => {
  const octubre = { startDate: "2026-09-25", endDate: "2026-10-24" };
  const pares = (...movements: unknown[]) => gastosRepetidos(casa(movements), octubre).map((par) => [par.primero.id, par.segundo.id]);
  const uno = adelanto("a", 8_450, "2026-10-05", "mercado", G);

  it("pregunta por el mismo monto, anotado por los dos, con un día de diferencia a lo más", () => {
    expect(pares(uno, adelanto("b", 8_450, "2026-10-06", "mercado", R))).toEqual([["a", "b"]]);
    expect(pares(uno, adelanto("b", 8_450, "2026-10-05", "despensa", R, { note: "Wong" }))).toEqual([]);
    expect(pares({ ...uno, note: "wong" }, adelanto("b", 8_450, "2026-10-05", "despensa", R, { note: "Wong" }))).toEqual([["a", "b"]]);
  });

  it("no molesta con lo que claramente son dos", () => {
    expect(pares(uno, adelanto("b", 8_450, "2026-10-07", "mercado", R))).toEqual([]); // dos días
    expect(pares(uno, adelanto("b", 8_450, "2026-10-05", "mercado", G))).toEqual([]); // la misma persona
    expect(pares(uno, adelanto("b", 8_451, "2026-10-05", "mercado", R))).toEqual([]); // otro monto
    expect(pares(uno, adelanto("b", 8_450, "2026-10-05", "mercado", R, { distinctFrom: ["a"] }))).toEqual([]);
    expect(pares(uno, adelanto("b", 8_450, "2026-10-05", "mercado", R), adelanto("c", 8_450, "2026-10-05", "mercado", R, { refundOf: "b" }))).toEqual([]);
  });

  it("con tres iguales pregunta por un par a la vez", () => {
    expect(pares(uno, adelanto("b", 8_450, "2026-10-05", "mercado", R), adelanto("c", 8_450, "2026-10-05", "mercado", undefined, { accountId: "comun" }))).toEqual([["a", "b"]]);
  });
});
