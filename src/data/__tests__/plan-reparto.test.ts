// El reparto del ciclo y los ciclos que vienen: la cuenta cierra con una
// identidad y cada mes lleva los fijos que de verdad caen en él.
import { describe, expect, it } from "vitest";
import { cyclePlan } from "../groupPlan";
import { paydayOutlook, salaryRulesOf } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { committedOfRow, incomeOfRow, lowestIncomeCycle, ruleInCycle, upcomingCycles } from "../upcomingCycles";
import { knownCashForecast, loanDuesInRange, ruleState } from "../selectors";
import { buildReminders } from "../../lib/reminders";
import { memberCuotasMinor } from "../houseCycle";
import { account, allocation, card, emptyDoc, expense, goal, income, ref, transfer } from "./helpers";
import type { Loan, ProfileDocument, RecurringRule } from "../model";

const HOY = "2026-12-10";
const rule = (id: string, over: Partial<RecurringRule> = {}): RecurringRule => ({
  id, label: id, type: "expense", amountMinor: 10_000, cadence: "monthly", dueDay: 20, startDate: "2026-12-01",
  categoryId: "alquiler", paymentMethod: "debit", accountId: "a", updatedAt: 0, ...over
});
const sueldo = rule("sueldo", { type: "income", amountMinor: 290_000, dueDay: 31, sourceId: "s", categoryId: undefined });
const base = (over: Partial<ProfileDocument> = {}) => emptyDoc({
  accounts: [account("a", "PEN", 130_000)],
  categoryGroups: [
    { id: "vivienda", name: "Vivienda", colorRole: "other", sortOrder: 1, updatedAt: 0 },
    { id: "comer", name: "Comer", colorRole: "other", sortOrder: 2, updatedAt: 0 }
  ],
  categories: [
    { id: "alquiler", name: "Alquiler", groupId: "vivienda", colorRole: "other", iconKey: "other", updatedAt: 0 },
    { id: "food", name: "Comida", groupId: "comer", colorRole: "other", iconKey: "other", updatedAt: 0 }
  ],
  recurringRules: [sueldo], ...over
});
const planDe = (doc: ProfileDocument, mes = "2026-12") => cyclePlan(doc, mes, personalCycleView(doc, paydayOutlook(doc, HOY)), "PEN", HOY);
const conMonto = (doc: ProfileDocument, montos: Record<string, number>): ProfileDocument => ({ ...doc, categoryGroups: doc.categoryGroups.map((g) => ({ ...g, budgetMinor: montos[g.id] })) });

describe("por asignar", () => {
  it("lo gastado en un grupo sin monto no vuelve como plata por repartir", () => {
    const plan = planDe(base({ movements: [expense({ amountMinor: 30_000, date: "2026-12-05", accountId: "a" })] }));
    expect(plan.availableMinor).toBe(100_000);
    expect(plan.freeMinor).toBe(100_000);
  });

  it("pasarse en un grupo tampoco agranda lo que queda", () => {
    const plan = planDe(conMonto(base({ movements: [expense({ amountMinor: 30_000, date: "2026-12-05", accountId: "a" })] }), { comer: 10_000 }));
    expect(plan.freeMinor).toBe(100_000);
    expect(plan.groups.find((g) => g.id === "comer")!.leftMinor).toBe(-20_000);
  });

  it("un fijo por pagar no se resta dos veces: registrar el alquiler no mueve lo que queda", () => {
    const doc = conMonto(base({ recurringRules: [sueldo, rule("Alquiler", { amountMinor: 90_000 })] }), { vivienda: 90_000 });
    const antes = planDe(doc);
    expect(antes).toMatchObject({ availableMinor: 40_000, pendingFixedMinor: 90_000, freeMinor: 40_000 });
    expect(antes.groups[0]).toMatchObject({ pendingFixedLabels: ["Alquiler"], leftMinor: 0 });
    const pagado = planDe({ ...doc, movements: [expense({ amountMinor: 90_000, date: HOY, accountId: "a", categoryId: "alquiler", recurringRuleId: "Alquiler" })] });
    expect(pagado).toMatchObject({ pendingFixedMinor: 0, freeMinor: 40_000 });
  });

  it("lo apartado en metas no se reparte otra vez", () => {
    const plan = planDe(base({ savingsGoals: [goal("viaje", { backingAccountId: "a" })], savingsAllocations: [{ ...allocation("viaje", 50_000), accountId: "a" }] }));
    expect(plan).toMatchObject({ availableMinor: 80_000, savedMinor: 50_000, freeMinor: 80_000 });
  });

  it("una devolución mayor que el gasto no reserva de más", () => {
    const gasto = expense({ id: "g", amountMinor: 5_000, date: "2026-11-20", accountId: "a" });
    const plan = planDe(conMonto(base({ movements: [gasto, expense({ amountMinor: 5_000, date: "2026-12-05", accountId: "a", refundOf: "g" })] }), { comer: 20_000 }));
    expect(plan.freeMinor).toBe(plan.availableMinor - 20_000);
  });

  it("la identidad se cumple con todo junto", () => {
    const doc = conMonto(base({
      recurringRules: [sueldo, rule("Alquiler", { amountMinor: 40_000 })],
      movements: [expense({ amountMinor: 12_345, date: "2026-12-05", accountId: "a" })]
    }), { vivienda: 55_000, comer: 20_000 });
    const plan = planDe(doc);
    expect(plan.freeMinor).toBe(plan.availableMinor - plan.groups.reduce((sum, g) => sum + Math.max(0, g.leftMinor), 0));
    expect(plan.freeMinor).toBeLessThanOrEqual(plan.availableMinor);
  });

  it("otro mes no mezcla lo disponible de hoy", () => {
    const doc = base({ movements: [expense({ amountMinor: 30_000, date: "2026-11-05", accountId: "a" })] });
    expect(planDe(doc, "2026-11")).toMatchObject({ moment: "past", availableMinor: 0, spentMinor: 30_000 });
    expect(planDe(doc, "2027-01")).toMatchObject({ moment: "future", availableMinor: 0, baseMinor: 0 });
  });
});

