/* Capacidad de pago (Gonzalo, 2026-12-22). Datos inventados: sueldo el 28, dos
 * tarjetas con fechas distintas. Norte cierra el 4 y se paga el 1; Sur cierra
 * el 15 y se paga el 5. */
import { describe, expect, it } from "vitest";
import { addDays, compareISO } from "../dates";
import { outlookEvents, paydayOutlook } from "../outlook";
import { capacityBreakdown, capacityOnDate, capacityStageAt, type PaymentCapacity } from "../paymentCapacity";
import { personalCycleView } from "../personalCycle";
import { cardPaymentsAhead, type KnownCashEvent } from "../selectors";
import type { ExpenseMovement, ProfileDocument, RecurringRule } from "../model";
import { afterExpense } from "../afterExpense";
import { account, card, emptyDoc, expense, income } from "./helpers";

const TODAY = "2026-12-22";
const regla = (over: Partial<RecurringRule> & { id: string }): RecurringRule => ({ label: over.id, type: "expense", amountMinor: 10_000, cadence: "monthly", dueDay: 10, accountId: "acc", categoryId: "varios", paymentMethod: "debit", behavior: "fixed", startDate: "2027-01-01", updatedAt: 0, ...over } as RecurringRule);
const sueldo = regla({ id: "sueldo", type: "income", amountMinor: 300_000, dueDay: 28, sourceId: "empresa", startDate: "2026-12-28" });
const compra = (amountMinor: number, cardId: string, over: Partial<ExpenseMovement> = {}) => expense({ amountMinor, date: TODAY, categoryId: "varios", behavior: "flexible", paymentMethod: "credit", accountId: undefined, cardId, cardCurrency: "PEN", ...over });
const libro = (movements: ExpenseMovement[] = [], over: Partial<ProfileDocument> = {}): ProfileDocument => emptyDoc({
  accounts: [account("acc", "PEN", 50_000)],
  creditCards: [card("norte", { name: "Tarjeta Norte", closingDay: 4, dueDay: 1 }), card("sur", { name: "Tarjeta Sur", closingDay: 15, dueDay: 5 })],
  recurringRules: [sueldo],
  movements,
  ...over
});
const abono = (date: string, amountMinor = 250_000): KnownCashEvent => ({ id: `house:yo:${date}`, date, label: "Abono", amountMinor, kind: "houseContribution" });
const casa = ["2026-12-30", "2027-01-30", "2027-02-28", "2027-03-30"].map((date) => abono(date));
const vista = (doc: ProfileDocument, today = TODAY, events = casa) => personalCycleView(doc, paydayOutlook(doc, today, "PEN", outlookEvents(doc, today, events)));
const capacidad = (doc: ProfileDocument, today = TODAY, events = casa): PaymentCapacity => vista(doc, today, events).capacity!;
const montos = (capacity: PaymentCapacity) => capacity.stages.map((stage) => [stage.monthKey, stage.marginMinor]);

