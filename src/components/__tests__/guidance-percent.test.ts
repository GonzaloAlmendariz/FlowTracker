/* U8.7 · La barra de una lectura en % se sacaba RE-PARSEANDO el texto ya
 * formateado. Hoy el texto es «65%» y funciona, pero cualquier cambio de
 * formato la rompe en silencio: en es-PE «1,234.5 %» se leía 1.234, y un
 * «−12 %» con el signo tipográfico no daba barra. El ítem lleva su número. */
import { describe, expect, it } from "vitest";
import { guidancePercent } from "../AnalysisPrimitives";
import { guidance } from "../../lib/guidance";
import { emptyDoc, account, expense, income } from "../../data/__tests__/helpers";
import type { ProfileDocument } from "../../data/model";

describe("la barra de una lectura en porcentaje", () => {
  it("usa el número del ítem, no el texto", () => {
    expect(guidancePercent({ id: "x", label: "x", value: "1,234.5 %", detail: "", formula: "", percent: 42 })).toBe(42);
  });
  it("guidance() entrega el número de cada lectura en %", () => {
    const doc = emptyDoc({
      accounts: [account("a1")],
      movements: [income({ id: "i", amountMinor: 100_000, accountId: "a1", sourceId: "s1", date: "2026-09-05" }), expense({ id: "g", amountMinor: 35_000, accountId: "a1", date: "2026-09-06", behavior: "fixed" })]
    } as Partial<ProfileDocument>);
    const conPorcentaje = guidance(doc, "2026-09").filter((item) => item.value.endsWith("%"));
    expect(conPorcentaje.length).toBeGreaterThan(0);
    for (const item of conPorcentaje) expect(item.percent).toBe(Number(item.value.replace("%", "")));
  });
});
