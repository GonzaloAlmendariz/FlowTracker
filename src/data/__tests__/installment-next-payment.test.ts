import { describe, expect, it } from "vitest";
import type { Movement } from "../model";
import { installmentOutlook } from "../selectors";
import { card, emptyDoc, expense, transfer } from "./helpers";

/* La cuota siguiente dice cuándo se PAGA, que es otra fecha que el mes en
 * que se factura.
 *
 * `nextDueMonth` es el mes del ESTADO. Con un cierre y un pago en meses
 * distintos —la Mastercard de Gonzalo cierra el 4 y paga el 1— la cuota que
 * cae en el estado de octubre se paga el 1 de noviembre, y la fila decía
 * «Próxima: oct. 26» a secas: un mes de diferencia en la única fecha que
 * daba. Es la misma ambigüedad que se cerró en el resto de Crédito. */
const libro = (closingDay: number, dueDay: number, ...pagos: Movement[]) => emptyDoc({
  creditCards: [card("c1", { closingDay, dueDay, currency: "PEN" })],
  movements: [expense({
    id: "m1", amountMinor: 300000, date: "2026-08-20", paymentMethod: "credit",
    cardId: "c1", cardCurrency: "PEN", installments: { count: 12, startMonth: "2026-09" }
  }), ...pagos]
});
const pago = (amountMinor: number, date: string) => transfer({ amountMinor, date, from: { kind: "account", id: "a1" }, to: { kind: "card", id: "c1", currency: "PEN" } });

describe("la próxima cuota de un plan", () => {
  it("con el pago en el mes siguiente al cierre, la fecha cae el mes de después", () => {
    const plan = installmentOutlook(libro(4, 1, pago(25000, "2026-09-20")), "2026-09", 12, "2026-09-22").plans[0];
    expect(plan.nextDueMonth).toBe("2026-10");
    expect(plan.nextPaidOn).toBe("2026-11-01");
  });

  it("con el pago DESPUÉS del cierre en el mismo mes, cae ese mismo mes", () => {
    const plan = installmentOutlook(libro(4, 15, pago(25000, "2026-09-14")), "2026-09", 12, "2026-09-22").plans[0];
    expect(plan.nextDueMonth).toBe("2026-10");
    expect(plan.nextPaidOn).toBe("2026-10-15");
  });

  it("un plan sin cuotas pendientes no propone fecha", () => {
    const saldado = emptyDoc({
      creditCards: [card("c1", { closingDay: 4, dueDay: 1, currency: "PEN" })],
      movements: [expense({
        id: "m1", amountMinor: 100000, date: "2025-01-10", paymentMethod: "credit",
        cardId: "c1", cardCurrency: "PEN", installments: { count: 2, startMonth: "2025-02" }
      }), pago(100000, "2025-02-28")]
    });
    const plan = installmentOutlook(saldado, "2026-09", 12, "2026-09-22").plans[0];
    expect(plan?.nextPaidOn).toBeUndefined();
  });

  /* DEU-24: la cuota facturada y sin pagar es la próxima que se paga. Antes la
     fila saltaba a la del mes siguiente y ese pago no figuraba. */
  it("con la cuota facturada sin pagar, la próxima es ésa y su mes la cuenta", () => {
    const outlook = installmentOutlook(libro(4, 1), "2026-09", 12, "2026-09-22");
    expect(outlook.plans[0]).toMatchObject({ nextPaidOn: "2026-10-01", paidCount: 1, billedMinor: 25000, billedQuotas: [{ index: 1, partial: false, pendingMinor: 25000 }] });
    expect(outlook.byPaymentMonth[0]).toMatchObject({ month: "2026-10", amountMinor: 25000 });
    expect(outlook.billedMinorByCurrency.PEN! + outlook.committedMinorByCurrency.PEN!).toBe(300000);
  });

  it("con un pago parcial del estado, la cuota queda como facturada en parte", () => {
    const plan = installmentOutlook(libro(4, 1, pago(10000, "2026-09-20")), "2026-09", 12, "2026-09-22").plans[0];
    expect(plan.billedQuotas).toMatchObject([{ index: 1, partial: true, pendingMinor: 15000 }]);
  });

  it("una cuota vencida cuenta en el mes de hoy", () => {
    const outlook = installmentOutlook(libro(4, 15), "2026-09", 12, "2026-09-22");
    expect(outlook.plans[0].nextPaidOn).toBe("2026-09-15");
    expect(outlook.byPaymentMonth[0]).toMatchObject({ month: "2026-09", amountMinor: 25000 });
  });
});
