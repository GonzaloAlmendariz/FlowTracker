// Inversiones y bienes: valen lo que dice su última anotación, entran al patrimonio
// neto y nunca al saldo disponible ni a la proyección de caja.
import { describe, expect, it } from "vitest";
import { assetValue, convertDocumentTo, knownCashForecast, liquidBalancesByCurrency, netWorthByCurrency, netWorthCompositionTrend } from "../selectors";
import { account, emptyDoc, T0 } from "./helpers";
import type { Asset } from "../model";

const fondo: Asset = {
  id: "fondo", name: "Fondo mutuo", kind: "inversion", currency: "PEN", updatedAt: T0,
  valuations: [{ date: "2026-06-30", valueMinor: 1_000_000 }, { date: "2026-08-31", valueMinor: 1_080_000 }]
};

describe("assetValue", () => {
  it("es la última anotación hasta la fecha", () => {
    expect(assetValue(fondo, "2026-06-01")).toBe(0);
    expect(assetValue(fondo, "2026-07-15")).toBe(1_000_000);
    expect(assetValue(fondo, "2026-09-24")).toBe(1_080_000);
    expect(assetValue(fondo)).toBe(1_080_000);
  });
});

describe("inversiones en el patrimonio", () => {
  const doc = emptyDoc({ accounts: [account("acc", "PEN", 200_000)], assets: [fondo] });

  it("suman al patrimonio neto y no al saldo disponible", () => {
    expect(netWorthByCurrency(doc, "2026-09-24").PEN).toBe(1_280_000);
    expect(liquidBalancesByCurrency(doc, "2026-09-24").PEN).toBe(200_000);
    expect(knownCashForecast(doc, "2026-09-24", 30).openingBalanceMinor).toBe(200_000);
  });

  it("la composición del patrimonio cuadra con la cifra de patrimonio", () => {
    const point = netWorthCompositionTrend(doc, "2026-09", 1, "PEN", "2026-09-24").at(-1)!;
    expect(point.netWorthMinor).toBe(netWorthByCurrency(doc, "2026-09-24").PEN);
  });

  it("un bien borrado deja de contar", () => {
    expect(netWorthByCurrency({ ...doc, assets: [{ ...fondo, deletedAt: 1 }] }, "2026-09-24").PEN).toBe(200_000);
  });

  it("se convierte con el tipo de cambio manual como todo lo demás", () => {
    const usd = emptyDoc({
      accounts: [account("acc", "PEN", 0)],
      assets: [{ ...fondo, currency: "USD", valuations: [{ date: "2026-08-31", valueMinor: 100_000 }] }],
      preferences: { ...emptyDoc().preferences, manualFxRate: { base: "PEN", rates: { USD: 3.7 }, asOf: "2026-09-01" } }
    });
    const converted = convertDocumentTo(usd, "PEN")!;
    expect(netWorthByCurrency(converted, "2026-09-24").PEN).toBe(370_000);
  });
});
