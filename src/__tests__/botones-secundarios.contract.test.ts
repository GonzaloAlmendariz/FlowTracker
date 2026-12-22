import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/* Los botones secundarios fueron blancos sobre tarjetas blancas (diciembre de
 * 2026) y cada vista lo parchó por su cuenta con un borde. El relleno sale de
 * un solo token, y en modo claro ese token no puede volver a ser blanco. */
const blanco = (valor: string) => /rgb\(\s*255[\s,]+255[\s,]+255/.test(valor) || /#fff(?:fff)?\b/i.test(valor) || /--contenido/.test(valor);
const hoja = (nombre: string) => readFileSync(resolve(__dirname, "../styles", nombre), "utf8");
const tokenClaro = (css: string) => {
  const bloque = css.match(/:root\[data-material\] \{([\s\S]*?)\n\}/)?.[1] ?? "";
  return bloque.match(/--glass-control:\s*([^;]+);/)?.[1] ?? "";
};

describe("botones secundarios en modo claro", () => {
  it("reconoce un relleno blanco", () => {
    expect(blanco("rgb(255 255 255 / 0.62)")).toBe(true);
    expect(blanco("var(--contenido-alto)")).toBe(true);
    expect(blanco("rgb(28 28 26 / 0.065)")).toBe(false);
  });

  it("se distinguen del papel", () => {
    const valor = tokenClaro(hoja("11-vidrio.css"));
    expect(valor).not.toBe("");
    expect(blanco(valor)).toBe(false);
    expect(hoja("12-vistas.css")).not.toMatch(/--glass-control:/);
  });
});