describe("los ciclos que vienen", () => {
  const filas = (doc: ProfileDocument, over: object = {}) => upcomingCycles(doc, { salaryRules: salaryRulesOf(doc, "PEN", HOY), from: HOY, today: HOY, ...over });

  it("cada mes lleva sólo los fijos que caen en él", () => {
    const doc = base({ recurringRules: [sueldo,
      rule("curso", { endDate: "2027-01-31" }),
      rule("seguro", { cadence: "yearly", dueDay: undefined, startDate: "2026-03-15", amountMinor: 60_000 }),
      rule("nuevo", { startDate: "2027-02-01", amountMinor: 1_000 })
    ] });
    expect(filas(doc).map((row) => row.fixedMinor)).toEqual([10_000, 10_000, 1_000, 61_000, 1_000, 1_000]);
  });

  it("uno semanal cuenta las veces del mes y lo dice", () => {
    const doc = base({ recurringRules: [sueldo, rule("limpieza", { cadence: "weekly", dueDay: undefined, startDate: "2026-12-05", amountMinor: 5_000 })] });
    const [dic, ene] = filas(doc);
    expect(dic.fixedItems).toMatchObject([{ amountMinor: 20_000, note: "4 veces" }]);
    expect(ene.fixedItems).toMatchObject([{ amountMinor: 25_000, note: "5 veces" }]);
  });

  it("lo que sale de una cuenta en dólares se convierte, y sin tipo de cambio lo dice", () => {
    const doc = base({ accounts: [account("a", "PEN", 0), account("u", "USD", 0)], recurringRules: [sueldo, rule("hosting", { accountId: "u", amountMinor: 2_000 })] });
    expect(filas(doc)[0]!.fixedItems![0]).toMatchObject({ amountMinor: 0 });
    expect(filas(doc)[0]!.fixedItems![0]!.note).toContain("sin tipo de cambio");
    const conFx = { ...doc, preferences: { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.5 }, asOf: "2026-12-01" } } } as ProfileDocument;
    expect(filas(conFx)[0]!.fixedMinor).toBe(7_000);
  });

  it("el sueldo semanal suma sus semanas, y el que termina deja de llegar", () => {
    const semanal = base({ recurringRules: [{ ...sueldo, cadence: "weekly", dueDay: undefined, startDate: "2026-12-04", amountMinor: 50_000 }] });
    expect(filas(semanal).slice(0, 2).map((row) => row.salaryMinor)).toEqual([200_000, 250_000]);
    const contrato = base({ recurringRules: [{ ...sueldo, endDate: "2027-02-28" }] });
    expect(filas(contrato).map((row) => row.salaryMinor)).toEqual([290_000, 290_000, 290_000, 0, 0, 0]);
  });

  describe("las cuotas de tus tarjetas", () => {
    const visa = (over: object = {}) => card("visa", { closingDay: 20, dueDay: 15, ...over });
    const compra = (over: object = {}) => expense({ id: "tv", note: "Televisor", amountMinor: 60_000, date: "2026-12-05", paymentMethod: "credit", cardId: "visa", accountId: undefined, installments: { count: 3, startMonth: "2026-12" }, ...over });
    const cuotas = (doc: ProfileDocument) => filas(doc).map((row) => row.cardMinor);

    it("van en el mes en que se paga cada una, con su nombre", () => {
      const doc = base({ creditCards: [visa()], movements: [compra()] });
      expect(cuotas(doc)).toEqual([0, 20_000, 20_000, 20_000, 0, 0]);
      expect(filas(doc)[1]!.cardItems).toMatchObject([{ label: "Televisor", note: "cuota 1 de 3" }]);
    });

    /* Gonzalo, 2026-12-23: las compras en un solo pago también se restan, en el mes en que se pagan. */
    it("una compra en un solo pago se resta entera en el mes en que se paga", () => {
      const doc = base({ creditCards: [visa()], movements: [compra({ installments: undefined }), compra({ id: "libro", note: "Libro", amountMinor: 5_000, installments: undefined })] });
      expect(cuotas(doc)).toEqual([0, 65_000, 0, 0, 0, 0]);
      expect(filas(doc)[1]!.cardItems).toMatchObject([{ label: "Compras con visa", amountMinor: 65_000 }]);
    });

    it("una devolución la baja y un pago adelantado ya no se espera", () => {
      const una = compra({ installments: undefined });
      const devuelta = expense({ id: "d", amountMinor: 20_000, date: "2026-12-08", paymentMethod: "credit", cardId: "visa", accountId: undefined, refundOf: "tv" });
      expect(cuotas(base({ creditCards: [visa()], movements: [una, devuelta] }))[1]).toBe(40_000);
      const pago = transfer({ amountMinor: 25_000, date: "2026-12-09", from: ref("account", "a"), to: ref("card", "visa") });
      expect(cuotas(base({ creditCards: [visa()], movements: [una, pago] }))[1]).toBe(35_000);
    });

    it("en el ciclo en curso cuenta aunque ya se haya pagado, y lo vencido de antes también", () => {
      const una = compra({ installments: undefined, date: "2026-11-05" });
      const pago = transfer({ amountMinor: 60_000, date: "2026-12-09", from: ref("account", "a"), to: ref("card", "visa") });
      const tarjeta = visa({ openingAsOf: "2026-09-01" });
      expect(cuotas(base({ creditCards: [tarjeta], movements: [una, pago] }))[0]).toBe(60_000);
      expect(cuotas(base({ creditCards: [tarjeta], movements: [{ ...una, date: "2026-10-05" }] }))[0]).toBe(60_000);
    });

    it("un fijo cobrado a la tarjeta va una sola vez, en los fijos", () => {
      const gimnasio = rule("gimnasio", { paymentMethod: "credit", accountId: undefined, cardId: "visa", amountMinor: 9_000, dueDay: 6 });
      const [dic, ene] = filas(base({ creditCards: [visa()], recurringRules: [sueldo, gimnasio], movements: [compra({ id: "g", amountMinor: 9_000, date: "2026-12-06", categoryId: "alquiler", installments: undefined, recurringRuleId: "gimnasio" })] }));
      expect([dic!.fixedMinor, dic!.cardMinor, ene!.fixedMinor, ene!.cardMinor]).toEqual([9_000, 0, 9_000, 0]);
    });

    it("un saldo a favor cubre las cuotas más próximas, y esas no las paga ningún sueldo", () => {
      // Se compró y pagó en diciembre una laptop de S/ 250.00, y la tienda la devolvió: el saldo queda para enero.
      const laptop = expense({ id: "laptop", amountMinor: 25_000, date: "2026-11-05", paymentMethod: "credit", cardId: "visa", accountId: undefined });
      const pago = transfer({ amountMinor: 25_000, date: "2026-12-06", from: ref("account", "a"), to: ref("card", "visa"), excessTo: "next" });
      const devuelta = expense({ id: "dev", amountMinor: 25_000, date: "2026-12-08", paymentMethod: "credit", cardId: "visa", accountId: undefined, refundOf: "laptop" });
      const doc = (...movements: ProfileDocument["movements"]) => base({ creditCards: [visa()], movements });
      expect(cuotas(doc(laptop, compra(), pago))).toEqual([25_000, 20_000, 20_000, 20_000, 0, 0]);
      expect(cuotas(doc(laptop, compra(), pago, devuelta))).toEqual([25_000, 0, 15_000, 20_000, 0, 0]);
    });

    it("la de la casa no se resta otra vez: ya va en tu parte", () => {
      const forHousehold = { profileId: "casa", categoryLabel: "Muebles", linkId: "l", declaredAt: 0 };
      const plan = { id: "sofa", label: "Sofá", currency: "PEN", amountMinor: 20_000, count: 3, startMonth: "2026-12" };
      expect(cuotas(base({ creditCards: [visa({ openingInstallments: [plan] })] }))).toEqual([0, 20_000, 20_000, 20_000, 0, 0]);
      expect(cuotas(base({ creditCards: [visa({ openingInstallments: [{ ...plan, forHousehold }] })] }))).toEqual([0, 0, 0, 0, 0, 0]);
      expect(cuotas(base({ creditCards: [visa()], movements: [compra({ advanceFor: "casa" })] }))).toEqual([0, 0, 0, 0, 0, 0]);
    });

    it("declarar después la deuda de la tarjeta no borra ni repite una cuota", () => {
      const checkpoints = [{ id: "cp", date: "2026-12-22", at: 2, debtMinorByCurrency: { PEN: 60_000 }, statementMinorByCurrency: { PEN: 20_000 } }];
      const doc = base({ creditCards: [visa({ checkpoints })], movements: [compra({ createdAt: 1 })] });
      const rows = upcomingCycles(doc, { salaryRules: salaryRulesOf(doc, "PEN", "2026-12-23"), from: "2026-12-23", today: "2026-12-23" });
      expect(rows.map((row) => row.cardMinor)).toEqual([0, 20_000, 20_000, 20_000, 0, 0]);
    });

    it("en dólares entra al tipo de cambio, y sin él lo dice", () => {
      const doc = base({ creditCards: [visa({ currencies: ["PEN", "USD"] })], movements: [compra({ currency: "USD", cardCurrency: "USD", amountMinor: 30_000 })] });
      expect(filas(doc)[1]!.cardItems).toMatchObject([{ amountMinor: 0, unconverted: true }]);
      const conFx = { ...doc, preferences: { ...doc.preferences, manualFxRate: { base: "PEN", rates: { USD: 3.5 }, asOf: "2026-12-01" } } } as ProfileDocument;
      expect(filas(conFx)[1]!.cardMinor).toBe(35_000);
    });
  });

  it("un sueldo recién anotado cuenta en el ciclo en curso", () => {
    const doc = base({ preferences: { ...emptyDoc().preferences, startDayOfMonth: 25 }, recurringRules: [{ ...sueldo, dueDay: 25, startDate: HOY }] });
    expect(filas(doc)[0]).toMatchObject({ cycle: "2026-12", salaryMinor: 290_000 });
  });

  it("omitida a mano, esa fecha no cuenta", () => {
    const x = rule("x", { skippedDates: ["2026-12-20"] });
    expect(ruleInCycle(base({ recurringRules: [x] }), x, { startDate: "2026-12-01", endDate: "2026-12-31" }, HOY).times).toBe(0);
  });

  it("omitida y después pagada, cuenta con lo que se pagó", () => {
    const x = rule("x", { skippedDates: ["2026-12-20"] });
    const doc = base({ recurringRules: [sueldo, x], movements: [expense({ amountMinor: 11_000, date: "2026-12-09", accountId: "a", categoryId: "alquiler", recurringRuleId: "x" })] });
    expect(ruleInCycle(doc, x, { startDate: "2026-12-01", endDate: "2026-12-31" }, HOY)).toMatchObject({ times: 1, amountMinor: 11_000 });
    expect(ruleState(doc, x, HOY)).toMatchObject({ kind: "pagado" });
  });

  describe("lo que ya entró en el ciclo en curso", () => {
    /* Ciclo del 25 al 24. El sueldo de noviembre se omitió al retomar la app, en
       diciembre entró una gratificación y el sueldo de enero llegó una semana antes. */
    const cobro = { ...sueldo, dueDay: 25, startDate: "2026-09-25", skippedDates: ["2026-10-25", "2026-11-25"] };
    const libro = (movements: ProfileDocument["movements"], over: Partial<RecurringRule> = {}) => {
      const doc = base({ recurringRules: [{ ...cobro, ...over }], movements });
      return { ...doc, preferences: { ...doc.preferences, startDayOfMonth: 25 } };
    };
    const ver = (doc: ProfileDocument, over: object = {}) => upcomingCycles(doc, { salaryRules: salaryRulesOf(doc, "PEN", "2026-12-20"), from: "2026-12-20", today: "2026-12-20", ...over });
    const grati = income({ id: "grati", amountMinor: 150_000, date: "2026-12-15", accountId: "a", sourceId: "otra" });
    const adelantado = income({ id: "pago", amountMinor: 300_000, date: "2026-12-18", accountId: "a", sourceId: "s", recurringRuleId: "sueldo" });

    it("con el sueldo omitido cuenta la gratificación, y el sueldo adelantado va una sola vez en su ciclo", () => {
      const [dic, ene, feb] = ver(libro([grati, adelantado]));
      expect(dic).toMatchObject({ cycle: "2026-12", salaryMinor: 0, otherIncomeMinor: 150_000 });
      expect(ene).toMatchObject({ salaryMinor: 300_000, salaryOn: "2026-12-18" });
      expect(ene!.otherIncomeMinor).toBeUndefined();
      expect(feb!.salaryMinor).toBe(290_000);
      expect([dic, ene].reduce((sum, row) => sum + incomeOfRow(row!), 0)).toBe(450_000);
    });

    it("el sueldo que llegó vale lo que llegó y no se suma otra vez como otro ingreso", () => {
      const [dic] = ver(libro([income({ amountMinor: 280_000, date: "2026-11-26", accountId: "a", sourceId: "s", recurringRuleId: "sueldo" }), grati], { skippedDates: [] }));
      expect(dic).toMatchObject({ salaryMinor: 280_000, salaryOn: "2026-11-26", otherIncomeMinor: 150_000 });
    });

    it("un solo pago adelantado, con el anterior sin registrar ni omitir, cuenta en un solo ciclo", () => {
      const rows = ver(libro([adelantado], { skippedDates: [] }));
      expect(rows.filter((row) => row.salaryOn).length).toBe(1);
      expect([rows[0]!, rows[1]!].map((row) => row.salaryMinor).sort()).toEqual([290_000, 300_000]);
      expect(rows[0]!.otherIncomeMinor).toBeUndefined();
    });

    it("de la casa cuenta lo puesto y no lo previsto, sólo en el ciclo en curso", () => {
      const shares = [{ cycle: "2026-12", shareMinor: 160_000, cuotasMinor: 0, expectedMinor: 140_000 }, { cycle: "2027-01", shareMinor: 160_000, cuotasMinor: 0, expectedMinor: 0 }];
      expect(ver(libro([grati]), { shares }).map((row) => row.houseMinor)).toEqual([140_000, 160_000]);
    });
  });

  describe("todos los ingresos fijos, con su nombre", () => {
    const clases = { ...sueldo, id: "clases", label: "Clases", amountMinor: 90_000, dueDay: 12, sourceId: "c", startDate: "2026-12-12" };
    const grati = { ...sueldo, id: "grati", label: "Gratificación", amountMinor: 290_000, cadence: "yearly" as const, dueDay: undefined, sourceId: "s", startDate: "2027-02-15" };
    const ingresos = (doc: ProfileDocument) => filas(doc).map(incomeOfRow);

    it("suma el segundo ingreso y el de una vez al año en su mes", () => {
      const doc = base({ recurringRules: [sueldo, clases, grati] });
      expect(ingresos(doc)).toEqual([380_000, 380_000, 670_000, 380_000, 380_000, 380_000]);
      expect(filas(doc)[2]).toMatchObject({ salaryMinor: 290_000, fixedIncomeMinor: 380_000, incomeItems: [{ label: "Clases" }, { label: "Gratificación" }] });
    });

    it("con dos quincenas iguales cuenta las dos, en cualquier orden", () => {
      const a = { ...sueldo, id: "q1", amountMinor: 145_000, dueDay: 13 };
      const b = { ...sueldo, id: "q2", amountMinor: 145_000, dueDay: 28 };
      const pago = income({ amountMinor: 145_000, date: "2026-12-10", accountId: "a", sourceId: "s", incomeKind: "sueldo" });
      for (const rules of [[a, b], [b, a]]) {
        expect(ingresos(base({ recurringRules: rules }))).toEqual(Array(6).fill(290_000));
        expect(ingresos(base({ recurringRules: rules, movements: [pago] }))[0]).toBe(290_000);
      }
    });

    it("registrado con otro monto cuenta una vez, y el que no llegó se deja de esperar", () => {
      const doc = base({ recurringRules: [sueldo, { ...clases, dueDay: 8, startDate: "2026-12-01" }] });
      const cobro = income({ amountMinor: 95_000, date: "2026-12-08", accountId: "a", sourceId: "c", recurringRuleId: "clases" });
      expect(ingresos({ ...doc, movements: [cobro] })[0]).toBe(385_000);
      const aguinaldo = { ...grati, startDate: "2026-12-01" };
      expect(upcomingCycles(base({ recurringRules: [sueldo, aguinaldo] }), { salaryRules: [sueldo], from: "2026-12-20", today: "2026-12-20" }).map(incomeOfRow).slice(0, 2)).toEqual([290_000, 290_000]);
    });

    it("la CTS no paga el mes", () => {
      const doc = base({ accounts: [account("a", "PEN", 130_000), { ...account("cts", "PEN", 0), liquidity: "cts" }], movements: [income({ amountMinor: 268_000, date: "2026-12-05", accountId: "cts", sourceId: "s", incomeKind: "cts", extraordinary: true })] });
      expect(ingresos(doc)[0]).toBe(290_000);
    });

    it("sin sueldo igual dice los pagos de cada mes, y uno en dólares entra convertido", () => {
      const doc = base({ recurringRules: [rule("Alquiler", { amountMinor: 90_000 })] });
      expect(filas(doc).map((row) => [incomeOfRow(row), committedOfRow(row)])).toEqual(Array(6).fill([0, 90_000]));
      const enDolares = { ...base({ accounts: [account("u", "USD", 0)], recurringRules: [{ ...sueldo, accountId: "u", amountMinor: 100_000 }] }), preferences: { ...emptyDoc().preferences, manualFxRate: { base: "PEN", rates: { USD: 3.5 }, asOf: "2026-12-01" } } } as ProfileDocument;
      expect(filas(enDolares)[1]).toMatchObject({ salaryMinor: 0, fixedIncomeMinor: 350_000 });
    });

    it("el ingreso más bajo sale sólo de tres ciclos completos o más", () => {
      const cobros = (meses: number[]) => base({ recurringRules: [], movements: meses.flatMap((monto, i) => {
        const mes = `2026-${String(11 - i).padStart(2, "0")}`;
        return [...["01", "08", "15", "22", "28"].map((dia) => expense({ amountMinor: 1_000, date: `${mes}-${dia}`, accountId: "a" })), income({ amountMinor: monto, date: `${mes}-10`, accountId: "a", sourceId: "s" })];
      }) });
      expect(lowestIncomeCycle(cobros([520_000, 180_000, 300_000]), "PEN", HOY)).toEqual({ cycle: "2026-10", amountMinor: 180_000 });
      expect(lowestIncomeCycle(cobros([520_000, 180_000]), "PEN", HOY)).toBeUndefined();
    });
  });

  it("un fijo que ya vive en un grupo no se cuenta dos veces en lo que piden tus grupos", () => {
    const doc = conMonto(base({ recurringRules: [sueldo, rule("Alquiler", { amountMinor: 90_000 })] }), { vivienda: 100_000, comer: 20_000 });
    const [row] = filas(doc, { groups: planDe(doc).groups });
    expect(row).toMatchObject({ fixedMinor: 90_000, groupsMinor: 30_000 });
  });

  it("cada mes lleva el monto de su ciclo", () => {
    const doc = conMonto(base(), { comer: 20_000 });
    doc.categoryGroups = doc.categoryGroups.map((group) => (group.id === "comer" ? { ...group, budgetNext: { fromCycle: "2027-01", amountMinor: 50_000 } } : group));
    expect(filas(doc, { groups: planDe(doc).groups }).slice(0, 2).map((row) => row.groupsMinor)).toEqual([20_000, 50_000]);
  });
});