describe("capacidad de pago", () => {
  it("cada compra sale del sueldo que la paga, y lo que no se usa pasa al siguiente", () => {
    expect(montos(capacidad(libro()))).toEqual([["2027-02", 150_000], ["2027-03", 200_000]]);
    expect(vista(libro()).availableMinor).toBe(50_000);
  });

  it("dice hasta y desde qué fecha de compra vale cada monto, por tarjeta", () => {
    const [febrero, marzo] = capacidad(libro()).stages;
    expect(febrero.cards).toEqual([
      { cardId: "norte", name: "Tarjeta Norte", closeOn: "2027-01-04", dueOn: "2027-02-01" },
      { cardId: "sur", name: "Tarjeta Sur", closeOn: "2027-01-15", dueOn: "2027-02-05" }
    ]);
    expect(marzo.cards).toEqual([
      { cardId: "norte", name: "Tarjeta Norte", from: "2027-01-05", closeOn: "2027-02-04", dueOn: "2027-03-01" },
      { cardId: "sur", name: "Tarjeta Sur", from: "2027-01-16", closeOn: "2027-02-15", dueOn: "2027-03-05" }
    ]);
  });

  it("con tarjetas de fechas distintas, el mismo día puede pagarse con dos sueldos", () => {
    const doc = libro();
    const en = (date: string) => capacityOnDate(doc, capacidad(doc), date).map(({ stage, cards }) => [stage.monthKey, cards.map((entry) => entry.cardId)]);
    expect(en(TODAY)).toEqual([["2027-02", ["norte", "sur"]]]);
    expect(en("2027-01-04")).toEqual([["2027-02", ["norte", "sur"]]]);
    expect(en("2027-01-10")).toEqual([["2027-03", ["norte"]], ["2027-02", ["sur"]]]);
    expect(en("2027-01-20")).toEqual([["2027-03", ["norte", "sur"]]]);
  });

  it("las tarjetas que paga un mismo sueldo comparten el monto", () => {
    expect(montos(capacidad(libro([compra(30_000, "norte"), compra(20_000, "sur")])))).toEqual([["2027-02", 100_000], ["2027-03", 150_000]]);
  });

  it("si un mes posterior queda corto, lo que sobra antes ya tiene destino", () => {
    const caro = [...casa, { ...abono("2027-03-10", 260_000), id: "house:yo:extra" }];
    const [febrero, marzo] = capacidad(libro(), TODAY, caro).stages;
    expect([febrero.marginMinor, marzo.marginMinor]).toEqual([-60_000, -60_000]);
    expect(vista(libro(), TODAY, caro)).toMatchObject({ availableMinor: 0, marginMinor: -60_000 });
    expect(capacityBreakdown(libro(), febrero).find((row) => row.concept === "reserved")?.amountMinor).toBe(-210_000);
  });

  it("una compra en seis cuotas ocupa los seis pagos, no los dos primeros", () => {
    const doc = libro([compra(60_000, "norte", { installments: { count: 6, startMonth: "2027-01" } })]);
    expect(cardPaymentsAhead(doc, doc.creditCards[0], TODAY, "PEN").map((payment) => [payment.date, payment.amountMinor])).toEqual([
      ["2027-02-01", 10_000], ["2027-03-01", 10_000], ["2027-04-01", 10_000], ["2027-05-01", 10_000], ["2027-06-01", 10_000], ["2027-07-01", 10_000]
    ]);
  });

  it("las cuotas suman la deuda también el día del cierre", () => {
    const doc = libro([compra(60_000, "norte", { installments: { count: 6, startMonth: "2027-01" } })]);
    for (const today of [TODAY, "2027-01-03", "2027-01-04", "2027-01-05"]) {
      const payments = cardPaymentsAhead(doc, doc.creditCards[0], today, "PEN");
      expect(payments.reduce((sum, payment) => sum + payment.amountMinor, 0)).toBe(60_000);
      expect(new Set(payments.map((payment) => payment.date)).size).toBe(6);
    }
  });

  it("un fijo a tarjeta cuenta una vez: antes de cobrarse por su regla y después por su consumo", () => {
    const curso = regla({ id: "curso", paymentMethod: "credit", accountId: undefined, cardId: "norte", dueDay: 24, startDate: "2026-12-24" });
    const doc = libro([], { recurringRules: [sueldo, curso] });
    // Cobro del 24 dic. (cierra 4 ene., paga 1 feb.) y del 24 ene. (paga 1 mar.).
    const antes = montos(capacidad(doc, "2026-12-23"));
    expect(antes).toEqual([["2027-02", 140_000], ["2027-03", 180_000]]);
    const cobrado = { ...doc, movements: [compra(10_000, "norte", { date: "2026-12-24", behavior: "fixed", recurringRuleId: "curso" })] };
    expect(montos(capacidad(cobrado, "2026-12-24"))).toEqual(antes);
  });

  it("los dólares entran con su monto original y el tipo de cambio", () => {
    const doc = libro([compra(2_000, "norte", { cardCurrency: "USD" })], { creditCards: [card("norte", { name: "Tarjeta Norte", closingDay: 4, dueDay: 1, currencies: ["PEN", "USD"] })] });
    doc.preferences = { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.75 }, asOf: "2026-12-01" } } as never;
    const [febrero] = capacidad(doc).stages;
    expect(febrero.marginMinor).toBe(142_500);
    expect(capacityBreakdown(doc, febrero).find((row) => row.concept === "purchases")).toMatchObject({ amountMinor: -7_500, original: { amountMinor: 2_000, currency: "USD", rate: 3.75 } });
  });

  it("con dos sueldos al mes, cada quincena paga lo suyo", () => {
    const quincena = regla({ id: "quincena", type: "income", amountMinor: 200_000, dueDay: 12, sourceId: "empresa", startDate: "2027-01-12" });
    const doc = libro([], { recurringRules: [sueldo, quincena], creditCards: [card("norte", { closingDay: 4, dueDay: 1 }), card("tarde", { closingDay: 25, dueDay: 20 })] });
    const { stages } = capacidad(doc);
    expect(capacityStageAt({ currency: "PEN", today: TODAY, lowestMinor: 0, stages }, "2027-02-01")?.startDate).toBe("2027-01-28");
    expect(stages.map((stage) => stage.startDate)).toEqual(["2027-01-12", "2027-01-28", "2027-02-12", "2027-02-28"]);
    expect(stages.map((stage) => stage.sharesMonth)).toEqual([false, true, true, false]);
  });

  it("el día del sueldo, sin registrarlo, se dispone de lo que ya había en la cuenta", () => {
    const view = vista(libro(), "2026-12-28");
    expect(view.availableMinor).toBe(50_000);
    expect(view.salaryToConfirm?.withMinor).toBe(100_000);
  });

  it("un contrato que termina no deja en cero lo de hoy por meses que no se miran", () => {
    const doc = libro([], { recurringRules: [{ ...sueldo, endDate: "2027-01-28" }] });
    expect(montos(capacidad(doc))).toEqual([["2027-02", 150_000]]);
  });

  it("sin sueldo o sin tarjetas no hay capacidad de pago", () => {
    expect(vista(libro([], { recurringRules: [] })).capacity).toBeNull();
    expect(vista(libro([], { creditCards: [] })).capacity).toBeNull();
  });

  it("la suscripción y la cuota de la casa conservan su nombre aunque la deuda se haya declarado después", () => {
    const suscripcion = regla({ id: "suscripcion", label: "Suscripción", amountMinor: 7_500, dueDay: 11, startDate: "2026-12-11", paymentMethod: "credit", accountId: undefined, cardId: "norte", cardCurrency: "PEN" });
    const norte = card("norte", {
      name: "Tarjeta Norte", closingDay: 4, dueDay: 1, openingAsOf: "2026-11-01",
      openingInstallments: [{ id: "sofa", label: "Sofá", currency: "PEN", amountMinor: 20_000, count: 3, startMonth: "2026-12", forHousehold: { profileId: "casa", categoryLabel: "Muebles", linkId: "l", declaredAt: 0 } }],
      checkpoints: [{ id: "cp", date: TODAY, at: 2, debtMinorByCurrency: { PEN: 52_500 } }]
    });
    const cobro = compra(7_500, "norte", { id: "cobro", date: "2026-12-11", createdAt: 1, updatedAt: 1 });
    const doc = libro([cobro], { creditCards: [norte], recurringRules: [sueldo, suscripcion] });
    const [febrero, marzo] = capacidad(doc).stages.map((stage) => capacityBreakdown(doc, stage).filter((row) => row.cardName).map((row) => [row.concept, row.label, row.amountMinor, row.installment?.index]));
    expect(febrero).toEqual([["house", "Sofá", -20_000, 2], ["fixed", "Suscripción", -7_500, undefined], ["purchases", "Tarjeta Norte", -5_000, undefined]]);
    expect(marzo).toEqual([["house", "Sofá", -20_000, 3], ["fixed", "Suscripción", -7_500, undefined]]);
  });

  it("un sueldo anotado antes de su fecha sigue abriendo su mes", () => {
    const cobro = income({ amountMinor: 300_000, accountId: "acc", sourceId: "empresa", date: "2027-01-28", recurringRuleId: "sueldo" });
    const doc = libro();
    expect(montos(capacidad({ ...doc, movements: [cobro] }))).toEqual(montos(capacidad(doc)));
  });

  it("una compra de la casa con tarjeta da lo mismo antes y después de guardarla, con y sin sueldo", () => {
    for (const doc of [libro([], { recurringRules: [] }), libro()]) {
      for (const count of [1, 3]) {
        const cuotas = count > 1 ? { installments: { count, startMonth: "2027-01" } } : {};
        const antes = afterExpense({ doc, view: vista(doc), limits: [], today: TODAY, cycleOf: (book, extra = []) => vista(book, TODAY, [...casa, ...extra]) },
          { amountMinor: 12_000, currency: "PEN", date: TODAY, categoryId: "varios", forHousehold: true, source: { kind: "card", id: "norte" }, installments: count });
        const guardado = vista({ ...doc, movements: [compra(12_000, "norte", { advanceFor: "casa", ...cuotas })] });
        expect(antes.available?.leftMinor).toBe(guardado.marginMinor);
        expect(antes.capacity?.leftMinor).toBe(guardado.capacity?.stages[0].marginMinor);
      }
    }
  });

  it("en 150 libros al azar: el desglose suma el monto y ningún tramo da más que el siguiente", () => {
    let seed = 7;
    const n = (max: number) => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed % max; };
    for (let round = 0; round < 150; round += 1) {
      const cards = ["a", "b", "c"].slice(0, 1 + n(3)).map((id) => card(id, { name: id, closingDay: 1 + n(28), dueDay: 1 + n(28) }));
      const movements = Array.from({ length: n(8) }, () => {
        const count = [1, 1, 3, 12][n(4)];
        const date = addDays(TODAY, -n(40));
        return compra(1_000 + n(120_000), cards[n(cards.length)].id, { date, ...(count > 1 ? { installments: { count, startMonth: date.slice(0, 7) } } : {}) });
      });
      const rules = [{ ...sueldo, dueDay: 1 + n(28) }, regla({ id: "luz", dueDay: 1 + n(28), amountMinor: n(40_000) + 1 }), regla({ id: "app", paymentMethod: "credit", accountId: undefined, cardId: cards[0].id, dueDay: 1 + n(28) })];
      const doc = libro(movements, { creditCards: cards, recurringRules: rules });
      const view = vista(doc);
      const { stages, lowestMinor } = view.capacity!;
      expect(view.marginMinor).toBeLessThanOrEqual(lowestMinor);
      stages.forEach((stage, index) => {
        expect(capacityBreakdown(doc, stage).reduce((sum, row) => sum + row.amountMinor, 0)).toBe(stage.marginMinor);
        if (index > 0) expect(stage.marginMinor).toBeGreaterThanOrEqual(stages[index - 1].marginMinor);
        for (const entry of stage.cards) expect(compareISO(entry.dueOn, stage.startDate) >= 0 && compareISO(entry.dueOn, stage.endDate) <= 0).toBe(true);
      });
    }
  });
});
