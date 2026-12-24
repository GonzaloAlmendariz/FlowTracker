// Lo que Inicio responde primero (revamp, 2026-09-22): por categoría con su
// referencia, qué toca pagar pronto, y cuánto se debe.
import { describe, expect, it } from "vitest";
import { sameDayWindows } from "../dates";
import { cycleReference } from "../../components/Home";
import { categoryReading, debtReading, upcomingPayments } from "../readings";
import { cardDebt, totals } from "../selectors";
import type { Loan, RecurringRule } from "../model";
import { account, card, emptyDoc, expense, registrado, income } from "./helpers";

const sol = (n: number) => Math.round(n * 100);

describe("sameDayWindows — el ciclo pasado a la misma altura", () => {
  it("con ciclo del 25, el día 3 de este ciclo se compara con el día 3 del anterior", () => {
    // «2026-10» con inicio 25 es del 25-set al 24-oct.
    const w = sameDayWindows("2026-10", 25, "2026-09-27");
    expect(w.current).toEqual({ startDate: "2026-09-25", endDate: "2026-09-27" });
    expect(w.previous).toEqual({ monthKey: "2026-09", startDate: "2026-08-25", endDate: "2026-08-27" });
    expect(w.daysElapsed).toBe(3);
  });

  it("un ciclo cerrado se compara entero contra el anterior entero", () => {
    const w = sameDayWindows("2026-08", 1, "2026-09-10");
    expect(w.previous).toEqual({ monthKey: "2026-07", startDate: "2026-07-01", endDate: "2026-07-31" });
  });

  it("el tramo anterior no pasa de su propio cierre: el 31 de marzo contra febrero", () => {
    const w = sameDayWindows("2026-03", 1, "2026-03-30");
    expect(w.previous.endDate).toBe("2026-02-28");
  });

  it("un ciclo que no empieza no compara nada", () => {
    const w = sameDayWindows("2026-12", 1, "2026-09-10");
    expect(w.daysElapsed).toBe(0);
    expect(w.previous.endDate < w.previous.startDate).toBe(true);
  });
});

const rule = (over: Partial<RecurringRule>): RecurringRule => ({
  id: "r1", label: "Alquiler", type: "expense", amountMinor: sol(1_500), cadence: "monthly", dueDay: 20,
  startDate: "2026-01-01", categoryId: "housing", accountId: "a1", updatedAt: 0, ...over
});

