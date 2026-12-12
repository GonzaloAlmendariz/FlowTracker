import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CycleTimeline } from "../HouseCycle";

/* El número del cierre del ciclo («24») no se dibuja debajo de una fecha que
   cae en los últimos días: se encimaban dos rótulos en el teléfono. */
const ciclo = { startDate: "2026-11-25", endDate: "2026-12-24", days: 30, label: "Ciclo de diciembre" };
const endMarks = (html: string) => (html.match(/is-end/g) ?? []).length;

describe("los extremos de la línea del ciclo", () => {
  it("muestra el cierre cuando nada le cae encima", () => {
    const html = renderToStaticMarkup(createElement(CycleTimeline, { ...ciclo, today: "2026-12-05", events: [{ key: "a", date: "2026-12-04", label: "Alquiler" }] }));
    expect(endMarks(html)).toBe(1);
  });

  it("calla el cierre cuando un pago cae el último día", () => {
    const html = renderToStaticMarkup(createElement(CycleTimeline, { ...ciclo, today: "2026-12-05", events: [{ key: "a", date: "2026-12-24", label: "Gas" }] }));
    expect(endMarks(html)).toBe(0);
  });

  it("calla el cierre cuando hoy está al final, como antes", () => {
    const html = renderToStaticMarkup(createElement(CycleTimeline, { ...ciclo, today: "2026-12-23", events: [] }));
    expect(endMarks(html)).toBe(0);
  });
});
