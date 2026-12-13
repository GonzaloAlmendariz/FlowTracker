import { describe, expect, it } from "vitest";
import { houseCuotas, houseCycle } from "../houseCycle";
import type { ProfileDocument } from "../model";

/* El caso de Gonzalo y Renzo, 2026-09-26: ciclo del 25 al 24, abono el 30,
   mitad y mitad. Gonzalo ya puso el gas (Plin) y la comida (tarjeta) antes del
   abono, y la comida está en Despensa aunque la bolsa de Alimentación nació
   mirando Mercado. */
const now = 1;
const G = "gonzalo";
const R = "renzo";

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

  /* La regla que acordaron: lo adelantado se descuenta del abono. */
  it("el abono de cada uno es su parte menos lo que ya adelantó", () => {
    const view = houseCycle(casa(compra), "2026-10", members, "2026-09-26");
    // Plan: 300 + 1,550 + 60 = 1,910 → 955 cada uno.
    const g = view.members.find((row) => row.profileId === G)!;
    const r = view.members.find((row) => row.profileId === R)!;
    expect(g).toMatchObject({ dueOn: "2026-09-30", shareMinor: 95500, advancedMinor: 14159, toDepositMinor: 81341, nextCreditMinor: 0 });
    expect(r).toMatchObject({ shareMinor: 95500, advancedMinor: 0, toDepositMinor: 95500 });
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
      ["2026-09-30", "abono", "Abono"],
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
     compra de la que sale, para explicar S/ 455.67 junto a S/ 2,278.35. */
  it("una cuota no se da por pagada en la fecha de la compra y dice de qué compra sale", () => {
    const cama = adelanto("cama", 227835, "2026-10-17", "servicios", G, { householdSpread: { count: 5, startCycle: "2026-10" }, note: "Cama 2 Plazas" });
    const dic = houseCycle(casa([...compra, cama]), "2026-12", members, "2026-12-12");
    const partida = dic.partidas.find((p) => p.kind === "cuota")!;
    expect(partida).toMatchObject({ label: "Cama 2 Plazas", spentMinor: 45567, spread: { index: 3, count: 5 } });
    expect(partida.paidOn).toBeUndefined();
    expect(partida.purchase).toEqual({ amountMinor: 227835, date: "2026-10-17" });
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

/* Gonzalo, 2026-12-12: «esos 230 adicionales los puso Renzo explícitamente por
   la cama». Una cuota con reparto propio no baja el abono de quien la paga con
   su tarjeta: la parte del otro entra a la cuenta común y la casa se la devuelve. */
describe("una cuota con reparto propio se devuelve, no se descuenta", () => {
  const tope = {
    householdAgreements: [
      { id: "a-g", profileId: G, contributionDay: 30, updatedAt: now },
      { id: "a-r", profileId: R, capMinor: 50000, contributionDay: 30, updatedAt: now }
    ]
  } as Partial<ProfileDocument>;
  const cama = adelanto("cama", 227835, "2026-10-17", "servicios", G,
    { householdSpread: { count: 5, startCycle: "2026-11" }, note: "Cama", split: { mode: "even" } });
  const devolucion = (amountMinor: number) => ({
    kind: "transfer" as const, id: "dev", amountMinor, date: "2026-12-10",
    from: { kind: "account" as const, id: "comun" }, to: { kind: "account" as const, id: G, profileId: G }, createdAt: now, updatedAt: now
  });

  it("cuenta como puesta sólo su mitad y la otra queda por devolver", () => {
    const view = houseCycle(casa([cama], tope), "2026-12", members, "2026-12-12");
    const gonzalo = view.members.find((row) => row.profileId === G)!;
    const renzo = view.members.find((row) => row.profileId === R)!;
    expect(renzo.shareMinor).toBe(50000 + 22783);
    expect(gonzalo.advancedMinor).toBe(22784);
    expect(gonzalo.owedBackMinor).toBe(22783);
    expect(gonzalo.owedBackItems).toEqual([{ label: "Cama", amountMinor: 22783 }]);
    expect(gonzalo.toDepositMinor).toBe(gonzalo.shareMinor - 22784);
  });

  it("la devolución salda lo que la casa le debía (cuota 1 y 2) y no le sube el abono", () => {
    const sin = houseCycle(casa([cama], tope), "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    const con = houseCycle(casa([cama, devolucion(22783)], tope), "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    expect(sin.owedBackPendingMinor).toBe(2 * 22783);
    expect(con.owedBackPendingMinor).toBe(22783);
    expect(con.returnedMinor).toBe(0);
    expect(con.toDepositMinor).toBe(sin.toDepositMinor);
  });

  it("retomar la cuenta común desde el banco da por saldadas las cuotas de ciclos ya cerrados", () => {
    const base = casa([cama], tope);
    const retomada = { ...base, accounts: base.accounts.map((account) => account.id === "comun"
      ? { ...account, checkpoints: [{ id: "cp", date: "2026-12-12", at: now, balanceMinor: 66494 }] } : account) } as ProfileDocument;
    const gonzalo = houseCycle(retomada, "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    // Sólo la cuota de diciembre: la de noviembre quedó antes de empezar de cero.
    expect(gonzalo.owedBackPendingMinor).toBe(22783);
    expect(gonzalo.owedBackMinor).toBe(22783);
  });

  it("una cuota sin reparto propio se sigue descontando entera", () => {
    const lavadora = adelanto("lav", 72000, "2026-10-26", "servicios", G, { householdSpread: { count: 3, startCycle: "2026-11" }, note: "Lavadora" });
    const gonzalo = houseCycle(casa([lavadora], tope), "2026-12", members, "2026-12-12").members.find((row) => row.profileId === G)!;
    expect(gonzalo.advancedMinor).toBe(24000);
    expect(gonzalo.owedBackMinor).toBe(0);
  });
});