describe("categoryReading — cuánto va por categoría y contra qué", () => {
  const base = () => emptyDoc({
    accounts: [account("a1", "PEN", sol(10_000))],
    categories: [
      { id: "food", name: "Comida", colorRole: "food", iconKey: "food", budgetMinor: sol(400), updatedAt: 0 },
      { id: "housing", name: "Casa", colorRole: "housing", iconKey: "housing", updatedAt: 0 },
      { id: "fun", name: "Salidas", colorRole: "leisure", iconKey: "leisure", budgetMinor: sol(100), updatedAt: 0 }
    ]
  });

  it("compara contra el ciclo pasado a la misma fecha, no contra el ciclo entero", () => {
    const doc = { ...base(), movements: [
      expense({ amountMinor: sol(50), date: "2026-08-03", accountId: "a1", categoryId: "food" }),
      expense({ amountMinor: sol(300), date: "2026-08-25", accountId: "a1", categoryId: "food" }), // después del día 10: no cuenta
      ...registrado("a1", "2026-08"),
      expense({ amountMinor: sol(80), date: "2026-09-04", accountId: "a1", categoryId: "food" })
    ] };
    const reading = categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10");
    const food = reading.rows.find((r) => r.id === "food")!;
    expect(food.amountMinor).toBe(sol(80));
    expect(food.previousToDateMinor).toBe(sol(50));
    expect(reading.comparable).toBe(true);
  });

  it("lo anotado para después de hoy no cuenta frente al ciclo pasado a la misma fecha", () => {
    const doc = { ...base(), movements: [
      expense({ amountMinor: sol(100), date: "2026-08-03", accountId: "a1", categoryId: "food" }),
      expense({ amountMinor: sol(1_500), date: "2026-08-30", accountId: "a1", categoryId: "housing" }),
      ...registrado("a1", "2026-08"),
      expense({ amountMinor: sol(100), date: "2026-09-04", accountId: "a1", categoryId: "food" }),
      expense({ amountMinor: sol(1_500), date: "2026-09-30", accountId: "a1", categoryId: "housing" })
    ] };
    const reading = categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10");
    expect(reading).toMatchObject({ totalMinor: sol(1_600), aheadMinor: sol(1_500), comparable: true });
    expect(cycleReference(reading)).toMatchObject({ direction: "flat" });
    // Un día de mayor gasto se dice, sin tono de falla.
    const conMas = { ...doc, movements: [...doc.movements, expense({ amountMinor: sol(300), date: "2026-09-10", accountId: "a1", categoryId: "food" })] };
    expect(cycleReference(categoryReading(conMas, "2026-09", "expense", "PEN", "2026-09-10"))).toMatchObject({ direction: "up", tone: "neutral" });
    // Con el ciclo cerrado se compara entero.
    expect(categoryReading(doc, "2026-09", "expense", "PEN", "2026-10-10").aheadMinor).toBe(0);
  });

  it("proyecta el cierre y no juzga a la categoría: el límite es de su grupo", () => {
    const doc = { ...base(), movements: [
      // Comida: S/ 200 en 10 días de 30, S/ 600 al cierre.
      expense({ amountMinor: sol(200), date: "2026-09-05", accountId: "a1", categoryId: "food" })
    ] };
    const rows = categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10").rows;
    expect(rows.find((r) => r.id === "food")).toMatchObject({ pace: "sin-presupuesto", budgetMinor: null, projectedMinor: sol(600) });
  });

  it("lo fijo no se extrapola: el alquiler del día 2 no se proyecta a quince alquileres", () => {
    const doc = { ...base(), movements: [
      expense({ amountMinor: sol(1_500), date: "2026-09-02", accountId: "a1", categoryId: "housing", behavior: "fixed" })
    ] };
    const housing = categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-02").rows.find((r) => r.id === "housing")!;
    expect(housing.projectedMinor).toBe(sol(1_500));
  });

  it("lo previsto que todavía no llega se muestra aparte y entra a la proyección", () => {
    const doc = { ...base(), recurringRules: [rule({})] };
    const housing = categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10").rows.find((r) => r.id === "housing")!;
    expect(housing).toMatchObject({ amountMinor: 0, pendingMinor: sol(1_500), projectedMinor: sol(1_500) });
    // Registrado el alquiler, deja de estar pendiente.
    const paid = { ...doc, movements: [expense({ amountMinor: sol(1_500), date: "2026-09-20", accountId: "a1", categoryId: "housing" })] };
    expect(categoryReading(paid, "2026-09", "expense", "PEN", "2026-09-21").rows.find((r) => r.id === "housing")?.pendingMinor).toBe(0);
  });

  it("la suma de las filas es el gasto del ciclo de `totals`: devoluciones, repartos y adelantos incluidos", () => {
    const original = expense({ id: "orig", amountMinor: sol(100), date: "2026-09-03", accountId: "a1", categoryId: "food" });
    const doc = { ...base(), movements: [
      original,
      expense({ amountMinor: sol(30), date: "2026-09-04", accountId: "a1", categoryId: "food", refundOf: "orig" }),
      expense({ amountMinor: sol(90), date: "2026-09-05", accountId: "a1", categoryId: "food", splits: [{ categoryId: "food", amountMinor: sol(60) }, { categoryId: "fun", amountMinor: sol(30) }] }),
      expense({ amountMinor: sol(500), date: "2026-09-06", paymentMethod: "credit", cardId: "c1", categoryId: "housing", advanceFor: "p-casa" } as never)
    ], creditCards: [card("c1")] };
    const reading = categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10");
    expect(reading.totalMinor).toBe(totals(doc, "2026-09").expenseAccrualMinor.PEN);
    expect(reading.totalMinor).toBe(sol(160));
  });

  it("el ingreso se lee por fuente, con su propio ciclo pasado", () => {
    const doc = { ...base(), movements: [
      income({ amountMinor: sol(2_900), date: "2026-08-01", accountId: "a1", sourceId: "sueldo" }),
      income({ amountMinor: sol(2_900), date: "2026-09-01", accountId: "a1", sourceId: "sueldo" }),
      income({ amountMinor: sol(500), date: "2026-09-08", accountId: "a1", sourceId: "freelance" })
    ] };
    const reading = categoryReading(doc, "2026-09", "income", "PEN", "2026-09-10");
    expect(reading.rows.map((r) => [r.id, r.amountMinor, r.previousToDateMinor])).toEqual([
      ["sueldo", sol(2_900), sol(2_900)],
      ["freelance", sol(500), 0]
    ]);
    expect(reading.rows.every((r) => r.pace === "sin-presupuesto" && r.projectedMinor === null)).toBe(true);
  });

  it("sin ciclo anterior no se compara: `comparable` es falso", () => {
    const doc = { ...base(), movements: [expense({ amountMinor: sol(10), date: "2026-09-05", accountId: "a1", categoryId: "food" })] };
    expect(categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10").comparable).toBe(false);
  });
});

describe("upcomingPayments — qué toca pagar pronto", () => {
  const loan: Loan = {
    id: "l1", name: "Préstamo auto", currency: "PEN", openingBalanceMinor: sol(10_000), openingAsOf: "2026-09-01",
    installmentMinor: sol(800), dueDay: 28, colorRole: "debt", iconKey: "bank", updatedAt: 0
  };

  it("junta el estado de la tarjeta, la cuota del préstamo y la regla pagada desde una cuenta, por fecha", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", sol(5_000))],
      creditCards: [card("Visa", { closingDay: 15, dueDay: 5 })],
      loans: [loan],
      recurringRules: [
        rule({ id: "agua", label: "Agua", amountMinor: sol(70), dueDay: 25, categoryId: "services", startDate: "2026-09-01" }),
        rule({ id: "netflix", label: "Netflix", amountMinor: sol(45), dueDay: 22, paymentMethod: "credit", cardId: "Visa", accountId: undefined, categoryId: "fun" })
      ],
      movements: [expense({ amountMinor: sol(300), date: "2026-09-10", paymentMethod: "credit", cardId: "Visa", categoryId: "food" })]
    });
    const list = upcomingPayments(doc, "2026-09-20", 30);
    expect(list.map((p) => [p.kind, p.label, p.date])).toEqual([
      ["recurrente", "Agua", "2026-09-25"],
      ["prestamo", "Préstamo auto", "2026-09-28"],
      ["tarjeta", "Visa", "2026-10-05"]
    ]);
    expect(list.find((p) => p.kind === "tarjeta")).toMatchObject({ amountMinor: sol(300), currency: "PEN", daysAway: 15 });
  });

  it("una regla pagada con tarjeta no se cuenta dos veces: viaja en el estado de cuenta", () => {
    const doc = emptyDoc({
      creditCards: [card("Visa")],
      recurringRules: [rule({ id: "n", label: "Netflix", paymentMethod: "credit", cardId: "Visa", accountId: undefined, dueDay: 25 })]
    });
    expect(upcomingPayments(doc, "2026-09-20", 30).some((p) => p.label === "Netflix")).toBe(false);
  });
});

