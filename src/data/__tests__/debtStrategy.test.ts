import { describe, expect, it } from "vitest";
import { orderDebts, planDebts, prepayment, type DebtInput } from "../debtStrategy";

const debts: DebtInput[] = [
  { id: "a", name: "Tarjeta cara", balanceMinor: 500000, annualRatePercent: 90, minimumMinor: 25000 },
  { id: "b", name: "Préstamo chico", balanceMinor: 100000, annualRatePercent: 20, minimumMinor: 10000 },
  { id: "c", name: "Sin tasa", balanceMinor: 200000, minimumMinor: 10000 }
];

describe("debtStrategy", () => {
  it("ordena: avalancha por tasa, bola de nieve por saldo", () => {
    expect(orderDebts(debts, "avalancha").map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect(orderDebts(debts, "bola-de-nieve").map((d) => d.id)).toEqual(["b", "c", "a"]);
  });
  it("la avalancha nunca paga más intereses que la bola de nieve", () => {
    const av = planDebts(debts, 100000, "avalancha");
    const bn = planDebts(debts, 100000, "bola-de-nieve");
    expect(av.months).not.toBeNull();
    expect(av.totalInterestMinor).toBeLessThanOrEqual(bn.totalInterestMinor);
    expect(bn.payoffs[0].id).toBe("b");
    expect(av.payoffs).toHaveLength(3);
  });
  it("sin presupuesto suficiente no promete un final", () => {
    expect(planDebts([{ id: "x", name: "x", balanceMinor: 1000000, annualRatePercent: 100, minimumMinor: 100 }], 100, "avalancha").months).toBeNull();
  });
  it("sin tasa, el saldo se divide entre lo que pagas", () => {
    expect(planDebts([{ id: "x", name: "x", balanceMinor: 100000, minimumMinor: 10000 }], 25000, "avalancha")).toMatchObject({ months: 4, totalInterestMinor: 0 });
  });
  it("un prepago acorta el plazo y baja los intereses", () => {
    const r = prepayment(1000000, 18, 50000, 200000);
    expect(r.withMonths!).toBeLessThan(r.withoutMonths!);
    expect(r.withInterestMinor).toBeLessThan(r.withoutInterestMinor);
  });
});
