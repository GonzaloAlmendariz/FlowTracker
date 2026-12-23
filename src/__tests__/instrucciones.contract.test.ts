/* Las instrucciones para Claude y Codex envejecen sin que nadie lo note. El
 * CLAUDE.md de diciembre de 2026 citaba archivos borrados, ramas que ya no
 * existían y la versión de septiembre, y pasó de 62 a 245 renglones porque cada
 * PR le sumaba el suyo. Aquí se nota en el PR que lo provoca: una ruta o un
 * comando que ya no existe, o un CLAUDE.md que vuelve a crecer. */
import { existsSync, globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(__dirname, "../..");
const leer = (archivo: string) => readFileSync(resolve(raiz, archivo), "utf8");

const TOPE_RENGLONES = 110;
const reglas = globSync(".claude/rules/*.md", { cwd: raiz }).sort();
const instrucciones = ["CLAUDE.md", "AGENTS.md", ".claude/skills/verify/SKILL.md", ".claude/skills/publicar/SKILL.md", ...globSync(".claude/agents/*.md", { cwd: raiz }), ...reglas];
const comandos = new Set(Object.keys(JSON.parse(leer("package.json")).scripts));

/** Lo que el texto cita y no existe: rutas entre comillas invertidas o en un enlace, y `npm run`. */
export const citasRotas = (texto: string): string[] => {
  const rutas = [...texto.matchAll(/(?:`|\]\()((?:src|scripts|docs|worker|public|brand|electron|\.claude|\.github)\/[^\s`)]*)/g)].map((m) => m[1]);
  return [
    ...rutas.filter((ruta) => (/[*{]/.test(ruta) ? !globSync(ruta, { cwd: raiz }).length : !existsSync(resolve(raiz, ruta)))),
    ...[...texto.matchAll(/npm run (?:-s )?([\w:-]+)/g)].map((m) => m[1]).filter((nombre) => !comandos.has(nombre)).map((nombre) => `npm run ${nombre}`)
  ];
};
/** Las rutas que activan una regla: sin ninguna viva, la regla no se carga nunca. */
export const activadores = (regla: string): string[] => [...(regla.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "").matchAll(/^\s+- "(.+)"$/gm)].map((m) => m[1]);

describe("instrucciones para Claude y Codex", () => {
  it("reconoce una cita rota", () => {
    expect(citasRotas("Mira `src/no-existe.ts`, `docs/*.nada` y corre `npm run qa:nada`.")).toEqual(["src/no-existe.ts", "docs/*.nada", "npm run qa:nada"]);
    expect(citasRotas("El [plan](docs/no-existe.md) de la marca (brand/semantics).")).toEqual(["docs/no-existe.md"]);
    expect(citasRotas("Mira `src/App.tsx`, `src/data/house*.ts` y corre `npm run build`.")).toEqual([]);
  });

  it.each(instrucciones)("%s cita rutas y comandos que existen", (archivo) => {
    expect(citasRotas(leer(archivo))).toEqual([]);
  });

  it.each(reglas)("%s se activa con archivos que existen", (archivo) => {
    const rutas = activadores(leer(archivo));
    expect(rutas.length).toBeGreaterThan(0);
    expect(rutas.filter((ruta) => !globSync(ruta, { cwd: raiz }).length)).toEqual([]);
  });

  it("CLAUDE.md sigue corto", () => {
    expect(leer("CLAUDE.md").trimEnd().split("\n").length, "Lo que hizo un PR no va en CLAUDE.md. Una regla de un área va en .claude/rules/").toBeLessThanOrEqual(TOPE_RENGLONES);
  });
});
