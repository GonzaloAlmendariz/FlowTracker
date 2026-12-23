import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { readAppStyles } from "../lib/appStyles.node";

/* El vidrio vuelve tarjeta (contorno, sombra, desenfoque) a una lista de
 * superficies. Si una de ellas no tenía margen interior, su contenido queda
 * pegado al borde: así se vio la hoja de la cuota de la cama (Gonzalo,
 * 2026-12-12), con el ícono en la esquina y el monto tocando el filo.
 *
 * Esta prueba lee esa lista y exige que cada superficie tenga su `padding`.
 * Las de `SIN_MARGEN_PROPIO` lo llevan en sus filas, no en la caja. */
const SIN_MARGEN_PROPIO: Record<string, string> = {
  "plan-group": "cada fila (plan-group-head, plan-group-row) trae su padding",
  "category-board": "es una rejilla de grupos; cada grupo es su propia tarjeta",
  "overview-card": "ninguna pantalla la usa hoy; si vuelve, que traiga su padding"
};

const css = readAppStyles(resolve(__dirname, "../styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));

/** Las superficies que el vidrio vuelve tarjeta: la regla con `--altura-apoyado`. */
const tarjetasDeVidrio = (): string[] => {
  const rule = rules.find((r) => r.selector.startsWith(":root[data-material] :is(") && /--altura-apoyado/.test(r.body));
  if (!rule) throw new Error("No encontré la regla de tarjetas del vidrio (11-vidrio.css)");
  return [...rule.selector.matchAll(/\.([a-z][\w-]*)/g)].map(([, name]) => name);
};

const tienePadding = (name: string) => rules.some(({ selector, body }) =>
  /(^|[;\s])padding(-inline|-block|-top|-bottom|-left|-right)?\s*:/.test(body)
  && selector.split(",").some((part) => new RegExp(`\\.${name}(?![\\w-])[^\\s>+~]*\\s*\\)?\\s*$`).test(part.trim())));

describe("tarjetas de vidrio con margen interior", () => {
  it("encuentra la lista de tarjetas del vidrio", () => {
    expect(tarjetasDeVidrio().length).toBeGreaterThan(10);
  });

  it("cada superficie que el vidrio vuelve tarjeta tiene su propio padding", () => {
    const sinMargen = tarjetasDeVidrio().filter((name) => !(name in SIN_MARGEN_PROPIO) && !tienePadding(name));
    expect(sinMargen).toEqual([]);
  });

  it("la hoja de una partida no es tarjeta: vive dentro de una hoja que ya flota", () => {
    expect(tarjetasDeVidrio()).not.toContain("partida-detail");
  });

  it("la prueba falla con una tarjeta sin margen", () => {
    expect(tienePadding("partida-detail")).toBe(false);
    expect(tienePadding("money-card")).toBe(true);
  });
});
