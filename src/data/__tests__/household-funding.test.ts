import { describe, expect, it } from "vitest";
import { householdFunding, householdFund, householdPositions } from "../selectors";
import type { ProfileDocument } from "../model";

const now = 1;
const members = ["yo", "renzo"];

const casa = (over: Partial<ProfileDocument> = {}): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], categoryGroups: [], movements: [],
  recurringRules: [], householdPlan: [],
  categories: [{ id: "h-alq", name: "Alquiler", colorRole: "housing", iconKey: "housing", updatedAt: now }],
  accounts: [{ id: "comun", name: "Común", kind: "bank" as const, liquidity: "sueldo" as const, currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "savings" as const, iconKey: "bank" as const, holderProfileIds: members, updatedAt: now }],
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now,
    householdSplitRule: [{ profileId: "renzo", capMinor: 50000 }] },
  meta: { updatedAt: now, schemaVersion: 3 as const },
  ...over
} as unknown as ProfileDocument);

const linea = (label: string, plannedMinor: number) => ({
  id: `pl-${label}`, cycle: "2026-09", label, plannedMinor, included: true, updatedAt: now
});

const gasto = (id: string, amountMinor: number) => ({
  kind: "expense" as const, id, amountMinor, date: "2026-09-10", paymentMethod: "debit" as const,
  accountId: "comun", categoryId: "h-alq", behavior: "fixed" as const, createdAt: now, updatedAt: now
});

const abono = (id: string, profileId: string, amountMinor: number) => ({
  kind: "transfer" as const, id, amountMinor, date: "2026-09-03",
  from: { kind: "account" as const, id: profileId, profileId }, to: { kind: "account" as const, id: "comun" },
  createdAt: now, updatedAt: now
});

describe("cuánto pone cada uno este ciclo", () => {
  /* El requisito literal: «Renzo da 500 (lo que puede por ahora) y yo doy lo
     que falta». El tope es techo, no cuota. */
  it("con plan 2.000 y tope 500, Renzo pone 500 y Gonzalo 1.500", () => {
    const funding = householdFunding(casa({ householdPlan: [linea("plan", 200000)] }), "2026-09", members);

    expect(funding.targetMinor).toBe(200000);
    expect(funding.members.find((m) => m.profileId === "renzo")?.dueMinor).toBe(50000);
    expect(funding.members.find((m) => m.profileId === "yo")?.dueMinor).toBe(150000);
  });

  /* Y si la casa se pasa, no se le vuelve a pedir a nadie: el exceso sale de la
     reserva. Textual, 2026-09-22: «puede ser que algunos terminen costando más
     o menos pero eso se queda en la cuenta como reserva o sirve para pagar algo
     adicional». Antes el objetivo subía a lo real y la diferencia caía entera
     en quien no tiene tope, reabriendo el reparto a media carrera. */
  it("si lo real sube a 2.300, el reparto no se mueve y el exceso sale de la reserva", () => {
    const doc = casa({ householdPlan: [linea("plan", 200000)], movements: [gasto("g1", 230000)] });
    const funding = householdFunding(doc, "2026-09", members);

    expect(funding.targetMinor).toBe(200000);
    expect(funding.beyondPlanMinor).toBe(30000);
    expect(funding.members.find((m) => m.profileId === "renzo")?.dueMinor).toBe(50000);
    expect(funding.members.find((m) => m.profileId === "yo")?.dueMinor).toBe(150000);
  });

  /* Sin plan no hay nada que repartir salvo lo que costó, y ahí sí manda el
     real: el tope sigue siendo techo y el resto cae en quien no lo tiene. */
  it("sin plan, se reparte lo que costó", () => {
    const doc = casa({ movements: [gasto("g1", 230000)] });
    const funding = householdFunding(doc, "2026-09", members);

    expect(funding.targetMinor).toBe(230000);
    expect(funding.beyondPlanMinor).toBe(0);
    expect(funding.members.find((m) => m.profileId === "yo")?.dueMinor).toBe(180000);
  });

  /* Al revés no se compensa: bajar lo que falta poner porque un mes salió
     barato vaciaría el fondo antes de que exista. */
  it("si se gastó menos, el objetivo sigue siendo el plan", () => {
    const doc = casa({ householdPlan: [linea("plan", 200000)], movements: [gasto("g1", 170000)] });
    expect(householdFunding(doc, "2026-09", members).targetMinor).toBe(200000);
  });

  it("lo depositado descuenta de lo que falta, y nunca deja un negativo", () => {
    const doc = casa({ householdPlan: [linea("plan", 200000)], movements: [abono("a1", "renzo", 80000)] });
    const renzo = householdFunding(doc, "2026-09", members).members.find((m) => m.profileId === "renzo")!;

    expect(renzo.depositedMinor).toBe(80000);
    expect(renzo.missingMinor).toBe(0);
  });

  /* Sin esto el reparto pierde o inventa céntimos, que es lo que hacía la
     versión por gasto. */
  it("la suma de lo que le toca a cada uno es exactamente el objetivo", () => {
    for (const total of [100001, 33333, 7, 199999]) {
      const funding = householdFunding(casa({ householdPlan: [linea("plan", total)] }), "2026-09", members);
      expect(funding.members.reduce((sum, m) => sum + m.dueMinor, 0)).toBe(total);
    }
  });

  it("sin plan y sin gasto no hay nada que fondear, y no dice cero sobre nada", () => {
    const funding = householdFunding(casa(), "2026-09", members);
    expect(funding).toMatchObject({ targetMinor: 0, missingMinor: 0, surplusMinor: 0 });
  });
});

