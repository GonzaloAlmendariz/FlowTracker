import { describe, expect, it } from "vitest";
import { mediumKeyLabel, mediumLabel } from "../../state/display";
import type { PaymentMedium } from "../model";

/* Un medio de pago que no reconocemos NO se imprime.
 *
 * `mediumLabel` devolvía la clave tal cual, así que un documento con un
 * valor fuera del enum —uno viejo, un respaldo editado a mano, un sync de
 * otra versión— enseñaba «debit» en la lista de gastos: en inglés y en
 * jerga del modelo, junto a cifras en soles. Apareció en el libro de la
 * casa, cuyos movimientos traían `paymentMedium: "debit"`, un valor que el
 * esquema ni siquiera admite. */
describe("el rótulo de un medio de pago", () => {
  it("nombra los medios que el modelo declara", () => {
    expect(mediumLabel("transfer")).toBe("Transferencia");
    expect(mediumLabel("yape")).toBe("Yape");
    expect(mediumLabel("cash")).toBe("Efectivo");
  });

  it("y CALLA lo que no reconoce, en vez de enseñar la clave", () => {
    expect(mediumLabel("debit" as PaymentMedium)).toBeUndefined();
    expect(mediumLabel("" as PaymentMedium)).toBeUndefined();
    expect(mediumLabel(undefined)).toBeUndefined();
  });

  it("la lectura por medio tampoco enseña claves crudas", () => {
    expect(mediumKeyLabel("credit")).toBe("Crédito (tarjeta)");
    expect(mediumKeyLabel("debit")).toBe("Débito (cuenta)");
    expect(mediumKeyLabel("yape")).toBe("Yape");
    expect(mediumKeyLabel("lo-que-sea")).toBe("Otro medio");
  });

  it("un instrumento configurado manda sobre el enum: puede llamarse como quiera", () => {
    expect(mediumKeyLabel("yape", "Llave")).toBe("Llave");
  });
});