describe("debtReading — cuánto debes", () => {
  it("este mes + el próximo + más adelante = la deuda de la tarjeta, y los préstamos suman aparte", () => {
    const doc = emptyDoc({
      accounts: [account("a1")],
      creditCards: [card("Visa", { closingDay: 15, dueDay: 5 })],
      loans: [{ id: "l1", name: "Auto", currency: "PEN", openingBalanceMinor: sol(2_000), openingAsOf: "2026-01-01", installmentMinor: sol(100), dueDay: 10, colorRole: "debt", iconKey: "bank", updatedAt: 0 }],
      movements: [
        expense({ amountMinor: sol(300), date: "2026-09-10", paymentMethod: "credit", cardId: "Visa", categoryId: "food" }),
        expense({ amountMinor: sol(120), date: "2026-09-18", paymentMethod: "credit", cardId: "Visa", categoryId: "food" }),
        expense({ amountMinor: sol(600), date: "2026-09-18", paymentMethod: "credit", cardId: "Visa", categoryId: "food", installments: { count: 3, startMonth: "2026-10" } })
      ]
    });
    const [pen] = debtReading(doc, "2026-09-20").byCurrency;
    expect(pen.thisMonthMinor).toBe(sol(300));
    expect(pen.thisMonthMinor + pen.nextMonthMinor + pen.laterMinor).toBe(cardDebt(doc, "Visa", "2026-09-20", "PEN"));
    expect(pen.cardsMinor).toBe(cardDebt(doc, "Visa", "2026-09-20", "PEN"));
    expect(pen.loansMinor).toBeGreaterThan(0);
    expect(pen.totalMinor).toBe(pen.cardsMinor + pen.loansMinor);
  });
});

