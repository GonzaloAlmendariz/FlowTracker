import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { readAppStyles } from "../../lib/appStyles.node";

/* `100vh` en Safari de teléfono es la ventana con la barra del navegador
 * ESCONDIDA, no la que se ve. Una altura declarada así sale más alta que la
 * pantalla real y el contenido se mete debajo de la barra: el botón de la
 * puerta quedaba justo bajo el borde, y el cuerpo entero —el cuadro de todo lo
 * demás— arrastraba el mismo error.
 *
 * `dvh` es la unidad que sigue a la ventana de verdad. La regla se vigila
 * porque el error es INVISIBLE en el navegador de escritorio y en Chromium de
 * pruebas: ahí `100vh` y `100dvh` valen lo mismo, así que ningún gate de
 * navegador lo va a cazar nunca. */
describe("las alturas de pantalla usan la unidad que sigue a la ventana", () => {
  const css = readAppStyles(resolve(__dirname, "../../styles.css"));

  /* Los comentarios NOMBRAN la trampa a propósito —este archivo la explica en
     dos sitios— así que se quitan enteros antes de mirar: filtrar por línea
     dejaba pasar las líneas de CONTINUACIÓN de un comentario de bloque, que no
     empiezan por asterisco. */
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const declaraciones = sinComentarios
    .split("\n")
    .map((linea, indice) => ({ numero: indice + 1, linea: linea.trim() }))
    .filter(({ linea }) => /\b\d+vh\b/.test(linea));

  it("ninguna declaración usa vh para una altura de ventana", () => {
    expect(declaraciones).toEqual([]);
  });

  it("y la unidad dinámica sí se usa, para que la prueba no pase por vacía", () => {
    expect(/\b100dvh\b/.test(css)).toBe(true);
  });
});
