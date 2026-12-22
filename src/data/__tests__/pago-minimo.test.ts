/* El pago mínimo estimado (dic. 2026). Los montos se calcularon a mano con la
 * composición de la Circular SBS B-2206-2012 y el 1/36 que publican los bancos. */
import { describe, expect, it } from "vitest";
import { creditCostReading, monthlyRateFromAnnual, simulateMinimumRoute, statementMinimum, statementMinimumParts } from "../selectors";
import { card, emptyDoc, expense, ref, transfer } from "./helpers";
import type { CreditCard, Movement } from "../model";

const hoy = "2026-12-20"; // cierra el 10, paga el 5
const libro = (over: Partial<CreditCard>, movements: Movement[]) => emptyDoc({ accounts: [{ id: "bcp", name: "BCP", currency: "PEN" } as never], creditCards: [card("visa", { closingDay: 10, dueDay: 5, openingAsOf: "2026-01-01", openingDebtMinor: 0, ...over })], movements });
const compra = (id: string, amountMinor: number, date: string, over = {}) => expense({ id, amountMinor, date, paymentMethod: "credit", cardId: "visa", accountId: undefined, ...over });
const pago = (id: string, amountMinor: number, date: string) => transfer({ id, amountMinor, date, from: ref("account", "bcp"), to: ref("card", "visa") });

describe("pago mínimo estimado", () => {
  it("una parte de lo suelto más las cuotas del mes enteras", () => {
    const doc = libro({}, [compra("a", 360_000, "2026-11-20"), compra("b", 60_000, "2026-11-20", { installments: { count: 6, startMonth: "2026-12" } })]);
    // 3,600 / 36 = 100 + cuota de 100
    expect(statementMinimum(doc, "visa", hoy)).toEqual({ minimumMinor: 20_000, leftMinor: 20_000, source: "estimado" });
    expect(statementMinimum({ ...doc, creditCards: [{ ...doc.creditCards[0]!, minimumPaymentDivisor: 24 }] }, "visa", hoy)!.minimumMinor).toBe(25_000);
  });
  it("respeta el piso de S/ 30, y nunca pasa de lo que se debe", () => {
    expect(statementMinimum(libro({}, [compra("a", 50_000, "2026-11-20")]), "visa", hoy)!.minimumMinor).toBe(3_000);
    expect(statementMinimum(libro({}, [compra("a", 1_800, "2026-11-20")]), "visa", hoy)!.minimumMinor).toBe(1_800);
  });
  it("el piso es de la parte suelta, no del pago entero, como en el ejemplo de Scotiabank", () => {
    // S/ 880 / 36 = 24.45, sube a 30, más la cuota de 10.35.
    const doc = libro({}, [compra("a", 88_000, "2026-11-20"), compra("b", 12_420, "2026-11-20", { installments: { count: 12, startMonth: "2026-12" } })]);
    expect(statementMinimum(doc, "visa", hoy)!.minimumMinor).toBe(3_000 + 1_035);
    const usd = libro({ currency: "USD" }, [compra("a", 18_000, "2026-11-20")]);
    expect(statementMinimum(usd, "visa", hoy)!.minimumMinor).toBe(1_000);
  });
  it("lo comprado después del cierre no entra en el mínimo", () => {
    expect(statementMinimum(libro({}, [compra("a", 360_000, "2026-11-20"), compra("b", 900_000, "2026-12-15")]), "visa", hoy)!.minimumMinor).toBe(10_000);
    expect(statementMinimum(libro({}, [compra("b", 900_000, "2026-12-15")]), "visa", hoy)).toBeNull();
  });
  it("el mínimo anterior que no se pagó se exige entero", () => {
    // Estado de nov: 3,600 → mínimo 100, sin pagar. Dic: 100 + (3,600 − 100) / 36 = 197.23
    expect(statementMinimum(libro({}, [compra("a", 360_000, "2026-10-20")]), "visa", hoy)!.minimumMinor).toBe(10_000 + Math.ceil(350_000 / 36));
    // Pagado en su fecha: sólo la parte de lo que queda.
    expect(statementMinimum(libro({}, [compra("a", 360_000, "2026-10-20"), pago("p", 10_000, "2026-12-04")]), "visa", hoy)!.minimumMinor).toBe(Math.ceil(350_000 / 36));
  });
  it("tres estados sin pagar arrastran todos los mínimos", () => {
    const doc = libro({}, [compra("a", 360_000, "2026-10-20")]);
    const dic = 10_000 + Math.ceil(350_000 / 36);
    expect(statementMinimum(doc, "visa", "2027-01-12")!.minimumMinor).toBe(dic + Math.ceil((360_000 - dic) / 36));
  });
  it("con la TEA suma el interés de lo que quedó financiado", () => {
    const doc = libro({ annualRatePercent: 80 }, [compra("a", 360_000, "2026-10-20"), pago("p", 10_000, "2026-12-04")]);
    expect(statementMinimum(doc, "visa", hoy)!.minimumMinor).toBe(Math.ceil(350_000 / 36) + Math.round(350_000 * monthlyRateFromAnnual(80)));
  });
  it("el dato del banco manda, y lo ya pagado se descuenta", () => {
    const doc = libro({ statements: [{ id: "e", closeOn: "2026-12-10", at: 0, totalMinorByCurrency: { PEN: 360_000 }, minimumMinorByCurrency: { PEN: 14_250 } }] }, [compra("a", 360_000, "2026-11-20"), pago("p", 4_000, "2026-12-18")]);
    expect(statementMinimum(doc, "visa", hoy)).toEqual({ minimumMinor: 14_250, leftMinor: 10_250, source: "banco" });
  });
  it("tras ajustar la deuda, un pago ya resumido no se descuenta dos veces", () => {
    const doc = libro({ checkpoints: [{ id: "cp", date: "2026-12-15", at: 99, debtMinorByCurrency: { PEN: 350_000 }, statementMinorByCurrency: { PEN: 350_000 } }] },
      [compra("a", 360_000, "2026-11-20", { createdAt: 1 }), { ...pago("p", 10_000, "2026-12-12"), createdAt: 2 }]);
    expect(statementMinimum(doc, "visa", hoy)!.leftMinor).toBe(Math.ceil(350_000 / 36));
  });
  it("el costo del crédito dice el mínimo aunque no haya tasa", () => {
    expect(creditCostReading(libro({}, [compra("a", 360_000, "2026-11-20")]), "visa", "PEN", hoy)).toMatchObject({ minimumPaymentMinor: 10_000, minimumSource: "estimado" });
  });
});