describe("el sobrante es fondo de la casa, no plata que devolver", () => {
  it("con 2.000 puestos y 1.700 gastados, falta 0 y sobran 300", () => {
    const doc = casa({
      householdPlan: [linea("plan", 200000)],
      movements: [abono("a1", "renzo", 50000), abono("a2", "yo", 150000), gasto("g1", 170000)]
    });
    const funding = householdFunding(doc, "2026-09", members);

    expect(funding.missingMinor).toBe(0);
    expect(funding.surplusMinor).toBe(30000);
  });

  /* El fondo descuenta lo que todavía está por pagar: un saldo que ya tiene
     dueño no es ahorro. */
  it("el fondo es el saldo común menos lo que queda por pagar del ciclo", () => {
    const doc = casa({
      householdPlan: [linea("plan", 200000)],
      movements: [abono("a1", "renzo", 50000), abono("a2", "yo", 150000), gasto("g1", 170000)]
    });
    expect(householdFund(doc, "2026-09", members, "2026-09-30")).toEqual({ balanceMinor: 30000, pendingMinor: 30000, fundMinor: 0 });
  });

  /* El defecto que se vio en pantalla: la casa decía haber ahorrado 200 cuando
     esos 200 eran exactamente lo que hacía falta para cubrir lo que un miembro
     puso de su bolsillo. Lo adelantado también está por pagar. */
  it("no llama ahorro a lo que hace falta para cubrir lo que alguien puso de su bolsillo", () => {
    const doc = casa({
      householdPlan: [linea("plan", 170000)],
      movements: [
        abono("a1", "renzo", 50000), abono("a2", "yo", 150000), gasto("g1", 170000),
        // Gonzalo pone 400 de su bolsillo contra la caja de la casa.
        { kind: "expense" as const, id: "g2", amountMinor: 40000, date: "2026-09-12", paymentMethod: "debit" as const,
          accountId: "caja", categoryId: "h-alq", behavior: "flexible" as const, paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
        { kind: "transfer" as const, id: "g2b", amountMinor: 40000, date: "2026-09-12", linkId: "L1",
          from: { kind: "account" as const, id: "yo", profileId: "yo" }, to: { kind: "account" as const, id: "caja" }, createdAt: now, updatedAt: now }
      ],
      accounts: [
        { id: "comun", name: "Común", kind: "bank" as const, liquidity: "sueldo" as const, currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "savings" as const, iconKey: "bank" as const, holderProfileIds: members, updatedAt: now },
        { id: "caja", name: "Caja", kind: "cash" as const, liquidity: "caja" as const, currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "other" as const, iconKey: "cash" as const, holderProfileIds: members, updatedAt: now }
      ]
    });
    const fund = householdFund(doc, "2026-09", members, "2026-09-30");

    expect(fund.balanceMinor).toBe(30000);
    expect(fund.pendingMinor).toBeGreaterThanOrEqual(30000);
    expect(fund.fundMinor).toBe(0);
  });

  it("pagado todo el plan, lo que queda en la común es fondo", () => {
    const doc = casa({
      householdPlan: [linea("plan", 170000)],
      movements: [abono("a1", "renzo", 50000), abono("a2", "yo", 150000), gasto("g1", 170000)]
    });
    expect(householdFund(doc, "2026-09", members, "2026-09-30").fundMinor).toBe(30000);
  });
});

/* El único control de que la casa no inventa ni destruye dinero. Sigue siendo
 * cierto bajo el modelo nuevo: cambiarle la cara no puede romperlo. */
describe("la identidad vieja sigue cerrando bajo las lecturas nuevas", () => {
  it("Σ posiciones = saldo de la cuenta común + saldo de la caja", () => {
    const doc = casa({
      householdPlan: [linea("plan", 200000)],
      movements: [abono("a1", "renzo", 50000), abono("a2", "yo", 150000), gasto("g1", 170000)]
    });
    const positions = householdPositions(doc, members, "2026-09-30");
    const suma = positions.reduce((total, position) => total + position.positionMinor, 0);
    expect(suma).toBe(householdFund(doc, "2026-09", members, "2026-09-30").balanceMinor);
  });
});
