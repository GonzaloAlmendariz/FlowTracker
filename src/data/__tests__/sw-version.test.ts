import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/* La caché del service worker lleva la versión de la app en el nombre. Se
 * quedó en 2.3.1 (una versión de la IDENTIDAD, no de la app) mientras
 * `package.json` decía 2.2.0: nadie sabía cuál subir al publicar. Ahora hay
 * una sola: la de `package.json`, y el service worker la repite. */
describe("la caché del service worker sigue la versión de la app", () => {
  const lee = (ruta: string) => readFileSync(resolve(__dirname, "../../..", ruta), "utf8");

  it("el nombre de la caché nombra la versión de package.json", () => {
    const { version } = JSON.parse(lee("package.json")) as { version: string };
    const cache = lee("public/sw.js").match(/const CACHE = "([^"]+)"/)?.[1];
    expect(cache).toBe(`flowtracker-shell-${version}-v1`);
  });
});
