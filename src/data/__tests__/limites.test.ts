/* Límites de gasto y lo disponible con tarjeta (Gonzalo, 2026-12-22). Datos
 * inventados: sueldo el 28, tarjeta que cierra el 20 y se paga el 15. */
import { describe, expect, it } from "vitest";
import { availableLines } from "../../components/PersonalCycle";
import { limitNote } from "../../components/SpendLimits";
import { marcarRegistro } from "../../sync/camposMarcados";
import { buildReminders } from "../../lib/reminders";
import { afterExpense } from "../afterExpense";
import { cyclePlan, groupAmount, groupPlan } from "../groupPlan";
import { categoryExpenses, categoryHistory, groupAlert, groupLimitPatch, groupMembers, groupUsedMinor, limitPatch, limitsCrossed, limitUses, topSpending } from "../limits";
import { paydayOutlook } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { categoryLimitOn, groupLimitOn } from "../selectors";
import type { Category, ExpenseMovement, ProfileDocument, RecurringRule } from "../model";
import { account, card, emptyDoc, expense, registrado } from "./helpers";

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

const sinSueldo = (movements: ExpenseMovement[], over: Partial<ProfileDocument> = {}) => libro(movements, { recurringRules: [], preferences: { ...emptyDoc().preferences, startDayOfMonth: 28 }, ...over });

