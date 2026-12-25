/* Separa «X :is(.a, .b)» en «X .a, X .b» en el CSS ya compilado.
 *
 * El navegador descarta casi todas las reglas mirando la clase del ÚLTIMO
 * elemento del selector. Si ahí hay un `:is(…)` con varias clases no puede, y
 * prueba la regla contra cada elemento de la página: eran unas 260 reglas y más
 * de la mitad del cálculo de estilo al abrir una pantalla. Escribir `:is()` sigue
 * siendo cómodo; se separa al compilar.
 *
 * La prioridad no cambia: `:is()` vale lo de su opción más fuerte, y a las otras
 * se les suma lo que les falta con un `:not()` que siempre se cumple. Lo que no
 * se puede separar con certeza se queda como estaba. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** De este archivo: va en el nombre de cada hoja compilada. */
export const huella = createHash("sha256").update(readFileSync(fileURLToPath(import.meta.url))).digest("hex").slice(0, 6);

/** Parte por esos signos, fuera de paréntesis, corchetes y comillas. */
export function partir(texto, signos) {
  const partes = [""];
  let nivel = 0, comilla = "";
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === "\\") { partes[partes.length - 1] += c + (texto[++i] ?? ""); continue; }
    if (comilla) { if (c === comilla) comilla = ""; }
    else if (c === "\"" || c === "'") comilla = c;
    else if (c === "(" || c === "[") nivel += 1;
    else if (c === ")" || c === "]") nivel -= 1;
    if (nivel === 0 && !comilla && signos.includes(c)) partes.push(""); else partes[partes.length - 1] += c;
  }
  return partes;
}

/** Los tramos de un selector, cada uno con el combinador que lo precede. */
function tramos(selector) {
  const salida = [];
  const texto = selector.trim();
  let actual = "", combinador = "", nivel = 0, comilla = "";
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === "\\") { actual += c + (texto[++i] ?? ""); continue; }
    if (comilla) { if (c === comilla) comilla = ""; }
    else if (c === "\"" || c === "'") comilla = c;
    else if (c === "(" || c === "[") nivel += 1;
    else if (c === ")" || c === "]") nivel -= 1;
    if (nivel === 0 && !comilla && /[\s>+~]/.test(c)) {
      let signo = c;
      while (/[\s>+~]/.test(texto[i + 1] ?? "")) signo += texto[++i];
      salida.push([combinador, actual]);
      actual = "";
      combinador = signo.trim() || " ";
    } else actual += c;
  }
  salida.push([combinador, actual]);
  return salida;
}

