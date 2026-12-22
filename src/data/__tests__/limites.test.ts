/* Límites de gasto y lo disponible con tarjeta (Gonzalo, 2026-12-22). Datos
 * inventados: sueldo el 28, tarjeta que cierra el 20 y se paga el 15. */
import { describe, expect, it } from "vitest";
import { availableLines } from "../../components/PersonalCycle";
import { limitNote } from "../../components/SpendLimits";
import { marcarRegistro } from "../../sync/camposMarcados";
import { buildReminders } from "../../lib/reminders";
import { afterExpense } from "../afterExpense";
import { cyclePlan, groupPlan } from "../groupPlan";
import { categoryExpenses, categoryHistory, limitPatch, limitsCrossed, limitUses, topSpending } from "../limits";
import { paydayOutlook } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { categoryLimitOn } from "../selectors";
import type { Category, ExpenseMovement, ProfileDocument, RecurringRule } from "../model";
import { account, card, emptyDoc, expense } from "./helpers";

const TODAY = "2026-12-18";
const category = (over: Partial<Category> & { id: string; name: string }): Category => ({ colorRole: "food", iconKey: "custom", updatedAt: 0, ...over } as Category);
const sueldo: RecurringRule = { id: "sueldo", label: "Sueldo", type: "income", amountMinor: 300_000, cadence: "monthly", dueDay: 28, accountId: "acc", sourceId: "empresa", startDate: "2026-12-28", updatedAt: 0 };
const compra = (amountMinor: number, over: Partial<ExpenseMovement> = {}) => expense({ amountMinor, accountId: "acc", categoryId: "delivery", date: "2026-12-10", behavior: "flexible", ...over });
const conTarjeta = (amountMinor: number, over: Partial<ExpenseMovement> = {}) => compra(amountMinor, { paymentMethod: "credit", accountId: undefined, cardId: "visa", cardCurrency: "PEN", ...over });
const libro = (movements: ExpenseMovement[] = [], over: Partial<ProfileDocument> = {}): ProfileDocument => emptyDoc({
  accounts: [account("acc", "PEN", 200_000)],
  creditCards: [card("visa", { closingDay: 20, dueDay: 15 })],
  recurringRules: [sueldo],
  categoryGroups: [{ id: "comida", name: "Comida", colorRole: "food", budgetMinor: 60_000, updatedAt: 0 }],
  categories: [category({ id: "delivery", name: "Delivery", groupId: "comida" }), category({ id: "libros", name: "Libros" })],
  movements,
  ...over
});
const vista = (doc: ProfileDocument, today = TODAY) => personalCycleView(doc, paydayOutlook(doc, today, "PEN"));

