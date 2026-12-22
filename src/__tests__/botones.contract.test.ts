/* Un botón se ve como botón (guía de diseño, secciones 2 y 9). Gonzalo,
 * 2026-12-20: «Me pones botones con formato de enlace que ya sabes que tampoco
 * usamos». Cuenta, por archivo, los `text-button`, `text-link` y
 * `panel-link`: desde 2026-12-22 no queda ninguno («no usamos botones tipo
 * enlace»). */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(__dirname, "..");
const LINEA_BASE: Record<string, number> = JSON.parse(readFileSync(resolve(__dirname, "botones.lineaBase.json"), "utf8"));

const archivos = (carpeta: string): string[] => readdirSync(carpeta).flatMap((nombre) => {
  const ruta = join(carpeta, nombre);
  if (statSync(ruta).isDirectory()) return nombre === "__tests__" || nombre === "vendor" ? [] : archivos(ruta);
  return nombre.endsWith(".tsx") ? [ruta] : [];
});
export const contarEnlaces = (codigo: string) => (codigo.match(/["'`\s](?:text-(?:button|link)|panel-link)["'`\s]/g) ?? []).length;

describe("ningún botón con aspecto de enlace", () => {
  it("ve los que hay que ver", () => {
    expect(contarEnlaces(`<button className="text-button">a</button><button className="text-button is-x" /><i className="text-buttons" />`)).toBe(2);
    expect(contarEnlaces(`<button className="button-secondary">a</button>`)).toBe(0);
  });
  it.each(archivos(raiz).map((ruta) => [relative(raiz, ruta).replaceAll("\\", "/"), ruta]))("%s", (nombre, ruta) => {
    expect(contarEnlaces(readFileSync(ruta, "utf8")), `${nombre}: usa button-secondary`).toBeLessThanOrEqual(LINEA_BASE[nombre] ?? 0);
  });
});