describe("la cuota de un préstamo en los ciclos que vienen", () => {
  const loan: Loan = { id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-12-01", installmentMinor: 40_000, dueDay: 15, colorRole: "debt", iconKey: "other", updatedAt: 0 };
  const mes = (m: string) => ({ startDate: `${m}-01`, endDate: `${m}-28` });

  it("baja hasta acabarse", () => {
    const doc = base({ loans: [loan] });
    expect(["2026-12", "2027-01", "2027-02", "2027-03"].map((m) => loanDuesInRange(doc, "auto", mes(m), HOY))).toEqual([40_000, 40_000, 20_000, 0]);
  });

  it("pagada en el ciclo, sigue siendo una sola", () => {
    const doc = base({ loans: [loan], movements: [transfer({ amountMinor: 40_000, date: "2026-12-09", from: ref("account", "a"), to: ref("loan", "auto") })] });
    expect(["2026-12", "2027-01", "2027-02"].map((m) => loanDuesInRange(doc, "auto", mes(m), HOY))).toEqual([40_000, 40_000, 20_000]);
    expect(knownCashForecast(doc, HOY, 20).events.filter((event) => event.id.startsWith("loan:"))).toEqual([]);
  });
});

describe("la cuota de un préstamo pagada tarde", () => {
  it("salda la que venció, y la que viene sigue completa", () => {
    const loan: Loan = { id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-12-01", installmentMinor: 40_000, dueDay: 15, colorRole: "debt", iconKey: "other", updatedAt: 0 };
    const doc = base({ loans: [loan], movements: [transfer({ amountMinor: 40_000, date: "2026-12-16", from: ref("account", "a"), to: ref("loan", "auto") })] });
    const meses = ["2026-12", "2027-01", "2027-02", "2027-03"].map((m) => loanDuesInRange(doc, "auto", { startDate: `${m}-01`, endDate: `${m}-28` }, "2026-12-20"));
    expect(meses).toEqual([40_000, 40_000, 20_000, 0]);
    expect(knownCashForecast(doc, "2026-12-20", 40).events.filter((event) => event.id.startsWith("loan:")).map((event) => event.amountMinor)).toEqual([40_000]);
  });
});

describe("las cuotas de la casa son tu parte", () => {
  const partida = (kind: "cuota" | "bolsa", plannedMinor: number, split?: object) => ({ kind, plannedMinor, included: true, line: { split } });
  const vista = (partidas: object[], targetMinor: number, mine: number) => ({ partidas, targetMinor, members: [{ profileId: "yo", shareMinor: mine }, { profileId: "otro", shareMinor: targetMinor - mine }] }) as never;

  it("en la proporción en que pones el plan", () => {
    expect(memberCuotasMinor(vista([partida("cuota", 60_000), partida("bolsa", 140_000)], 200_000, 120_000), "yo", ["yo", "otro"])).toBe(36_000);
  });
  it("con reparto propio, por el suyo", () => {
    expect(memberCuotasMinor(vista([partida("cuota", 60_000, { mode: "equal" }), partida("bolsa", 100_000)], 160_000, 90_000), "yo", ["yo", "otro"])).toBe(30_000);
  });
});

describe("el día del sueldo", () => {
  const libro = base({ recurringRules: [{ ...sueldo, dueDay: 10, startDate: "2026-12-10" }, rule("Alquiler", { amountMinor: 90_000 })] });
  const cobro = income({ amountMinor: 290_000, date: HOY, accountId: "a", sourceId: "s", recurringRuleId: "sueldo" });
  const vista = (doc: ProfileDocument) => personalCycleView(doc, paydayOutlook(doc, HOY));
  it("sin registrarlo, lo disponible es el saldo menos lo vencido; al registrarlo, lo que decía el recuadro", () => {
    const view = vista(libro);
    expect(view.availableMinor).toBe(130_000);
    expect(view.salaryToConfirm).toMatchObject({ ruleId: "sueldo", dueOn: HOY, amountMinor: 290_000, dueNowMinor: 0, laterMinor: 90_000, withMinor: 330_000 });
    const cobrado = vista({ ...libro, movements: [cobro] });
    expect(cobrado.availableMinor).toBe(330_000);
    expect(cobrado.salaryToConfirm).toBeUndefined();
  });
  it("un pago vencido sí se resta y el sueldo se espera hasta su siguiente fecha", () => {
    const luz = rule("Luz", { amountMinor: 20_000, dueDay: 8 });
    const doc = { ...libro, recurringRules: [...libro.recurringRules, { ...luz, startDate: "2026-12-08" }] };
    expect(vista(doc)).toMatchObject({ availableMinor: 110_000, salaryToConfirm: { dueNowMinor: 20_000, laterMinor: 110_000, withMinor: 290_000 } });
    const tarde = personalCycleView(libro, paydayOutlook(libro, "2027-01-09"));
    expect(tarde.salaryToConfirm?.dueOn).toBe("2026-12-10");
    expect(tarde.availableMinor).toBeLessThanOrEqual(130_000);
  });
  it("una quincena sin registrar tampoco cuenta y se registra aparte", () => {
    const quincena = { ...sueldo, id: "quincena", label: "Quincena", amountMinor: 100_000, dueDay: 9, startDate: "2026-12-09" };
    const doc = { ...libro, recurringRules: [{ ...sueldo, dueDay: 28, startDate: "2026-12-28" }, quincena, rule("Alquiler", { amountMinor: 90_000 })] };
    const view = vista(doc);
    expect(view.salaryToConfirm).toBeUndefined();
    expect(view.incomeToConfirm).toEqual([{ ruleId: "quincena", label: "Quincena", dueOn: "2026-12-09", amountMinor: 100_000 }]);
    expect(view.availableMinor).toBe(40_000);
  });
  it("con el sueldo y otro ingreso sin registrar, el recuadro del sueldo no cuenta el otro", () => {
    const quincena = { ...sueldo, id: "quincena", label: "Quincena", amountMinor: 100_000, dueDay: 9, startDate: "2026-12-09" };
    const doc = { ...libro, recurringRules: [...libro.recurringRules, quincena] };
    const view = vista(doc);
    expect(view.incomeToConfirm.map((row) => row.ruleId)).toEqual(["quincena"]);
    expect(view.availableMinor).toBe(130_000);
    expect(view.salaryToConfirm?.withMinor).toBe(330_000);
    expect(vista({ ...doc, movements: [cobro] }).availableMinor).toBe(330_000);
  });
  it("lo que falta hoy no cuenta el sueldo por confirmar, y con él se dice aparte", () => {
    const luz = rule("Luz", { amountMinor: 410_000, dueDay: 8, startDate: "2026-12-08", endDate: "2026-12-31" });
    const doc = { ...libro, recurringRules: [libro.recurringRules[0]!, luz] };
    const view = vista(doc);
    expect(view).toMatchObject({ availableMinor: 0, shortfallMinor: 280_000, shortfallUntil: HOY });
    expect(view.salaryToConfirm!.withMinor).toBe(130_000 + 290_000 - 410_000);
    expect(vista({ ...doc, movements: [cobro] })).toMatchObject({ availableMinor: 10_000, shortfallMinor: 0 });
  });
  it("si ni con el sueldo alcanza, manda lo que falta hasta el siguiente", () => {
    const doc = { ...libro, recurringRules: [libro.recurringRules[0]!, rule("Alquiler", { amountMinor: 500_000 })] };
    const view = vista(doc);
    expect(view).toMatchObject({ availableMinor: 0, shortfallMinor: 80_000, shortfallUntil: view.untilDate });
    expect(view.shortfallUntil).not.toBe(HOY);
  });
  it("lo que falta tampoco cuenta una quincena por confirmar, y el recorrido suma lo mismo", () => {
    const quincena = { ...sueldo, id: "quincena", label: "Quincena", amountMinor: 100_000, dueDay: 9, startDate: "2026-12-09" };
    const doc = { ...libro, recurringRules: [{ ...sueldo, dueDay: 28, startDate: "2026-12-28" }, quincena, rule("Alquiler", { amountMinor: 200_000 })] };
    const view = vista(doc);
    expect(view.shortfallMinor).toBe(70_000);
    expect(view.path.filter((row) => !row.unconfirmed).reduce((sum, row) => sum + row.sign * row.amountMinor, view.openingMinor)).toBe(-70_000);
    expect(buildReminders(doc, HOY).find((one) => one.id.startsWith("shortfall:"))?.id).toMatch(/:70000$/);
  });
  it("Plan reparte lo mismo que dice Inicio, sin contar los pagos que cubre el sueldo", () => {
    const plan = cyclePlan(libro, "2026-12", vista(libro), "PEN", HOY);
    expect(plan.availableMinor).toBe(130_000);
    expect(plan.baseMinor).toBe(130_000 + plan.spentMinor);
  });
  it("el recorrido suma lo mismo que la cifra: lo que tienes, el sueldo y lo que sale", () => {
    const { path, openingMinor, salaryToConfirm } = vista(libro);
    expect(path.map((row) => [row.label, row.sign])).toEqual([["sueldo", 1], ["Alquiler", -1]]);
    expect(path.reduce((sum, row) => sum + row.sign * row.amountMinor, openingMinor)).toBe(salaryToConfirm!.withMinor);
  });
});
