// «Si una tarjeta tiene en soles y en dólares, ambas pueden ir en una sola
// tarjeta» (Gonzalo, 2026-12-12): un estado de cuenta en dos monedas es UN pago.
import { describe, expect, it } from "vitest";
import { juntarMonedasDeTarjeta, montosDelPago, type UpcomingPayment } from "../readings";

const pago = (over: Partial<UpcomingPayment>): UpcomingPayment => ({
  id: "x", kind: "tarjeta", sourceId: "oro", label: "Visa Oro", date: "2026-12-05",
  amountMinor: 21_845, currency: "PEN", daysAway: -7, overdue: true, ...over
});

describe("pagos de una tarjeta en dos monedas", () => {
  it("la misma tarjeta, el mismo día: una fila con los dos montos", () => {
    const filas = juntarMonedasDeTarjeta([pago({ id: "a" }), pago({ id: "b", amountMinor: 10_630, currency: "USD" }), pago({ id: "c", sourceId: "sip", label: "SIP" })]);
    expect(filas).toHaveLength(2);
    expect(filas[0].otrasMonedas).toEqual([{ amountMinor: 10_630, currency: "USD" }]);
    expect(montosDelPago(filas[0])).toMatch(/S\/\s?218\.45 · (US\$|USD)\s?106\.30/);
    expect(filas[1].otrasMonedas).toBeUndefined();
  });

  it("fechas distintas no se juntan, ni lo vencido con lo que vence", () => {
    const filas = juntarMonedasDeTarjeta([pago({}), pago({ currency: "USD", date: "2027-01-05", overdue: false, daysAway: 24 })]);
    expect(filas).toHaveLength(2);
  });

  it("no toca los préstamos ni los fijos", () => {
    const filas = juntarMonedasDeTarjeta([pago({ kind: "recurrente", sourceId: "r" }), pago({ kind: "recurrente", sourceId: "r", currency: "USD" })]);
    expect(filas).toHaveLength(2);
  });
});
