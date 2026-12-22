import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/* Un token mal escrito no da error: el color, simplemente, no se aplica.
 * `--color-ink-secondary` se usó 18 veces sin existir y nadie lo vio
 * (ronda del 2026-12-21). Todo `var(--algo)` sin respaldo tiene que estar
 * definido en una hoja o puesto desde un componente. */
const raiz = resolve(__dirname, "..");
const archivos = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "__tests__" ? [] : archivos(path);
  return /\.(css|tsx?)$/.test(name) && !name.startsWith("zz-") ? [path] : [];
});
const todos = archivos(raiz).map((path) => ({ path, text: readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));

/** Los que ya estaban y son de otra pantalla. Esta lista sólo se acorta. */
const POR_ARREGLAR = ["--color-accent", "--domain-gap", "--kit-content-track-lg", "--material-soft", "--stroke-hairline"];

const tokensSinDefinir = (fuentes: { path: string; text: string }[]): string[] => {
  const definidos = new Set(fuentes.flatMap(({ text }) => [
    ...[...text.matchAll(/(--[\w-]+)["']?\s*:/g)].map((m) => m[1]),
    ...[...text.matchAll(/\["(--[\w-]+)"/g)].map((m) => m[1]),
    ...[...text.matchAll(/setProperty\("(--[\w-]+)"/g)].map((m) => m[1])
  ]));
  return [...new Set(fuentes.filter(({ path }) => path.endsWith(".css"))
    .flatMap(({ text }) => [...text.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1]))
    .filter((token) => !definidos.has(token) && !token.startsWith("--radix-")))].sort();
};

describe("los tokens que se usan existen", () => {
  const sueltos = tokensSinDefinir(todos);

  it("distingue uno inventado de uno definido, puesto desde un componente o con respaldo", () => {
    expect(tokensSinDefinir([
      { path: "a.css", text: ":root { --tinta: black; } .a { color: var(--tinta); width: var(--ancho); fill: var(--tono); } .b { color: var(--tinta-dos); gap: var(--aire, 4px); }" },
      { path: "b.tsx", text: 'style={{ ["--ancho" as string]: 1, "--tono": hue }}' }
    ])).toEqual(["--tinta-dos"]);
  });

  it("ninguna hoja usa un token sin definir", () => {
    expect(sueltos.filter((token) => !POR_ARREGLAR.includes(token)), "No existe: usa uno de src/styles/01-base.css").toEqual([]);
  });
  it("la lista de pendientes está al día", () => {
    expect(POR_ARREGLAR.filter((token) => !sueltos.includes(token)), "Ya no se usa o ya existe: quítalo de POR_ARREGLAR").toEqual([]);
  });
});

/* Gonzalo, 2026-12-20: ni casillas del navegador ni botones con aspecto de
   enlace. Estas pantallas ya no tienen ninguno. */
describe("Inicio, Movimientos y Análisis usan los controles de la app", () => {
  it.each(["Home", "HomeSummary", "CashNow", "PersonalCycle", "Movements", "MovementsDesk", "TransactionList", "Readings"])("%s", (name) => {
    const text = readFileSync(resolve(raiz, "components", `${name}.tsx`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(text).not.toMatch(/className="[^"]*\btext-button\b/);
    expect(text).not.toMatch(/type="checkbox"/);
  });
});