describe("el visor de Inicio filtra por cuenta o tarjeta", () => {
  const doc = emptyDoc({
    accounts: [account("a1"), account("a2")],
    creditCards: [card("Visa", { closingDay: 15, dueDay: 5 }), card("Master", { closingDay: 15, dueDay: 5 })],
    movements: [
      expense({ amountMinor: sol(10), date: "2026-09-03", accountId: "a1", categoryId: "food" }),
      expense({ amountMinor: sol(20), date: "2026-09-04", accountId: "a2", categoryId: "food" }),
      expense({ amountMinor: sol(40), date: "2026-09-05", paymentMethod: "credit", cardId: "Visa", categoryId: "food" }),
      expense({ amountMinor: sol(80), date: "2026-09-06", paymentMethod: "credit", cardId: "Master", categoryId: "food" }),
      income({ amountMinor: sol(500), date: "2026-09-01", accountId: "a2", sourceId: "sueldo" })
    ]
  });

  it("una cuenta ve su débito; una tarjeta, sus cargos; sin filtro, todo", () => {
    expect(categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10").totalMinor).toBe(sol(150));
    expect(categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10", { accountId: "a1" }).totalMinor).toBe(sol(10));
    expect(categoryReading(doc, "2026-09", "expense", "PEN", "2026-09-10", { cardId: "Visa" }).totalMinor).toBe(sol(40));
    expect(categoryReading(doc, "2026-09", "income", "PEN", "2026-09-10", { accountId: "a2" }).totalMinor).toBe(sol(500));
    expect(categoryReading(doc, "2026-09", "income", "PEN", "2026-09-10", { cardId: "Visa" }).totalMinor).toBe(0);
  });

  it("la deuda de una tarjeta es sólo la suya", () => {
    const all = debtReading(doc, "2026-09-20").byCurrency[0];
    const visa = debtReading(doc, "2026-09-20", "Visa").byCurrency[0];
    expect(visa.cardsMinor).toBe(cardDebt(doc, "Visa", undefined, "PEN"));
    expect(all.cardsMinor).toBe(visa.cardsMinor + cardDebt(doc, "Master", undefined, "PEN"));
  });
});


/* Revamp F10: la lavadora en cuotas, a nombre de uno pero de la casa. El plan
 * de la casa la cuenta por SU cuota en cada ciclo; «En qué se gastó» tiene que
 * decir lo mismo, o las dos pantallas se contradicen justo una al lado de otra. */
describe("categoryReading — un gasto repartido de la casa pesa su cuota", () => {
  const lavadora = { ...expense({ amountMinor: sol(2_279.01), date: "2026-09-01", categoryId: "hogar", accountId: "a1" }), householdSpread: { count: 3, startCycle: "2026-09" } };
  const doc = emptyDoc({ accounts: [account("a1", "PEN", 0)], movements: [lavadora] });

  it("cada ciclo que dura cuenta una cuota, y las tres suman la compra", () => {
    const cuotas = ["2026-09", "2026-10", "2026-11"].map((key) => categoryReading(doc, key, "expense", "PEN", "2026-12-15").rows.find((r) => r.id === "hogar")?.amountMinor ?? 0);
    expect(cuotas.every((c) => c > 0 && c < sol(800))).toBe(true);
    expect(cuotas.reduce((a, b) => a + b, 0)).toBe(sol(2_279.01));
  });

  it("antes y después de sus ciclos no pesa nada", () => {
    expect(categoryReading(doc, "2026-12", "expense", "PEN", "2026-12-15").rows.find((r) => r.id === "hogar")?.amountMinor ?? 0).toBe(0);
  });
});
