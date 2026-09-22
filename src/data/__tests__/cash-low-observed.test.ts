import { describe, expect, it } from "vitest";
import { monthlyCashLowPoints } from "../selectors";
import { account, emptyDoc, income } from "./helpers";

/* Un mes anterior a que exista una cuenta no tuvo un saldo mínimo de cero:
 * no tuvo saldo. `accountBalance` devuelve 0 antes del ancla —correcto, el
 * saldo inicial ya resume lo de antes— y el recorrido diario lo tomaba como
 * un mínimo real. Con el libro de Gonzalo, cuyas cuentas arrancan el 20 de
 * setiembre, «Saldo mínimo» daba S/ 0.00 los DOCE meses: once que no
 * existían y uno cuyo mínimo salía de los días previos al ancla. */
const doc = emptyDoc({
  accounts: [{ ...account("a1", "PEN", 50000), openingAsOf: "2026-09-20" }],
  movements: [income({ amountMinor: 20000, date: "2026-09-22", accountId: "a1", sourceId: "s1" })]
});

describe("monthlyCashLowPoints", () => {
  const serie = monthlyCashLowPoints(doc, "2026-09", 12, "PEN", "2026-09-24");

  it("los meses anteriores al ancla no están observados", () => {
    expect(serie.slice(0, 11).every((punto) => punto.observed === false)).toBe(true);
  });

  it("el mes del ancla sí, y su mínimo NO es cero", () => {
    const septiembre = serie.at(-1)!;
    expect(septiembre.observed).toBe(true);
    expect(septiembre.minimumMinor).toBe(50000);
  });

  it("sin ninguna cuenta líquida no hay mes observado", () => {
    const vacio = monthlyCashLowPoints(emptyDoc(), "2026-09", 3, "PEN", "2026-09-24");
    expect(vacio.every((punto) => punto.observed === false)).toBe(true);
  });

  it("una cuenta en otra moneda no da observación en PEN", () => {
    const enDolares = emptyDoc({ accounts: [{ ...account("u1", "USD", 50000), openingAsOf: "2026-01-01" }] });
    expect(monthlyCashLowPoints(enDolares, "2026-09", 3, "PEN", "2026-09-24").every((p) => p.observed === false)).toBe(true);
    expect(monthlyCashLowPoints(enDolares, "2026-09", 3, "USD", "2026-09-24").every((p) => p.observed === true)).toBe(true);
  });
});
