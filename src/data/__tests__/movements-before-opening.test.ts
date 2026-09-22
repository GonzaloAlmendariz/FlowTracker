import { describe, expect, it } from "vitest";
import { accountBalance, movementsBeforeOpening } from "../selectors";
import { account, emptyDoc, expense, income, transfer, ref } from "./helpers";

/* Un movimiento fechado antes del ancla de su cuenta no aparece en NINGÚN
 * saldo fechado hasta que llega esa fecha, y la pantalla lo imprime igual en
 * su columna de ingresos. En el libro de prueba de la demo, sus tres cuentas están
 * ancladas al 20 de setiembre y tiene un ingreso de S/ 500.00 del día 10: la
 * tabla del día a día decía «10 sep · Ingresos S/ 500.00 · Saldo S/ 0.00» y
 * el saldo aparecía de la nada el 20 sin ningún movimiento que lo explicara.
 * La aritmética no cambia; la cuenta lo declara. */
const cuenta = (over = {}) => ({ ...account("a1", "PEN", 0), openingAsOf: "2026-09-20", ...over });

describe("movementsBeforeOpening", () => {
  it("cuenta el ingreso anterior al ancla, que es el caso real", () => {
    const doc = emptyDoc({
      accounts: [cuenta()],
      movements: [income({ amountMinor: 50000, date: "2026-09-10", accountId: "a1", sourceId: "s1" })]
    });
    expect(movementsBeforeOpening(doc, "a1")).toBe(1);
    // Y se comprueba el síntoma: ese día el saldo fechado sigue siendo cero.
    expect(accountBalance(doc, "a1", "2026-09-10")).toBe(0);
  });

  it("el mismo día del ancla ya cuenta y no se marca", () => {
    const doc = emptyDoc({
      accounts: [cuenta()],
      movements: [income({ amountMinor: 50000, date: "2026-09-20", accountId: "a1", sourceId: "s1" })]
    });
    expect(movementsBeforeOpening(doc, "a1")).toBe(0);
    expect(accountBalance(doc, "a1", "2026-09-20")).toBe(50000);
  });

  it("también un gasto de débito y una transferencia de cualquiera de sus dos piernas", () => {
    const doc = emptyDoc({
      accounts: [cuenta(), { ...account("a2", "PEN", 0), openingAsOf: "2026-01-01" }],
      movements: [
        expense({ amountMinor: 1000, date: "2026-09-01", accountId: "a1", paymentMethod: "debit" }),
        transfer({ amountMinor: 2000, date: "2026-09-02", from: ref("account", "a2"), to: ref("account", "a1") }),
        transfer({ amountMinor: 3000, date: "2026-09-03", from: ref("account", "a1"), to: ref("account", "a2") })
      ]
    });
    expect(movementsBeforeOpening(doc, "a1")).toBe(3);
    expect(movementsBeforeOpening(doc, "a2")).toBe(0);
  });

  it("un gasto con TARJETA no toca la cuenta, así que no se marca", () => {
    const doc = emptyDoc({
      accounts: [cuenta()],
      movements: [expense({ amountMinor: 1000, date: "2026-09-01", paymentMethod: "credit", cardId: "c1", accountId: "a1" })]
    });
    expect(movementsBeforeOpening(doc, "a1")).toBe(0);
  });

  it("lo borrado no se cuenta, y una cuenta que no existe da cero", () => {
    const doc = emptyDoc({
      accounts: [cuenta()],
      movements: [income({ amountMinor: 50000, date: "2026-09-10", accountId: "a1", sourceId: "s1", deletedAt: 1 })]
    });
    expect(movementsBeforeOpening(doc, "a1")).toBe(0);
    expect(movementsBeforeOpening(doc, "no-existe")).toBe(0);
  });
});