describe("lo disponible con tarjeta", () => {
  it("una compra con tarjeta baja lo disponible el mismo día aunque venza después del sueldo", () => {
    const antes = vista(libro());
    const despues = vista(libro([conTarjeta(18_000, { date: TODAY })]));
    expect(antes.untilDate).toBe("2026-12-27");
    expect(despues.laterCards).toMatchObject([{ date: "2027-01-15", amountMinor: 18_000 }]);
    expect(antes.availableMinor - despues.availableMinor).toBe(18_000);
  });

  it("con débito o con tarjeta queda lo mismo", () => {
    expect(vista(libro([conTarjeta(18_000)])).availableMinor).toBe(vista(libro([compra(18_000)])).availableMinor);
  });

  it("en cuotas sólo sale la próxima", () => {
    const view = vista(libro([conTarjeta(60_000, { installments: { count: 6, startMonth: "2026-12" } })]));
    expect(view.laterCardsMinor).toBe(10_000);
    expect(view.availableMinor).toBe(190_000);
  });

  it("al cerrar el estado no se suma la cuota siguiente, y adelantar el pago tampoco cambia nada", () => {
    const doc = libro([conTarjeta(60_000, { installments: { count: 6, startMonth: "2026-12" } })]);
    expect(vista(doc, "2026-12-18").availableMinor).toBe(190_000);
    expect(vista(doc, "2026-12-22").availableMinor).toBe(190_000);
    const pagado = { ...doc, movements: [...doc.movements, { kind: "transfer", id: "pago", amountMinor: 10_000, date: "2026-12-22", from: { kind: "account", id: "acc" }, to: { kind: "card", id: "visa" }, createdAt: 0, updatedAt: 0 } as never] };
    expect(vista(pagado, "2026-12-22").availableMinor).toBe(190_000);
  });

  it("dos compras sueltas en estados distintos se descuentan las dos", () => {
    expect(vista(libro([conTarjeta(5_000), conTarjeta(7_000, { date: "2026-12-21" })]), "2026-12-22").availableMinor).toBe(188_000);
  });

  it("lo que vence antes del sueldo no se descuenta dos veces", () => {
    // Comprado antes del cierre del 20 nov.; se paga el 15 dic.
    const view = vista(libro([conTarjeta(18_000, { date: "2026-11-10" })]), "2026-12-01");
    expect(view.laterCardsMinor).toBe(0);
    expect(view.availableMinor).toBe(182_000);
  });

  it("si las compras superan el dinero de hoy no inventa un faltante: lo deja para el próximo sueldo", () => {
    const view = vista(libro([conTarjeta(250_000)]));
    expect(view).toMatchObject({ availableMinor: 0, shortfallMinor: 0, uncoveredCardsMinor: 50_000, marginMinor: -50_000 });
  });

  it("las líneas de la tarjeta suman lo disponible, también con lo que queda para el sueldo", () => {
    for (const amount of [18_000, 250_000]) {
      const view = vista(libro([conTarjeta(amount)]));
      const suma = availableLines(view).reduce((total, line) => total + line.sign * line.amountMinor, 0);
      expect(suma + view.uncoveredCardsMinor).toBe(view.availableMinor);
    }
  });

  it("los dólares de la tarjeta entran al tipo de cambio declarado", () => {
    const doc = libro([conTarjeta(1_000, { cardCurrency: "USD" })], { creditCards: [card("visa", { closingDay: 20, dueDay: 15, currencies: ["PEN", "USD"] })] });
    doc.preferences = { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.7 }, asOf: "2026-12-01" } } as never;
    expect(vista(doc).laterCardsMinor).toBe(3_700);
  });

  it("comprar con tarjeta dentro de un grupo con monto no cambia lo que falta asignar", () => {
    const plan = (doc: ProfileDocument) => cyclePlan(doc, "2026-12", vista(doc), "PEN", TODAY).freeMinor;
    expect(plan(libro([conTarjeta(18_000)]))).toBe(plan(libro()));
  });
});