describe("lo disponible con tarjeta", () => {
  it("con sueldo, una compra que paga ese sueldo no baja lo disponible: baja su capacidad de pago", () => {
    const antes = vista(libro());
    const despues = vista(libro([conTarjeta(18_000, { date: TODAY })]));
    expect(antes.untilDate).toBe("2026-12-27");
    expect(despues.availableMinor).toBe(antes.availableMinor);
    expect(antes.capacity!.stages[0].amountMinor - despues.capacity!.stages[0].amountMinor).toBe(18_000);
  });

  it("lo que supera el sueldo que lo paga sí baja lo disponible, y sólo en el exceso", () => {
    // 2,000 en la cuenta + 3,000 de sueldo; se compran 3,500: faltan 500 del dinero de hoy.
    const view = vista(libro([conTarjeta(350_000)]));
    expect(view).toMatchObject({ availableMinor: 150_000, reservedMinor: 50_000, shortfallMinor: 0 });
    expect(vista(libro([conTarjeta(550_000)]))).toMatchObject({ availableMinor: 0, marginMinor: -50_000 });
  });

  it("las líneas de la tarjeta suman lo disponible, con y sin exceso, con y sin sueldo", () => {
    for (const make of [libro, sinSueldo]) for (const amount of [18_000, 250_000, 350_000, 550_000]) {
      const view = vista(make([conTarjeta(amount)]));
      const suma = availableLines(view).reduce((total, line) => total + line.sign * line.amountMinor, 0);
      expect(suma + view.uncoveredCardsMinor).toBe(view.availableMinor);
    }
  });

  it("lo que sale va por fecha, con la fecha de cada pago", () => {
    const view = vista(libro([conTarjeta(18_000, { date: "2026-11-10" })]), "2026-12-01");
    const pago = view.path.find((row) => row.kind === "card")!;
    const conPagos = (path: typeof view.path) => availableLines({ ...view, path }).filter((line) => line.sign < 0).map((line) => [line.kind, line.when]);
    const abono = { ...pago, id: "casa", kind: "house" as const, label: "Abono", date: "2026-12-10" };
    const fijo = (id: string, date: string) => ({ ...pago, id, kind: "fixed" as const, label: id, date });
    // El abono del 10 va antes que la tarjeta del 15; los fijos, por el primero.
    expect(conPagos([fijo("luz", "2026-12-20"), pago, fijo("agua", "2026-12-12"), abono])).toEqual([["house", "10 dic."], ["fixed", "12 dic. al 20 dic."], ["card", "15 dic."]]);
    expect(conPagos([{ ...fijo("luz", "2026-12-01"), overdue: true }, fijo("agua", "2026-12-12")])).toEqual([["fixed", "Vencido y 12 dic."]]);
    // Con más de tres pagos de tarjeta van en una sola fila.
    expect(conPagos(["a", "b", "c", "d"].map((id, index) => ({ ...pago, id, date: `2026-12-0${index + 2}` })))).toEqual([["card", "2 dic. al 5 dic."]]);
  });

  it("lo que vence antes del sueldo se descuenta una vez", () => {
    // Comprado antes del cierre del 20 nov.; se paga el 15 dic.
    expect(vista(libro([conTarjeta(18_000, { date: "2026-11-10" })]), "2026-12-01").availableMinor).toBe(182_000);
  });

  it("sin sueldo declarado no hay quién la pague después: baja el mismo día, y en cuotas sólo la próxima", () => {
    expect(vista(sinSueldo([conTarjeta(18_000)]))).toMatchObject({ capacity: null, availableMinor: 182_000, laterCardsMinor: 18_000 });
    const cuotas = sinSueldo([conTarjeta(60_000, { installments: { count: 6, startMonth: "2026-12" } })]);
    expect(vista(cuotas, "2026-12-18").availableMinor).toBe(190_000);
    expect(vista(cuotas, "2026-12-22").availableMinor).toBe(190_000);
    expect(vista(sinSueldo([conTarjeta(250_000)]))).toMatchObject({ availableMinor: 0, shortfallMinor: 0, uncoveredCardsMinor: 50_000 });
  });

  it("sin sueldo, los dólares de la tarjeta entran al tipo de cambio declarado", () => {
    const doc = sinSueldo([conTarjeta(1_000, { cardCurrency: "USD" })], { creditCards: [card("visa", { closingDay: 20, dueDay: 15, currencies: ["PEN", "USD"] })] });
    doc.preferences = { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.7 }, asOf: "2026-12-01" } } as never;
    expect(vista(doc).laterCardsMinor).toBe(3_700);
  });

  it("por asignar es lo disponible menos lo que queda en cada grupo", () => {
    // Lo comprado con tarjeta ya ocupó su parte del grupo y no sale del dinero de hoy.
    const plan = (doc: ProfileDocument) => cyclePlan(doc, "2026-12", vista(doc), "PEN", TODAY);
    for (const doc of [libro(), libro([conTarjeta(18_000)])]) {
      const { freeMinor, availableMinor, groups } = plan(doc);
      expect(freeMinor).toBe(availableMinor - groups.reduce((sum, group) => sum + Math.max(0, group.leftMinor), 0));
    }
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
  it("un gasto anotado con fecha futura no cuenta al comparar con el mismo día del ciclo pasado", () => {
    const base = { ...doc, movements: [...doc.movements, ...registrado("acc", "2026-10", "2026-11")] };
    const futuro = topSpending({ ...base, movements: [...base.movements, compra(70_000, { date: "2026-12-24" })] }, "PEN", TODAY);
    expect(futuro).toMatchObject({ totalMinor: 115_100, toDateMinor: 45_100 });
    expect(futuro.rows[0]).toMatchObject({ id: "delivery", amountMinor: 98_600, toDateMinor: 28_600 });
  });
  it("compara con el mismo día del ciclo pasado y nombra la que más subió en un grupo sin límite", () => {
    const enGrupos = (limite?: number) => ({
      ...doc,
      movements: [...doc.movements, ...registrado("acc", "2026-10", "2026-11")],
      categoryGroups: [{ id: "comida", name: "Comida", colorRole: "food" as const, updatedAt: 0 }, { id: "ocio", name: "Ocio", colorRole: "leisure" as const, budgetMinor: limite, updatedAt: 0 }],
      categories: doc.categories.map((c) => c.id === "libros" ? { ...c, groupId: "ocio" } : c)
    });
    const top = topSpending(enGrupos(), "PEN", TODAY);
    expect(top).toMatchObject({ previousMinor: 12_400, previousUntil: "2026-11-18", comparable: true });
    expect(top.rise?.id).toBe("libros");
    const conLimite = topSpending(enGrupos(150_000), "PEN", TODAY);
    expect(conLimite.rise?.id).toBe("delivery");
    // Lo fijo también cuenta contra el límite del grupo.
    expect(conLimite.rows.find((row) => row.id === "libros")?.limit).toMatchObject({ groupId: "ocio", limitMinor: 150_000, usedMinor: 106_500 });
  });
  it("pagar la tarjeta no vuelve a contar", () => {
    const pagado = { ...doc, movements: [...doc.movements, { kind: "transfer", id: "pago", amountMinor: 8_600, date: TODAY, from: { kind: "account", id: "acc" }, to: { kind: "card", id: "visa" }, createdAt: 0, updatedAt: 0 } as never] };
    expect(topSpending(pagado, "PEN", TODAY).totalMinor).toBe(45_100);
  });
  const nota = (limitMinor: number, usedMinor: number) => { const note = limitNote({ limitMinor, usedMinor }, "PEN"); return { ...note, text: note.text.replace(/\u00a0/g, " ") }; };
  it("la nota dice lo que queda o por cuánto se pasó", () => {
    expect(nota(20_000, 16_500).text).toBe("Saldo: S/ 35.00 de 200.00");
    expect(nota(20_000, 28_600)).toEqual({ text: "Exceso: S/ 86.00", over: true });
    expect(limitNote({ limitMinor: 20_000, usedMinor: 16_500, projectedMinor: 24_049 }, "PEN")).toEqual({ text: "Exceso previsto S/ 40", over: true });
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
    expect(rows.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(topSpending(partido, "PEN", TODAY).rows.find((row) => row.id === "delivery")?.amountMinor);
  });
  it("la historia trae los ciclos desde el primer registro", () => {
    expect(categoryHistory(doc, "delivery", "PEN", TODAY)).toMatchObject({
      cycles: [{ key: "2026-11", amountMinor: 21_400, count: 2 }, { key: "2026-12", amountMinor: 28_600, count: 2 }],
      averageMinor: 12_500, usedMinor: 28_600, previous: { key: "2026-11", amountMinor: 21_400 }, daysInCycle: 31
    });
  });
});

describe("el límite guardado en una categoría vale para su grupo", () => {
  const base = category({ id: "delivery", name: "Delivery", groupId: "comida", budgetMinor: 30_000 });
  const sinMonto = { categoryGroups: [{ id: "comida", name: "Comida", colorRole: "food" as const, updatedAt: 0 }] };
  it("puede empezar en el ciclo que viene sin tocar el que corre", () => {
    const next = { ...base, ...limitPatch(base, { amountMinor: 15_000, from: "next", alert: true }, libro(), TODAY) };
    expect([categoryLimitOn(next, "2026-12"), categoryLimitOn(next, "2027-01"), categoryLimitOn(next, "2027-02")]).toEqual([30_000, 15_000, 15_000]);
    const doc = libro([], { ...sinMonto, categories: [next] });
    expect(limitUses(doc, "PEN", TODAY)[0].limitMinor).toBe(30_000);
    expect(limitUses(doc, "PEN", "2027-01-02")[0].limitMinor).toBe(15_000);
  });
  it("puesto para este ciclo, conserva el programado", () => {
    const next = { ...base, budgetNext: { fromCycle: "2027-01", amountMinor: 15_000 } };
    const now = { ...next, ...limitPatch(next, { amountMinor: 20_000, from: "current", alert: false }, libro(), TODAY) };
    expect([categoryLimitOn(now, "2026-12"), categoryLimitOn(now, "2027-01")]).toEqual([20_000, 15_000]);
  });
  it("al sincronizar, los dos montos viajan juntos", () => {
    const marked = marcarRegistro({ ...base, updatedAt: 1 }, { ...base, budgetNext: { fromCycle: "2027-01", amountMinor: 1 }, updatedAt: 2 });
    expect(marked.fieldUpdatedAt).toEqual({ "*": 1, budgetMinor: 2 });
  });
  it("avisa al cruzar el 80 % y al pasarse, y no antes ni dos veces", () => {
    const doc = (spent: number) => libro([compra(spent)], { ...sinMonto, categories: [{ ...base, budgetAlert: true }] });
    const uses = (spent: number) => limitUses(doc(spent), "PEN", TODAY);
    expect(limitsCrossed(uses(20_000), uses(23_900))).toEqual([]);
    expect(limitsCrossed(uses(20_000), uses(24_000)).map((use) => use.id)).toEqual(["comida"]);
    expect(limitsCrossed(uses(24_000), uses(29_000))).toEqual([]);
    expect(limitsCrossed(uses(29_000), uses(30_100))).toHaveLength(1);
    const ids = (spent: number) => buildReminders(doc(spent), TODAY).map((reminder) => reminder.id).filter((id) => id.startsWith("limite:"));
    expect([ids(20_000), ids(24_000), ids(31_000)]).toEqual([[], ["limite:comida:2026-12:near"], ["limite:comida:2026-12:over"]]);
  });
});

describe("el aviso y las devoluciones de un grupo", () => {
  const conAviso = libro([], { categoryGroups: [{ id: "comida", name: "Comida", colorRole: "food", updatedAt: 0 }], categories: [category({ id: "delivery", name: "Delivery", groupId: "comida", budgetMinor: 30_000, budgetAlert: true }), category({ id: "mercado", name: "Mercado", groupId: "comida" })] });
  it("apagado en el grupo, no vuelve por el de una categoría", () => {
    expect(groupAlert(conAviso, "comida")).toBe(true);
    for (const from of ["current", "next"] as const) {
      const patch = groupLimitPatch(conAviso, "comida", { amountMinor: 30_000, from, alert: false }, TODAY);
      expect(groupAlert({ ...conAviso, categoryGroups: [{ ...conAviso.categoryGroups[0], ...patch }] }, "comida")).toBe(false);
    }
  });
  it("lo devuelto en una categoría resta del gasto de su grupo", () => {
    const doc = { ...conAviso, movements: [compra(10_000), compra(5_000, { date: "2026-11-10", categoryId: "mercado", id: "vieja" }), compra(5_000, { categoryId: "mercado", refundOf: "vieja" })] };
    expect(groupUsedMinor(doc, "comida", new Map([["delivery", 10_000], ["mercado", -5_000]]))).toBe(5_000);
    expect(limitUses(doc, "PEN", TODAY)[0].usedMinor).toBe(5_000);
  });
});

describe("después de este gasto", () => {
  const doc = libro([compra(16_500)], { categoryGroups: [{ id: "comida", name: "Comida", colorRole: "food", budgetMinor: 20_000, updatedAt: 0 }], categories: [category({ id: "delivery", name: "Delivery", groupId: "comida" }), category({ id: "libros", name: "Libros", groupId: "comida" })] });
  const context = { doc, view: vista(doc), limits: limitUses(doc, "PEN", TODAY), today: TODAY, cycleOf: (book: ProfileDocument) => vista(book) };
  const gasto = { amountMinor: 6_000, currency: "PEN", date: TODAY, categoryId: "delivery", groupId: "comida" };
  it("con tarjeta descuenta del sueldo que la paga y dice cuándo", () => {
    const result = afterExpense(context, { ...gasto, source: { kind: "card", id: "visa" } });
    expect(result.limit).toMatchObject({ usedMinor: 16_500, limitMinor: 20_000, leftMinor: -2_500 });
    expect(result.available).toMatchObject({ addMinor: 0, leftMinor: 183_500, dueOn: "2027-01-15" });
    expect(result.capacity).toMatchObject({ monthKey: "2027-01", addMinor: 6_000, leftMinor: context.view.capacity!.stages[0].marginMinor - 6_000, payOn: "2027-01-15" });
  });
  it("lo que promete es lo que queda al guardarlo", () => {
    for (const installments of [1, 3]) {
      const promised = afterExpense(context, { ...gasto, source: { kind: "card", id: "visa" }, installments });
      const saved = libro([...doc.movements as ExpenseMovement[], conTarjeta(6_000, { date: TODAY, ...(installments > 1 ? { installments: { count: installments, startMonth: "2026-12" } } : {}) })]);
      expect(vista(saved).marginMinor).toBe(promised.available!.leftMinor);
      expect(vista(saved).capacity!.stages[0].marginMinor).toBe(promised.capacity!.leftMinor);
    }
  });
  it("un gasto fijo que esperaba su fecha no se descuenta dos veces", () => {
    const alquiler: RecurringRule = { id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 60_000, cadence: "monthly", dueDay: 19, accountId: "acc", categoryId: "libros", paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-19", updatedAt: 0 } as RecurringRule;
    const fijo = libro([], { recurringRules: [sueldo, alquiler] });
    const result = afterExpense({ ...context, doc: fijo, view: vista(fijo) }, { amountMinor: 60_000, currency: "PEN", date: TODAY, categoryId: "libros", behavior: "fixed", source: { kind: "account", id: "acc" } });
    expect(result.available).toMatchObject({ availableMinor: 140_000, addMinor: 0, chargeMinor: 60_000, leftMinor: 140_000 });
  });
  it("con la devolución recibida pesa sólo tu parte, y la de la casa te deja igual", () => {
    const aMedias = afterExpense(context, { ...gasto, source: { kind: "account", id: "acc" }, returned: { accountId: "acc", amountMinor: 3_000 } });
    expect(aMedias.limit).toMatchObject({ leftMinor: 500 });
    expect(aMedias.available).toMatchObject({ addMinor: 3_000 });
    const casa = afterExpense(context, { ...gasto, forHousehold: true, source: { kind: "account", id: "acc" }, returned: { accountId: "acc", amountMinor: 6_000 } });
    expect(casa.available).toMatchObject({ addMinor: 0, leftMinor: context.view.marginMinor });
  });
  it("sin medio elegido lee sólo el límite, y vale para cualquier categoría del grupo", () => {
    expect(afterExpense(context, gasto).available).toBeUndefined();
    expect(afterExpense(context, { ...gasto, categoryId: "libros" }).limit).toMatchObject({ name: "Comida", leftMinor: -2_500 });
  });
  it("un gasto de la casa o de otro ciclo no toca el límite", () => {
    expect(afterExpense(context, { ...gasto, forHousehold: true }).limit).toBeUndefined();
    expect(afterExpense(context, { ...gasto, date: "2026-11-30" }).limit).toBeUndefined();
  });
});

describe("el límite de un grupo", () => {
  const grupo = (over: object = {}) => [{ id: "comida", name: "Comida", colorRole: "food" as const, updatedAt: 0, ...over }];
  const categorias = [category({ id: "delivery", name: "Delivery", groupId: "comida", budgetMinor: 20_000 }), category({ id: "mercado", name: "Mercado", groupId: "comida", budgetMinor: 30_000 })];

  it("es el suyo; sin él, lo que suman sus categorías, igual que en Plan", () => {
    expect(groupLimitOn(libro([], { categoryGroups: grupo({ budgetMinor: 60_000 }), categories: categorias }), "comida", "2026-12")).toBe(60_000);
    const sinMonto = libro([], { categoryGroups: grupo(), categories: categorias });
    expect(groupLimitOn(sinMonto, "comida", "2026-12")).toBe(50_000);
    expect(groupAmount(groupPlan(sinMonto, "2026-12").find((group) => group.id === "comida")!)).toBe(50_000);
  });

  it("si el nuevo empieza el ciclo que viene, el de hoy no cambia", () => {
    const doc = libro([], { categoryGroups: grupo(), categories: categorias });
    const patch = groupLimitPatch(doc, "comida", { amountMinor: 80_000, from: "next", alert: true }, TODAY);
    const next = { ...doc, categoryGroups: grupo(patch) };
    expect(groupLimitOn(next, "comida", "2026-12")).toBe(50_000);
    expect(groupLimitOn(next, "comida", "2027-01")).toBe(80_000);
  });

  it("junta los gastos de todas sus categorías", () => {
    const doc = libro([compra(5_000), compra(7_000, { categoryId: "mercado" }), compra(9_000, { categoryId: "libros" })], { categoryGroups: grupo(), categories: [...categorias, category({ id: "libros", name: "Libros" })] });
    expect(categoryExpenses(doc, groupMembers(doc, "comida"), "PEN", TODAY).map((row) => row.amountMinor)).toEqual([7_000, 5_000]);
    expect(categoryHistory(doc, groupMembers(doc, "comida"), "PEN", TODAY).usedMinor).toBe(12_000);
  });
});
