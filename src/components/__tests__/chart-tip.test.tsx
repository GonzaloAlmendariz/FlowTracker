import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChartTip } from "../ChartKit";

/* En el teléfono la burbuja del gráfico partía el monto: «S/» arriba y
   «28,630.90» abajo. El monto va en su propio elemento, que no se parte. */
describe("la burbuja del gráfico", () => {
  it("deja el monto entero en un elemento que no se parte", () => {
    const html = renderToStaticMarkup(<ChartTip active label="9" unit="S/" payload={[{ name: "Saldo en cuentas", value: 28630.9, color: "red" }]} />);
    const monto = html.match(/<b class="chart-tt-value">([^<]*)<\/b>/)?.[1];
    expect(monto).toBeDefined();
    expect(monto).toMatch(/^S\/\s?28,630\.90$/);
    expect(html).toContain("Saldo en cuentas: ");
  });
});