describe("mayores gastos", () => {
  const doc = libro([
    compra(20_000), conTarjeta(8_600, { date: "2026-12-12" }), compra(12_400, { date: "2026-11-09" }), compra(9_000, { date: "2026-11-25" }),
    compra(16_500, { categoryId: "libros" }), compra(90_000, { categoryId: "libros", behavior: "fixed" })
  ]);
  it("ordena por lo gastado, con cualquier medio y sin lo fijo", () => {
    const top = topSpending(doc, "PEN", TODAY);
    expect(top.rows.map((row) => [row.id, row.amountMinor, row.count])).toEqual([["delivery", 28_600, 2], ["libros", 16_500, 1]]);
    expect(top.totalMinor).toBe(45_100);
  });
  it("compara con el mismo día del ciclo pasado y nombra la que más subió sin límite", () => {
    const top = topSpending(doc, "PEN", TODAY);
    expect(top).toMatchObject({ previousMinor: 12_400, previousUntil: "2026-11-18", comparable: true });
    expect(top.rise?.id).toBe("libros");
    const conLimite = { ...doc, categories: doc.categories.map((c) => c.id === "libros" ? { ...c, budgetMinor: 50_000 } : c) };
    expect(topSpending(conLimite, "PEN", TODAY).rise?.id).toBe("delivery");
  });
  it("pagar la tarjeta no vuelve a contar", () => {
    const pagado = { ...doc, movements: [...doc.movements, { kind: "transfer", id: "pago", amountMinor: 8_600, date: TODAY, from: { kind: "account", id: "acc" }, to: { kind: "card", id: "visa" }, createdAt: 0, updatedAt: 0 } as never] };
    expect(topSpending(pagado, "PEN", TODAY).totalMinor).toBe(45_100);
  });
  const nota = (limitMinor: number, usedMinor: number) => { const note = limitNote({ limitMinor, usedMinor }, "PEN"); return { ...note, text: note.text.replace(/\u00a0/g, " ") }; };
  it("la nota dice lo que queda o por cuánto se pasó", () => {
    expect(nota(20_000, 16_500).text).toBe("Quedan S/ 35.00 de 200.00");
    expect(nota(20_000, 28_600)).toEqual({ text: "Límite pasado por S/ 86.00", over: true });
    expect(nota(0, 1).text).toBe("Sin límite");
  });
  it("los gastos de una categoría suman lo que dice la fila, del más grande al más chico", () => {
    const partido = libro([
      compra(20_000, { id: "a" }), conTarjeta(8_600, { id: "b", date: "2026-12-12" }), compra(12_400, { date: "2026-11-09" }),
      compra(10_000, { id: "c", date: "2026-12-05", categoryId: "libros", splits: [{ categoryId: "libros", amountMinor: 7_000 }, { categoryId: "delivery", amountMinor: 3_000 }] }),
      compra(2_000, { id: "d", date: "2026-12-14", refundOf: "a" }), compra(5_000, { id: "e", categoryId: "libros" })
    ]);
    const rows = categoryExpenses(partido, "delivery", "PEN", TODAY);
    expect(rows.map((row) => [row.id, row.amountMinor])).toEqual([["a", 20_000], ["b", 8_600], ["c", 3_000], ["d", -2_000]]);
    expect(rows.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(topSpending(partido, "PEN", TODAY).rows.find((row) => row.id === "delivery")?.usedMinor);
  });
  it("la historia trae los ciclos desde el primer registro", () => {
    expect(categoryHistory(doc, "delivery", "PEN", TODAY)).toMatchObject({
      cycles: [{ key: "2026-11", amountMinor: 21_400, count: 2 }, { key: "2026-12", amountMinor: 28_600, count: 2 }],
      averageMinor: 12_500, usedMinor: 28_600, previous: { key: "2026-11", amountMinor: 21_400 }, daysInCycle: 31
    });
  });
});

describe("el límite de una categoría", () => {
  const base = category({ id: "delivery", name: "Delivery", budgetMinor: 30_000 });
  it("puede empezar en el ciclo que viene sin tocar el que corre", () => {
    const next = { ...base, ...limitPatch(base, { amountMinor: 15_000, from: "next", alert: true }, libro(), TODAY) };
    expect([categoryLimitOn(next, "2026-12"), categoryLimitOn(next, "2027-01"), categoryLimitOn(next, "2027-02")]).toEqual([30_000, 15_000, 15_000]);
    const doc = libro([], { categories: [next] });
    expect(groupPlan(doc, "2027-01", "PEN", TODAY)[0]?.categories ?? []).toEqual([]);
    expect(limitUses(doc, "PEN", TODAY)[0].limitMinor).toBe(30_000);
    expect(limitUses(doc, "PEN", "2027-01-02")[0].limitMinor).toBe(15_000);
  });
  it("puesto para este ciclo, reemplaza al que esperaba", () => {
    const next = { ...base, budgetNext: { fromCycle: "2027-01", amountMinor: 15_000 } };
    const now = { ...next, ...limitPatch(next, { amountMinor: 20_000, from: "current", alert: false }, libro(), TODAY) };
    expect([categoryLimitOn(now, "2026-12"), categoryLimitOn(now, "2027-01")]).toEqual([20_000, 20_000]);
  });
  it("al sincronizar, los dos montos viajan juntos", () => {
    const marked = marcarRegistro({ ...base, updatedAt: 1 }, { ...base, budgetNext: { fromCycle: "2027-01", amountMinor: 1 }, updatedAt: 2 });
    expect(marked.fieldUpdatedAt).toEqual({ "*": 1, budgetMinor: 2 });
  });
  it("avisa al cruzar el 80 % y al pasarse, y no antes ni dos veces", () => {
    const doc = (spent: number) => libro([compra(spent)], { categories: [{ ...base, budgetAlert: true }] });
    const uses = (spent: number) => limitUses(doc(spent), "PEN", TODAY);
    expect(limitsCrossed(uses(20_000), uses(23_900))).toEqual([]);
    expect(limitsCrossed(uses(20_000), uses(24_000)).map((use) => use.id)).toEqual(["delivery"]);
    expect(limitsCrossed(uses(24_000), uses(29_000))).toEqual([]);
    expect(limitsCrossed(uses(29_000), uses(30_100))).toHaveLength(1);
    const ids = (spent: number) => buildReminders(doc(spent), TODAY).map((reminder) => reminder.id).filter((id) => id.startsWith("limite:"));
    expect([ids(20_000), ids(24_000), ids(31_000)]).toEqual([[], ["limite:delivery:2026-12:near"], ["limite:delivery:2026-12:over"]]);
  });
});

describe("después de este gasto", () => {
  const doc = libro([compra(16_500)], { categories: [category({ id: "delivery", name: "Delivery", groupId: "comida", budgetMinor: 20_000 }), category({ id: "libros", name: "Libros", groupId: "comida" })] });
  const context = { doc, view: vista(doc), limits: limitUses(doc, "PEN", TODAY), today: TODAY, cycleOf: (book: ProfileDocument) => vista(book) };
  const gasto = { amountMinor: 6_000, currency: "PEN", date: TODAY, categoryId: "delivery" };
  it("con tarjeta descuenta hoy y dice cuándo se paga", () => {
    const result = afterExpense(context, { ...gasto, source: { kind: "card", id: "visa" } });
    expect(result.limit).toMatchObject({ usedMinor: 16_500, limitMinor: 20_000, leftMinor: -2_500 });
    expect(result.available).toMatchObject({ addMinor: 6_000, leftMinor: 177_500, dueOn: "2027-01-15" });
  });
  it("lo que promete es lo que queda al guardarlo", () => {
    for (const installments of [1, 3]) {
      const promised = afterExpense(context, { ...gasto, source: { kind: "card", id: "visa" }, installments }).available!.leftMinor;
      const saved = libro([...doc.movements as ExpenseMovement[], conTarjeta(6_000, { date: TODAY, ...(installments > 1 ? { installments: { count: installments, startMonth: "2026-12" } } : {}) })]);
      expect(vista(saved).marginMinor).toBe(promised);
    }
  });
  it("un gasto fijo que esperaba su fecha no se descuenta dos veces", () => {
    const alquiler: RecurringRule = { id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 60_000, cadence: "monthly", dueDay: 19, accountId: "acc", categoryId: "libros", paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-19", updatedAt: 0 } as RecurringRule;
    const fijo = libro([], { recurringRules: [sueldo, alquiler] });
    const result = afterExpense({ ...context, doc: fijo, view: vista(fijo) }, { amountMinor: 60_000, currency: "PEN", date: TODAY, categoryId: "libros", behavior: "fixed", source: { kind: "account", id: "acc" } });
    expect(result.available).toMatchObject({ availableMinor: 140_000, addMinor: 0, chargeMinor: 60_000, leftMinor: 140_000 });
  });
  it("sin medio elegido lee sólo el límite, y sin límite propio, el del grupo", () => {
    expect(afterExpense(context, gasto).available).toBeUndefined();
    const groups = new Map([["comida", { amountMinor: 60_000, spentMinor: 16_500, name: "Comida" }]]);
    expect(afterExpense({ ...context, groups }, { ...gasto, categoryId: "libros", groupId: "comida" }).limit).toMatchObject({ name: "Comida", leftMinor: 37_500 });
  });
  it("un gasto de la casa o de otro ciclo no toca el límite", () => {
    expect(afterExpense(context, { ...gasto, forHousehold: true }).limit).toBeUndefined();
    expect(afterExpense(context, { ...gasto, date: "2026-11-30" }).limit).toBeUndefined();
  });
});
