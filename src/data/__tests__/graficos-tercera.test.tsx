import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LoanPlanChart } from "../../components/LoanPlanChart";
import { SavingsRoute } from "../../components/SavingsRoute";
import { extraScale, loanPlan } from "../loanPlan";
import { savingsRoute } from "../savingsRoute";
import { houseCycle, houseUpcoming } from "../houseCycle";
import { houseFlow } from "../houseFlow";
import { accountBalance, monthlyRateFromAnnual } from "../selectors";
import type { ProfileDocument } from "../model";

describe("de los ingresos al ahorro", () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ id: `c${index}`, minor: (index + 1) * 100 }));
  it("cada tramo empieza donde terminó el anterior y el último es el ahorro", () => {
    const steps = savingsRoute(10_000, 6_000, rows);
    for (let index = 2; index < steps.length - 1; index += 1) expect(steps[index].from).toBe(steps[index - 1].to);
    expect(steps.at(-1)).toMatchObject({ kind: "saved", minor: 4_000, from: 0, to: 4_000 });
    expect(steps.at(-2)!.to).toBe(4_000);
    expect(steps.map((step) => step.kind)).toEqual(["income", ...Array(7).fill("category"), "rest", "expected", "saved"]);
  });
  it("una sola categoría de sobra conserva su nombre", () => {
    expect(savingsRoute(10_000, 3_600, rows.slice(0, 8)).some((step) => step.kind === "rest")).toBe(false);
  });
  it("una devolución mayor que su gasto no descuadra el total, y el déficit queda bajo cero", () => {
    const steps = savingsRoute(1_000, 1_400, [{ id: "a", minor: 1_600 }, { id: "b", minor: -200 }]);
    expect(steps.find((step) => step.kind === "rest")!.minor).toBe(-200);
    expect(steps.at(-1)!.minor).toBe(-400);
  });
  it("todas las filas llevan su ícono", () => {
    const steps = savingsRoute(10_000, 6_000, rows);
    const html = renderToStaticMarkup(<SavingsRoute steps={steps} label="x" name={(step) => step.id} emoji={() => "🍽️"} color={() => "red"} money={String} amount={String} />);
    expect(html.match(/class="glifo"/g)).toHaveLength(steps.length);
  });
});

describe("pago del préstamo", () => {
  const rate = monthlyRateFromAnnual(14.5);
  it("lo pagado es el saldo más el interés, y termina en cero", () => {
    const plan = loanPlan(1_840_000, rate, 72_000)!;
    expect(plan.balances.at(-1)).toBe(0);
    const beforeLast = plan.balances.at(-2)!;
    const lastPayment = beforeLast + Math.round(beforeLast * rate);
    expect((plan.months - 1) * 72_000 + lastPayment).toBe(1_840_000 + plan.interestMinor);
  });
  it("un pago adicional acorta el plazo y baja el interés", () => {
    const base = loanPlan(1_840_000, rate, 72_000)!;
    const faster = loanPlan(1_840_000, rate, 72_000, 15_000)!;
    expect(faster.months).toBeLessThan(base.months);
    expect(faster.interestMinor).toBeLessThan(base.interestMinor);
  });
  it("sin tasa no hay interés; si la cuota no lo cubre, no hay plan", () => {
    expect(loanPlan(100_000, 0, 30_000)).toEqual({ balances: [100_000, 70_000, 40_000, 10_000, 0], months: 4, interestMinor: 0 });
    expect(loanPlan(1_000_000, 0.05, 20_000)).toBeNull();
  });
  it("el adicional va en montos redondos y no pasa de la cuota", () => {
    for (const installment of [9_900, 72_000, 145_000, 3_000]) {
      const { stepMinor, maxMinor } = extraScale(installment);
      expect(stepMinor % 100).toBe(0);
      expect(maxMinor).toBeLessThanOrEqual(installment);
    }
  });
  it("dice el interés sólo si hay tasa, y no se dibuja con una sola cuota", () => {
    const props = { name: "Auto", currency: "PEN", balanceMinor: 1_840_000, installmentMinor: 72_000, nextDueDate: "2027-01-15" };
    expect(renderToStaticMarkup(<LoanPlanChart {...props} annualRatePercent={14.5} />)).toContain("Interés ahorrado");
    expect(renderToStaticMarkup(<LoanPlanChart {...props} />)).not.toContain("Interés ahorrado");
    expect(renderToStaticMarkup(<LoanPlanChart {...props} balanceMinor={50_000} />)).toBe("");
  });
});

