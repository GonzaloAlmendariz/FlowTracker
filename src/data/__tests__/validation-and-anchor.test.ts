/* D15 · Lo que la validación dejaba entrar (por importación o sync) y rompía
 *   las cuentas: transferencias que SALEN de una tarjeta o un préstamo —ningún
 *   saldo las descuenta, así que creaban plata—, un monto recibido distinto
 *   del enviado en la misma moneda, cuotas con un mes imposible (daban
 *   «NaN-NaN-NaN», una cuota futura eterna) o sin tope, y días de cierre o
 *   pago fuera de 1–31.
 * D16 · La tarjeta sin ancla recibía la fecha de HOY en UTC: después de las
 *   19:00 en Lima ya era mañana y la deuda de hoy salía en cero. */
import { describe, expect, it } from "vitest";
import { validateMovement } from "../validate";
import { isValidDocumentShape } from "../schema";
import { backfillDocument } from "../migrate";
import { account, card, emptyDoc } from "./helpers";

const doc = emptyDoc({
  accounts: [account("acc", "PEN", 100_000), account("otra", "PEN", 0)],
  categories: [{ id: "food", name: "Comida", colorRole: "food", iconKey: "food", updatedAt: 0 }],
  creditCards: [card("visa", { currency: "PEN", openingDebtMinor: 50_000 })],
  loans: [{ id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-01-01", installmentMinor: 1_000, dueDay: 10, colorRole: "transport", iconKey: "transport", updatedAt: 0 } as never]
});
const errores = (input: object) => validateMovement(input as never, doc).errors;

describe("validación de movimientos", () => {
  it("una transferencia no puede salir de una tarjeta ni de un préstamo", () => {
    expect(errores({ kind: "transfer", amountMinor: 1_000, date: "2026-09-01", from: { kind: "card", id: "visa" }, to: { kind: "account", id: "acc" } })).not.toEqual([]);
    expect(errores({ kind: "transfer", amountMinor: 1_000, date: "2026-09-01", from: { kind: "loan", id: "auto" }, to: { kind: "account", id: "acc" } })).not.toEqual([]);
  });

  it("pagar la tarjeta o el préstamo desde una cuenta sigue valiendo", () => {
    expect(errores({ kind: "transfer", amountMinor: 1_000, date: "2026-09-01", from: { kind: "account", id: "acc" }, to: { kind: "card", id: "visa" } })).toEqual([]);
    expect(errores({ kind: "transfer", amountMinor: 1_000, date: "2026-09-01", from: { kind: "account", id: "acc" }, to: { kind: "loan", id: "auto" } })).toEqual([]);
  });

  it("en la misma moneda, lo recibido es lo enviado", () => {
    expect(errores({ kind: "transfer", amountMinor: 1_000, amountToMinor: 5_000, date: "2026-09-01", from: { kind: "account", id: "acc" }, to: { kind: "account", id: "otra" } })).not.toEqual([]);
  });

  it("las cuotas necesitan un mes real y un número razonable", () => {
    const gasto = { kind: "expense", amountMinor: 1_000, date: "2026-09-01", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "food", behavior: "flexible" };
    expect(errores({ ...gasto, installments: { count: 3, startMonth: "2026-13" } })).not.toEqual([]);
    expect(errores({ ...gasto, installments: { count: 3, startMonth: "ayer" } })).not.toEqual([]);
    expect(errores({ ...gasto, installments: { count: 100_000, startMonth: "2026-09" } })).not.toEqual([]);
    expect(errores({ ...gasto, installments: { count: 3, startMonth: "2026-09" } })).toEqual([]);
  });
});

describe("forma del documento", () => {
  it("días de cierre y de pago fuera de 1–31 no pasan la frontera", () => {
    expect(isValidDocumentShape({ ...doc, creditCards: [card("visa", { closingDay: 0 })] })).toBe(false);
    expect(isValidDocumentShape({ ...doc, creditCards: [card("visa", { dueDay: 45 })] })).toBe(false);
    expect(isValidDocumentShape(doc)).toBe(true);
  });
});

describe("ancla de una tarjeta que llegó sin ella", () => {
  it("es la fecha de hoy en Lima, no en UTC", () => {
    const ochoDeLaNoche = Date.parse("2026-09-28T01:00:00Z"); // 27-sep 20:00 en Lima
    const sinAncla = { ...doc, creditCards: [{ ...card("visa"), openingAsOf: undefined }] } as never;
    expect(backfillDocument(sinAncla, ochoDeLaNoche).creditCards[0].openingAsOf).toBe("2026-09-27");
  });
});
