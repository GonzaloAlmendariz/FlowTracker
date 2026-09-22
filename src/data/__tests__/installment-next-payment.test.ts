import { describe, expect, it } from "vitest";
import { installmentOutlook } from "../selectors";
import { card, emptyDoc, expense } from "./helpers";

/* La cuota siguiente dice cuándo se PAGA, que es otra fecha que el mes en
 * que se factura.
 *
 * `nextDueMonth` es el mes del ESTADO. Con un cierre y un pago en meses
 * distintos —la Mastercard de Gonzalo cierra el 4 y paga el 1— la cuota que
 * cae en el estado de octubre se paga el 1 de noviembre, y la fila decía
 * «Próxima: oct. 26» a secas: un mes de diferencia en la única fecha que
 * daba. Es la misma ambigüedad que se cerró en el resto de Crédito. */
const libro = (closingDay: number, dueDay: number) => emptyDoc({
  creditCards: [card("c1", { closingDay, dueDay, currency: "PEN" })],
  movements: [expense({
    id: "m1", amountMinor: 300000, date: "2026-08-20", paymentMethod: "credit",
    cardId: "c1", cardCurrency: "PEN", installments: { count: 12, startMonth: "2026-09" }
  })]
});

describe("la próxima cuota de un plan", () => {
  it("con el pago en el mes siguiente al cierre, la fecha cae el mes de después", () => {
    const plan = installmentOutlook(libro(4, 1), "2026-09", 12, "2026-09-22").plans[0];
    expect(plan.nextDueMonth).toBe("2026-10");
    expect(plan.nextPaidOn).toBe("2026-11-01");
  });

  it("con el pago DESPUÉS del cierre en el mismo mes, cae ese mismo mes", () => {
    const plan = installmentOutlook(libro(4, 15), "2026-09", 12, "2026-09-22").plans[0];
    expect(plan.nextDueMonth).toBe("2026-10");
    expect(plan.nextPaidOn).toBe("2026-10-15");
  });

  it("un plan sin cuotas pendientes no propone fecha", () => {
    const saldado = emptyDoc({
      creditCards: [card("c1", { closingDay: 4, dueDay: 1, currency: "PEN" })],
      movements: [expense({
        id: "m1", amountMinor: 100000, date: "2025-01-10", paymentMethod: "credit",
        cardId: "c1", cardCurrency: "PEN", installments: { count: 2, startMonth: "2025-02" }
      })]
    });
    const plan = installmentOutlook(saldado, "2026-09", 12, "2026-09-22").plans[0];
    expect(plan?.nextPaidOn).toBeUndefined();
  });
});
