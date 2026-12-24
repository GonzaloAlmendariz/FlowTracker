import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/* El vocabulario que la casa dejó de hablar.
 *
 * «Eso de que la casa me debe o Rocco me debe no me gusta ese concepto.» El
 * modelo cambió y las pantallas también, pero una palabra vuelve sola: basta un
 * copiar-pegar distraído para que reaparezca «adelantó» en una cadena nueva.
 * Esta prueba es barata y es lo único que lo impide.
 *
 * Mira SÓLO texto que se muestra —lo que va entre comillas o en JSX— y deja en
 * paz los comentarios, donde explicar de dónde viene el modelo viejo es útil y
 * necesario.
 */

const RETIRADAS: { palabra: RegExp; enSuLugar: string; salvo?: string[] }[] = [
  { palabra: /adelant(ó|aste|aron|o\b)/i, enSuLugar: "puso / falta poner",
    // «Adelanto de cuotas» es el término del banco para un préstamo, no una deuda entre personas.
    salvo: ["Loans.tsx"] },
  { palabra: /te deben|le deben/i, enSuLugar: "la casa tiene X pendiente en tu tarjeta" },
  { palabra: /por aportar/i, enSuLugar: "falta poner" },
  { palabra: /\bliquidar\b|liquidación/i, enSuLugar: "pagar la tarjeta desde la cuenta común" },
  // Desde el 2026-09-26 la casa ya no paga tarjetas: devuelve a una cuenta.
  { palabra: /me devolvieron/i, enSuLugar: "la casa me devolvió" }
];

/** Quita comentarios de línea y de bloque; deja el resto del archivo. */
const sinComentarios = (source: string): string => source
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const archivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory()
    ? (entry.name === "__tests__" ? [] : archivos(join(dir, entry.name)))
    : entry.name.endsWith(".tsx") ? [join(dir, entry.name)] : []);

describe("la casa dejó de hablar de deudas entre personas", () => {
  it.each(RETIRADAS)("no dice $palabra en ninguna pantalla; se dice $enSuLugar", ({ palabra, salvo = [] }) => {
    const culpables = archivos("src")
      .filter((file) => !salvo.some((nombre) => file.endsWith(nombre)))
      .map((file) => ({ file, lineas: sinComentarios(readFileSync(file, "utf8")).split("\n") }))
      .flatMap(({ file, lineas }) => lineas
        .map((linea, index) => ({ file, numero: index + 1, linea: linea.trim() }))
        .filter(({ linea }) => palabra.test(linea)));

    expect(culpables).toEqual([]);
  });
});

/* Definir algo por lo que NO es.
 *
 * «Un tope es un techo, no una cuota». «Es aritmética de planificación, no una
 * predicción». Gonzalo la reconoce al instante y la llamó slop el 2026-09-20:
 * «es un caso típico de no es X sino Y». Una afirmación en positivo dice lo
 * mismo y ocupa menos.
 *
 * La regla distingue la CONSTRUCCIÓN de la negación que informa de un hecho:
 * «La fecha no es válida» dice qué pasó y se queda. Lo que cae es la coma
 * seguida de una negación que sólo existe para contrastar con lo anterior.
 */
const FACTUALES = [
  /no es v[áa]lid/i,            // validación: dice qué pasó
  /no es un respaldo/i,
  /no es coherente/i,
  /no es miembro/i,
  /no es asesor[íi]a/i,         // el descargo de ADR-0004
  /en vez de (escanear|borrarse|retirarlo)/i, // ofrecen una alternativa real
  /no a otro reembolso/i        // dice exactamente cuál fue el error
];

/* Lo que se busca es un CONTRASTE: una coma y una negación corta que reabre el
   mismo sujeto —«no una cuota», «no como aporte», «no sobre un caso»—. Una
   oración negativa completa, con su propio verbo, dice un hecho y se queda:
   «…y no tienes este código, no hay forma de recuperarlo» es una advertencia
   real, no una figura retórica. De ahí el filtro por verbo conjugado. */
const VERBO_PROPIO = /^(hay|es|est[áa]|son|tiene|tienes|puede|puedes|queda|quedan|va|van|sirve|importa|existe|aparece|se\b|lo\b|te\b|le\b)/i;
const CONTRASTE = /(?:,\s*(?:y\s+)?no|,\s*nunca|\s+y\s+NO|\s+sino)\s+([^.,;:]{1,44})/;

/** Texto que de verdad se muestra: literales con espacios y acentos, y texto
 *  suelto dentro de JSX. Un identificador o una ruta nunca pasan este filtro. */
const textoVisible = (linea: string): string[] => {
  const out: string[] = [];
  for (const m of linea.matchAll(/"([^"\\]{20,300})"/g)) {
    if (/\w\s\w+\s\w/.test(m[1])) out.push(m[1]);
  }
  const jsx = linea.replace(/<[^>]*>/g, " ").replace(/\{[^}]*\}/g, " ").trim();
  if (jsx.length > 28 && !/[=;()[\]]/.test(jsx) && /\w\s\w+\s\w/.test(jsx)) out.push(jsx);
  return out;
};

describe("ninguna pantalla define algo por lo que no es", () => {
  it("no queda ni una construcción «no es X sino Y» en el texto visible", () => {
    const culpables = archivos("src")
      .flatMap((file) => sinComentarios(readFileSync(file, "utf8")).split("\n")
        .flatMap((linea, index) => textoVisible(linea)
          .filter((texto) => {
            const contraste = CONTRASTE.exec(texto);
            if (!contraste) return false;
            const negado = contraste[1].trim();
            if (VERBO_PROPIO.test(negado)) return false;      // oración, no contraste
            if (negado.split(/\s+/).length > 5) return false; // idem: demasiado larga
            return !FACTUALES.some((ok) => ok.test(texto));
          })
          .map((texto) => `${file}:${index + 1} → ${texto.slice(0, 120)}`)));

    expect(culpables).toEqual([]);
  });
});
