import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readAppStyles } from "../../lib/appStyles.node";

/* Lo que entra animado se va animado.
 *
 * El aviso de abajo subía con `toast-in` y desaparecía en el mismo cuadro en
 * que se cerraba; la paleta ⌘K y varios diálogos hacían lo mismo. Ningún gate
 * de navegador corre aquí, así que se vigila leyendo: cada capa que entra con
 * una animación tiene su regla de salida, y cada componente que la pinta la
 * marca `is-leaving` mientras se va. */
const raiz = resolve(__dirname, "../..");
const css = readAppStyles(resolve(raiz, "styles.css"));
const fuente = (ruta: string) => readFileSync(resolve(raiz, ruta), "utf8");

describe("las capas se van por donde llegaron", () => {
  it.each([
    [".toast.is-leaving", "micro-toast-out"],
    [".dialog-backdrop.is-leaving", "micro-fade-out"],
    [".movement-dialog.is-leaving", "micro-pop-out"],
    ['.cmdk-content[data-state="closed"]', "micro-command-out"],
    ['.cmdk-overlay[data-state="closed"]', "micro-fade-out"]
  ])("%s tiene animación de salida", (selector, keyframes) => {
    const desde = css.indexOf(selector);
    expect(desde, `falta la regla ${selector}`).toBeGreaterThan(-1);
    expect(css.slice(desde, css.indexOf("}", desde))).toContain(keyframes);
    expect(css).toMatch(new RegExp(`@keyframes ${keyframes}\\b`));
  });

  it("sin movimiento, la salida se apaga", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.toast\.is-leaving\s*\{\s*animation: none/);
    expect(css).toMatch(/html\[data-motion="off"\][^{]*\.toast\.is-leaving/);
  });

  it.each([
    "components/FeedbackPrimitives.tsx",
    "components/TransactionDialog.tsx",
    "components/MobileCapture.tsx",
    "components/AvatarPicker.tsx",
    "account/InvitationPrompt.tsx"
  ])("%s marca la salida", (ruta) => {
    expect(fuente(ruta)).toMatch(/is-leaving/);
  });

  /* Un diálogo nuevo con `.dialog-backdrop` que no marque la salida volvería
     a cortarse de golpe: esta lista falla hasta que alguien lo agregue. */
  it("todo componente con fondo de diálogo está en la lista", () => {
    const { execSync } = require("node:child_process") as typeof import("node:child_process");
    const con = execSync(`grep -rl "dialog-backdrop" ${raiz} --include=*.tsx`, { encoding: "utf8" })
      .trim().split("\n").map((f) => f.slice(raiz.length + 1)).filter((f) => !f.includes("__tests__")).sort();
    const sinSalida = con.filter((f) => !/is-leaving/.test(fuente(f)));
    /* Shortcuts y Movements sólo PREGUNTAN si hay un diálogo abierto. */
    expect(sinSalida.filter((f) => !["components/Shortcuts.tsx", "components/Movements.tsx", "App.tsx"].includes(f))).toEqual([]);
  });
});
