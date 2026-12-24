import { describe, expect, it } from "vitest";
import { orderDebts, planDebts, prepayment, type DebtInput } from "../debtStrategy";
import { orderText, prepayText } from "../../components/DebtPlanner";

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
  it("el prepago se dice completo cuando cancela la deuda o la cuota no alcanza", () => {
    const m = (minor: number) => `S/ ${(minor / 100).toFixed(2)}`;
    const texto = (saldo: number, tasa: number, cuota: number, prepago: number) => prepayText("Auto", m(cuota), prepayment(saldo, tasa, cuota, prepago), m);
    expect(texto(100_000, 0, 10_000, 100_000)).toBe("El prepago cancela Auto.");
    expect(texto(1_000_000, 100, 1_000, 10_000)).toBe("La cuota de S/ 10.00 no cubre los intereses de Auto, tampoco con el prepago.");
    expect(texto(1_000_000, 100, 10_000, 990_000)).toMatch(/termina en 2 meses\. Sin el prepago, la cuota no cubre los intereses\.$/);
    expect(texto(100_000, 0, 10_000, 50_000)).toContain("termina en 5 meses en lugar de 10 meses");
  });
  it("no resta intereses contra un orden que nunca termina", () => {
    const m = (minor: number) => `S/ ${(minor / 100).toFixed(2)}`;
    const dos: DebtInput[] = [{ id: "v", name: "Visa", balanceMinor: 500_000, annualRatePercent: 89.9, minimumMinor: 13_900 }, { id: "p", name: "Préstamo", balanceMinor: 100_000, minimumMinor: 0 }];
    const texto = (monto: number) => orderText(planDebts(dos, monto, "avalancha"), planDebts(dos, monto, "bola-de-nieve"), m);
    expect(texto(30_000)).toBe("Con ese monto, solo pagar primero la mayor tasa termina con todas las deudas.");
    expect(texto(40_000)).toContain("S/ 2634.41 menos en intereses");
    expect(texto(10_000)).toBe("El monto no cubre las cuotas y los intereses de todas las deudas.");
  });
});