/** Las piezas de un tramo: etiqueta, clases, atributos y pseudoclases. */
function piezas(tramo) {
  const salida = [];
  let i = 0;
  while (i < tramo.length) {
    let j = i + 1;
    if (tramo[i] === "[") {
      let comilla = "";
      for (; j < tramo.length; j += 1) {
        if (comilla) { if (tramo[j] === comilla) comilla = ""; }
        else if (tramo[j] === "\"" || tramo[j] === "'") comilla = tramo[j];
        else if (tramo[j] === "]") break;
      }
      j += 1;
    } else {
      if (tramo[i] === ":" && tramo[j] === ":") j += 1;
      while (j < tramo.length && !/[.#:[(]/.test(tramo[j])) { if (tramo[j] === "\\") j += 1; j += 1; }
      if (tramo[j] === "(") {
        let nivel = 0;
        for (; j < tramo.length; j += 1) {
          if (tramo[j] === "(") nivel += 1;
          if (tramo[j] === ")" && --nivel === 0) break;
        }
        j += 1;
      }
    }
    salida.push(tramo.slice(i, j));
    i = j;
  }
  return salida;
}

const mayor = (a, b) => {
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i] ? a : b;
  return a;
};

/** Prioridad de un selector: identificadores, clases y etiquetas. */
export function prioridad(selector) {
  const total = [0, 0, 0];
  const sumar = (valor) => valor.forEach((n, i) => { total[i] += n; });
  for (const [, tramo] of tramos(selector)) for (const pieza of piezas(tramo)) {
    const conOpciones = /^:(is|not|has)\(([^]*)\)$/.exec(pieza);
    if (conOpciones) sumar(partir(conOpciones[2], ",").map(prioridad).reduce(mayor));
    else if (pieza === "*" || pieza.startsWith(":where(")) continue;
    else if (pieza[0] === "#") sumar([1, 0, 0]);
    else if (pieza.startsWith("::") || /^:(before|after|first-line|first-letter)$/.test(pieza)) sumar([0, 0, 1]);
    else if (/^[.[:]/.test(pieza)) sumar([0, 1, 0]);
    else sumar([0, 0, 1]);
  }
  return total;
}

/** Relleno que siempre se cumple y suma la prioridad que falta; nulo si no se puede. */
function relleno(meta, propia) {
  const [ids, clases, etiquetas] = meta.map((n, i) => n - propia[i]);
  return ids !== 0 || clases < 0 || etiquetas < 0 ? null : ":not(.z-z)".repeat(clases) + ":not(z-z)".repeat(etiquetas);
}

/** Un selector, separado en los que le equivalen. Devuelve el mismo si no conviene. */
export function separar(selector) {
  const todos = tramos(selector);
  const [combinador, ultimo] = todos.at(-1);
  const partes = piezas(ultimo);
  // Con una clase, un atributo o una etiqueta en el último tramo ya se descarta bien.
  if (partes.some((pieza) => /^[.#[a-z]/i.test(pieza))) return [selector];
  const donde = partes.findIndex((pieza) => pieza.startsWith(":is("));
  if (donde < 0) return [selector];
  const opciones = partir(partes[donde].slice(4, -1), ",").map((opcion) => opcion.trim());
  if (opciones.length < 2) return [selector];

  const previos = todos.slice(0, -1);
  const izquierda = previos.map(([signo, tramo]) => signo + tramo).join("") + combinador;
  const antes = partes.slice(0, donde).join(""), despues = partes.slice(donde + 1).join("");
  /* «X :is(.a .b)» acepta un .a por fuera de X y «X .a .b» no. Solo es lo mismo
     cuando X es la raíz, que no tiene nada por fuera. */
  const bajoLaRaiz = donde === 0 && (previos.length === 0 || (previos.length === 1 && combinador === " " && /^(:root|html)/.test(previos[0][1])));
  const meta = opciones.map(prioridad).reduce(mayor);
  const juntas = [], sueltas = [];
  for (const opcion of opciones) {
    const suyos = tramos(opcion);
    const suma = relleno(meta, prioridad(opcion));
    const segura = suma !== null
      && (suyos.length === 1 || bajoLaRaiz)
      && !/:root|html|::/.test(opcion)
      && /^[.#[a-z]/i.test(suyos.at(-1)[1])
      && (donde === 0 || !/^[a-z]/i.test(opcion));
    if (segura) sueltas.push(izquierda + opcion + antes + suma + despues); else juntas.push(opcion);
  }
  if (sueltas.length === 0) return [selector];
  if (juntas.length > 0) {
    const suma = relleno(meta, juntas.map(prioridad).reduce(mayor));
    if (suma === null) return [selector];
    sueltas.push(`${izquierda}${antes}:is(${juntas.join(",")})${suma}${despues}`);
  }
  return sueltas;
}

/** Aplica `separar` a cada regla de una hoja compilada. */
export function separarHoja(css) {
  let salida = "", inicio = 0, comilla = "";
  const bloques = [];
  for (let i = 0; i < css.length; i += 1) {
    const c = css[i];
    if (c === "\\") { i += 1; continue; }
    if (comilla) { if (c === comilla) comilla = ""; continue; }
    if (c === "\"" || c === "'") { comilla = c; continue; }
    if (c === "/" && css[i + 1] === "*") { i = css.indexOf("*/", i + 2) + 1; continue; }
    if (c === "{") {
      const cabeza = css.slice(inicio, i);
      const esRegla = !/^\s*@/.test(cabeza) && !cabeza.includes("/*") && !bloques.includes("cuadros");
      salida += esRegla ? partir(cabeza, ",").flatMap((selector) => separar(selector.trim())).join(",") : cabeza;
      bloques.push(/^\s*@(-\w+-)?keyframes/.test(cabeza) ? "cuadros" : "");
      salida += c;
      inicio = i + 1;
    } else if (c === "}" || c === ";") {
      if (c === "}") bloques.pop();
      salida += css.slice(inicio, i + 1);
      inicio = i + 1;
    }
  }
  return salida + css.slice(inicio);
}