const T = 1;
const rule = (id: string, label: string, amountMinor: number, dueDay?: number, extra = {}) => ({ id, label, type: "expense", amountMinor, cadence: "monthly", categoryId: "c", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: "2026-10-25", ...(dueDay ? { dueDay } : {}), updatedAt: T, ...extra });
const deposit = (id: string, who: string, amountMinor: number, date: string) => ({ id, kind: "transfer", amountMinor, date, from: { kind: "account", id: who, profileId: who }, to: { kind: "account", id: "comun" }, createdAt: T, updatedAt: T });
const paid = (id: string, amountMinor: number, date: string, extra = {}) => ({ id, kind: "expense", amountMinor, date, paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "c", createdAt: T, updatedAt: T, ...extra });
const house = (movements: unknown[]) => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categoryGroups: [],
  accounts: [
    { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 20_000, openingAsOf: "2026-10-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["a", "b"], updatedAt: T },
    { id: "caja", name: "Caja", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-10-01", colorRole: "other", iconKey: "cash", updatedAt: T }],
  categories: [{ id: "c", name: "Vivienda", kind: "expense", colorRole: "housing", iconKey: "housing", updatedAt: T }],
  recurringRules: [rule("alq", "Alquiler", 100_000, 4), rule("luz", "Luz", 8_000, 20), rule("com", "Comida", 40_000, undefined, { behavior: "flexible" })],
  householdAgreements: [{ id: "a1", profileId: "a", contributionDay: 30, updatedAt: T }, { id: "a2", profileId: "b", contributionDay: 15, updatedAt: T }],
  movements, preferences: { startDayOfMonth: 25, motion: true, compact: false, updatedAt: T }, meta: { updatedAt: T, schemaVersion: 3 }
}) as unknown as ProfileDocument;
const flowOf = (doc: ProfileDocument, today: string, cycle = "2026-12") => houseFlow(doc, houseCycle(doc, cycle, ["a", "b"], today), "comun", houseUpcoming(doc, ["a", "b"], today).rows);

describe("aportes y gastos de la casa", () => {
  const doc = house([deposit("d1", "a", 70_000, "2026-11-30"), paid("p1", 100_000, "2026-12-04", { recurringRuleId: "alq" }),
    paid("p2", 5_000, "2026-12-06", { accountId: "caja", paidBy: "b" }), paid("p3", 1_000, "2026-12-07", { refundOf: "p1" })]);
  it("el espacio entre las dos líneas es el saldo de la cuenta común, cada día", () => {
    const flow = flowOf(doc, "2026-12-10");
    for (const day of flow.days.slice(0, flow.todayIndex + 1)) expect(day.fundedMinor! - day.spentMinor).toBe(accountBalance(doc, "comun", day.date));
    expect(flow.openingMinor).toBe(20_000);
  });
  it("un gasto pagado del bolsillo aporta y gasta a la vez", () => {
    const flow = flowOf(doc, "2026-12-10");
    const index = flow.days.findIndex((day) => day.date === "2026-12-06");
    expect(flow.days[index].spentMinor - flow.days[index - 1].spentMinor).toBe(5_000);
    expect(flow.days[index].fundedMinor! - flow.days[index - 1].fundedMinor!).toBe(5_000);
  });
  it("lo previsto sube en su fecha: el depósito, el pago fijo y el presupuesto", () => {
    const flow = flowOf(doc, "2026-12-10");
    const day = (date: string) => flow.days.find((entry) => entry.date === date)!;
    expect(day("2026-12-15").events.map((event) => event.kind)).toContain("deposito");
    expect(day("2026-12-15").fundedMinor!).toBeGreaterThan(day("2026-12-14").fundedMinor!);
    expect(day("2026-12-20").events.map((event) => event.label)).toContain("Luz");
    // Los S/ 40 sin pago fijo ya salieron del presupuesto de comida.
    expect(flow.projectedMinor).toBe(flow.spentMinor + 8_000 + 36_000);
  });
  it("la luz del ciclo cerrado sin registrar también se prevé, una sola vez cada una", () => {
    const flow = flowOf(doc, "2026-12-26", "2027-01");
    expect(flow.days[flow.todayIndex + 1].events.map((event) => event.label)).toContain("Luz");
    expect(flow.days.flatMap((day) => day.events).filter((event) => event.label === "Luz")).toHaveLength(2);
    expect(flow.days.at(-1)!.spentMinor).toBe(flow.projectedMinor);
    // Alquiler, comida, la luz de enero y la de diciembre.
    expect(flow.projectedMinor).toBe(flow.spentMinor + 100_000 + 40_000 + 8_000 + 8_000);
  });
  it("el último día del ciclo, lo pendiente sigue en el gasto previsto", () => {
    const before = flowOf(doc, "2026-12-23");
    const lastDay = flowOf(doc, "2026-12-24");
    expect(before.projectedMinor).toBe(before.days.at(-1)!.spentMinor);
    expect(lastDay.open).toBe(true);
    expect(lastDay.projectedMinor).toBe(before.projectedMinor);
    expect(lastDay.projectedMinor).toBeGreaterThan(lastDay.spentMinor);
  });
  it("lo registrado con fecha por venir está en el gráfico y en el saldo previsto, y los dólares no se suman como soles", () => {
    const antes = flowOf(doc, "2026-12-10");
    const con = { ...doc, accounts: [...doc.accounts, { ...doc.accounts[0]!, id: "usd", name: "Dólares", currency: "USD" }], movements: [...doc.movements,
      paid("f1", 6_000, "2026-12-14"), paid("f2", 2_500, "2026-12-16", { accountId: "caja", paidBy: "a" }), paid("u1", 9_999, "2026-12-02", { accountId: "usd" })] } as unknown as ProfileDocument;
    const flow = flowOf(con, "2026-12-10");
    const day = (date: string) => flow.days.find((entry) => entry.date === date)!;
    const before = (date: string) => antes.days.find((entry) => entry.date === date)!;
    expect(flow.spentMinor).toBe(antes.spentMinor);
    expect(flow.spentMinor + 8_500).toBe(houseCycle(con, "2026-12", ["a", "b"], "2026-12-10").spentMinor);
    // Salen del presupuesto de comida: el cierre previsto no cambia.
    expect(flow.projectedMinor).toBe(antes.projectedMinor);
    expect(flow.days.at(-1)!.spentMinor).toBe(flow.projectedMinor);
    expect(day("2026-12-14").events.map((event) => event.amountMinor)).toContain(6_000);
    // El de la cuenta común no aporta; el que adelantó alguien, sí.
    expect(day("2026-12-14").fundedMinor).toBe(before("2026-12-14").fundedMinor);
    expect(day("2026-12-16").fundedMinor).toBe(before("2026-12-16").fundedMinor! + 2_500);
  });
  it("un ciclo cerrado no prevé nada, y sin cuenta común sólo se lee el gasto", () => {
    const closed = flowOf(doc, "2027-01-10");
    expect(closed.days.every((day) => !day.ahead)).toBe(true);
    expect(closed.projectedMinor).toBe(closed.spentMinor);
    const alone = houseFlow(doc, houseCycle(doc, "2026-12", ["a", "b"], "2026-12-10"));
    expect(alone.days.every((day) => day.fundedMinor === undefined)).toBe(true);
  });
});
