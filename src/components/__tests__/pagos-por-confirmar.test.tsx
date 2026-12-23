import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UpcomingDues, type DueRow } from "../OverviewPrimitives";

/* Un pago a la vez (Gonzalo, 2026-12-23): una sola fila lleva el monto y el botón
 * principal; las demás se registran con el visto por el monto que muestran. */
const fila = (id: string, cambios: Partial<DueRow> = {}): DueRow => ({
  id, label: `Pago ${id}`, amountLabel: "S/ 50.00", amountDraft: "50.00", whenLabel: "vence hoy", overdue: false, postable: true, day: "2026-12-11", ...cambios
});
const pintar = (rows: DueRow[], startOpen?: boolean) => renderToStaticMarkup(
  <UpcomingDues rows={rows} ariaLabel="Tus pagos" startOpen={startOpen} onPost={() => undefined} onSkip={() => undefined} onSkipAll={() => undefined} />
);
const cuantos = (html: string, trozo: string) => html.split(trozo).length - 1;

describe("Pagos por confirmar", () => {
  it("abre sólo el primero: un campo de monto y un botón principal", () => {
    const html = pintar([fila("a"), fila("b"), fila("c")]);
    expect(cuantos(html, 'aria-expanded="true"')).toBe(1);
    expect(cuantos(html, "<input")).toBe(1);
    expect(cuantos(html, "button-primary")).toBe(1);
    expect(cuantos(html, "round-button")).toBe(2);
    expect(html).toContain('aria-label="Registrar: Pago b, S/ 50.00"');
  });

  it("la segunda lista de una tarjeta nace cerrada, sin otro botón principal", () => {
    const html = pintar([fila("a"), fila("b")], false);
    expect(cuantos(html, "button-primary")).toBe(0);
    expect(cuantos(html, "round-button")).toBe(2);
  });

  it("un fijo que varía no se registra sin ver la cifra", () => {
    const html = pintar([fila("a"), fila("luz", { estimate: true })]);
    expect(html).toContain('aria-label="Escribir el monto de Pago luz"');
    expect(html).not.toContain('aria-label="Registrar: Pago luz');
    expect(html).toContain("~S/ 50.00");
  });

  it("sin categoría o cuenta no ofrece registrar, sólo omitir", () => {
    const html = pintar([fila("a", { postable: false })]);
    expect(html).not.toContain("<input");
    expect(html).not.toContain("button-primary");
    expect(html).toContain("Omitir");
  });

  it("«Omitir las N» aparece sólo con varias fechas atrasadas", () => {
    expect(pintar([fila("a", { skipAll: 3 })])).toContain("Omitir las 3");
    expect(pintar([fila("a", { skipAll: 1 })])).not.toContain("Omitir las");
  });
});

describe("todo control contesta al presionarlo", () => {
  const css = readFileSync(resolve(import.meta.dirname, "../../styles/37-botones.css"), "utf8");
  const presionados = [...css.matchAll(/:is\(([^{}]*?)\)(?::not\([^{}]*?\))?:active/g)].map((m) => m[1]).join(",");
  it.each([".button-primary", ".button-secondary", ".button-danger", ".pill-button", ".round-button", ".chip", ".scope-chip", ".house-chip", ".month-label",
    ".card-menu-button", ".sidebar-add", ".home-digest-row", ".rule-row-open", ".plan-group-row", ".cards-row", ".account-row", ".confirmar-fila"])("%s", (clase) => {
    expect(presionados.split(/[\s,]+/)).toContain(clase);
  });
});
