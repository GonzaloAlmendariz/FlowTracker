import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { conTransicion } from "../transicionPestana";

/* Gonzalo, 2026-12-13: «cuando cambio de sección la barra desaparece». La
   View Transition del documento pintaba una foto del contenido encima de la
   barra de abajo mientras duraba. El cambio de pestaña ya no la usa. */

function falso(reducido: boolean) {
  const clases = new Set<string>();
  const oyentes: (() => void)[] = [];
  const contenido = {
    offsetWidth: 0,
    classList: { add: (c: string) => clases.add(c), remove: (c: string) => clases.delete(c) },
    addEventListener: (_: string, fn: () => void) => oyentes.push(fn)
  };
  const doc = {
    defaultView: { matchMedia: () => ({ matches: reducido }) },
    querySelector: (sel: string) => (sel === ".main-content" ? contenido : null)
  } as unknown as Document;
  return { doc, clases, terminar: () => oyentes.splice(0).forEach((fn) => fn()) };
}

describe("cambio de pestaña sin tapar la barra de abajo", () => {
  it("aplica el cambio en el acto y anima solo el contenido", () => {
    const { doc, clases, terminar } = falso(false);
    let aplicado = false;
    conTransicion(() => { aplicado = true; }, doc);
    expect(aplicado).toBe(true);
    expect(clases.has("entra-pestana")).toBe(true);
    terminar();
    expect(clases.has("entra-pestana")).toBe(false);
  });

  it("con movimiento reducido no anima nada", () => {
    const { doc, clases } = falso(true);
    conTransicion(() => {}, doc);
    expect(clases.size).toBe(0);
  });

  it("ni la app ni los estilos vuelven a la View Transition del documento para cambiar de pestaña", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const css = readFileSync("src/styles/16-microinteracciones.css", "utf8");
    expect(app).not.toMatch(/startViewTransition/);
    expect(css).not.toMatch(/view-transition-name:\s*contenido/);
  });
});