describe("pagando sólo el mínimo", () => {
  it("S/ 5,000 al 89.9 %: siete años y medio, y más intereses que deuda", () => {
    const route = simulateMinimumRoute(500_000, monthlyRateFromAnnual(89.9), "PEN");
    expect(route).toMatchObject({ months: 91, amortizes: true });
    expect(route.totalInterestMinor).toBeGreaterThan(880_000);
    expect(route.totalInterestMinor).toBeLessThan(890_000);
    expect(route.totalPaidMinor).toBe(500_000 + route.totalInterestMinor);
  });
  it("las cuotas facturadas se pagan enteras: no alargan la ruta", () => {
    const doc = libro({ annualRatePercent: 80 }, [compra("b", 10_000, "2026-10-20", { installments: { count: 2, startMonth: "2026-12" } })]);
    const reading = creditCostReading(doc, "visa", "PEN", "2026-12-20")!;
    expect(reading.minimumPaymentMinor).toBe(5_000);
    expect(reading.payoff).toEqual({ months: 1, totalInterestMinor: 0, totalPaidMinor: 10_000, amortizes: true });
  });
  it("sin deuda no hay ruta", () => {
    expect(simulateMinimumRoute(0, 0.05, "PEN")).toEqual({ months: 0, totalInterestMinor: 0, totalPaidMinor: 0, amortizes: true });
  });

  it("dice de qué se compone lo estimado, y nada cuando el dato es del banco o un porcentaje", () => {
    const doc = libro({ annualRatePercent: 80 }, [compra("a", 360_000, "2026-10-20")]);
    const parts = statementMinimumParts(doc, "visa", hoy)!;
    expect(parts.arrearsMinor).toBe(10_000);
    expect(parts.interestMinor).toBeGreaterThan(0);
    expect(parts.capitalMinor + parts.quotasMinor + parts.arrearsMinor + parts.interestMinor).toBe(statementMinimum(doc, "visa", hoy)!.minimumMinor);
    expect(statementMinimumParts(libro({ minimumPaymentPercent: 5 }, [compra("a", 360_000, "2026-11-20")]), "visa", hoy)).toBeNull();
    expect(statementMinimumParts(libro({}, []), "visa", hoy)).toBeNull();
  });
});
