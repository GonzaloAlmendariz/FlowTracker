/* U8.5 · El formulario de una recurrente mostraba siempre «S/» y leía el monto
 * como soles, aunque la cuenta elegida fuera en dólares: «$ 1,200» del alquiler
 * quedaba escrito junto a un «S/». La moneda es la de la cuenta elegida. */
import { describe, expect, it } from "vitest";
import { monedaParaRegla } from "../selectors";
import { simboloDeMoneda } from "../money";
import { emptyDoc, account } from "./helpers";
import type { ProfileDocument } from "../model";

const doc = (): ProfileDocument => emptyDoc({
  accounts: [account("soles"), { ...account("dolares"), currency: "USD" }]
} as Partial<ProfileDocument>);

describe("la moneda del formulario de una recurrente", () => {
  it("es la de la cuenta elegida", () => {
    expect(monedaParaRegla(doc(), "dolares")).toBe("USD");
    expect(monedaParaRegla(doc(), "soles")).toBe("PEN");
  });
  it("sin cuenta elegida (tarjeta), la del libro", () => {
    expect(monedaParaRegla(doc(), "")).toBe("PEN");
  });
  it("el símbolo sigue a la moneda", () => {
    expect(simboloDeMoneda("USD")).toBe("$");
    expect(simboloDeMoneda("PEN")).toBe("S/");
    expect(simboloDeMoneda("EUR")).toBe("EUR");
  });
});
