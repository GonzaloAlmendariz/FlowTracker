// Lo que cambia en las pantallas cuando la persona guarda, elimina o deshace: la
// cifra grande pasa por los valores intermedios, la fila entra en su sitio y las demás se acomodan
// y la barra crece o se reduce. El almacén lo llama solo con un cambio hecho en
// esta pestaña: lo que llega de otro aparato, un filtro u otro mes no se animan.
//
// Se mide antes de dibujar y después, y se anima con `transform` y `opacity`. El
// texto de la cifra es el definitivo desde el primer momento, así que el lector
// de pantalla nunca lee un valor intermedio: el que rueda es una copia oculta.
import { sinMovimiento } from "./salida";

/** Con un cambio que agrega o quita más filas (restaurar, juntar, empezar de
 *  nuevo) la lista se muestra ya cambiada. */
const FILAS_MAX = 3;
/** La hoja empieza a irse antes de que algo se mueva detrás de ella. */
const TRAS_LA_HOJA_MS = 100;
const CIFRA_MS = 340;
const FILA_MS = 220;
const CURVA = "cubic-bezier(.23, 1, .32, 1)";

const LISTAS = ".transaction-list, .top-spending-rows";
/** Las que no traen su propia transición de ancho. */
const BARRAS = ".top-spending-bar > i, .limit-meter > i, .house-bar > i, .house-need-seg > i";
const CIFRAS = ".cifra[data-rueda]";

const NUMERO = /^([−-]?)(\D*)([\d,]+(?:\.\d+)?)$/;
export function leerCifra(texto: string): { simbolo: string; centimos: number } | null {
  const partes = NUMERO.exec(texto.trim());
  if (!partes) return null;
  const centimos = Math.round(Number(partes[3].replace(/,/g, "")) * 100);
  return { simbolo: partes[2].trim(), centimos: partes[1] ? -centimos : centimos };
}

interface Rueda { valor: number; quitar: () => void }
const ruedas = new WeakMap<Element, Rueda>();
let animaciones: Animation[] = [];
let midiendo = false;

const mover = (pieza: Element, cuadros: Keyframe[], ms: number, espera: number): Animation => {
  const animacion = pieza.animate(cuadros, { duration: ms, delay: espera, easing: CURVA, fill: "backwards" });
  animaciones.push(animacion);
  return animacion;
};

const aLaVista = (caja: DOMRect): boolean => caja.bottom > 0 && caja.top < window.innerHeight && caja.width > 0;

/** El encabezado de un día se dibuja con su primera fila: al entrar otra antes, React
 *  lo quita y pone uno igual. Se reconoce por el día, para que no parpadee. */
const quien = (fila: Element): Element | string => fila.classList.contains("tx-day-head") ? fila.firstElementChild?.textContent ?? fila : fila;
interface Fila { fila: Element; caja: DOMRect }
const filasDe = (lista: Element): Map<Element | string, Fila> => new Map([...lista.children].map((fila) => [quien(fila), { fila, caja: fila.getBoundingClientRect() }]));

/** Dibuja con `dibujar` y muestra el paso de lo que había a lo que quedó. */
export function conMovimiento(dibujar: () => void, trasLaHoja: boolean): void {
  if (midiendo || typeof Element === "undefined" || !Element.prototype.animate || document.visibilityState === "hidden" || sinMovimiento()) { dibujar(); return; }
  const cajas = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].map((pieza) => ({ pieza, caja: pieza.getBoundingClientRect() }));
  const listas = [...document.querySelectorAll<HTMLElement>(LISTAS)].map((lista) => ({ lista, filas: filasDe(lista) }));
  const barras = cajas(BARRAS).filter(({ caja }) => aLaVista(caja));
  const cifras = cajas(CIFRAS).filter(({ caja }) => aLaVista(caja)).map(({ pieza }) => ({ pieza, clave: pieza.dataset.rueda, texto: textoDe(pieza) }));
  midiendo = true;
  try { dibujar(); } catch (error) { midiendo = false; throw error; }
  /* Antes del próximo cuadro React ya dibujó y nada se ha mostrado todavía. Medir
     aquí aprovecha el cálculo que ese cuadro iba a hacer de todos modos. */
  requestAnimationFrame(() => {
    midiendo = false;
    const espera = trasLaHoja ? TRAS_LA_HOJA_MS : 0;
    for (const animacion of animaciones) animacion.cancel();
    animaciones = [];
    /* Primero se mide todo y después se escribe: por turnos, cada medida
       obligaría a recalcular la página. */
    const pasos: (() => void)[] = [];
    for (const { lista, filas } of listas) if (lista.isConnected) pasos.push(...pasosDeLista(lista, filas, espera));
    for (const { pieza, caja } of barras) {
      if (!pieza.isConnected) continue;
      const ahora = pieza.getBoundingClientRect();
      const corre = caja.left - ahora.left;
      if (ahora.width < 1 || (Math.abs(caja.width - ahora.width) < 0.5 && Math.abs(corre) < 0.5)) continue;
      pasos.push(() => mover(pieza, [{ transformOrigin: "0 0", transform: `translateX(${corre}px) scaleX(${caja.width / ahora.width})` }, { transformOrigin: "0 0", transform: "none" }], CIFRA_MS, espera));
    }
    for (const { pieza, clave, texto } of cifras) {
      if (pieza.isConnected && pieza.dataset.rueda === clave) pasos.push(() => rodar(pieza, texto, espera));
    }
    for (const paso of pasos) paso();
  });
}

function pasosDeLista(lista: HTMLElement, antes: Map<Element | string, Fila>, espera: number): (() => void)[] {
  const ahora = filasDe(lista);
  const entran = [...ahora.keys()].filter((clave) => !antes.has(clave)).length;
  /* La que se va no se despide: las de abajo ocupan su lugar. Reponerla para
     apagarla recalculaba la página dos veces más, 0.12 s en un teléfono lento. */
  const salen = [...antes.keys()].filter((clave) => !ahora.has(clave)).length;
  const cambian = entran + salen;
  /* Un encabezado de día puede entrar o salir con su fila. */
  if (cambian > FILAS_MAX * 2) return [];
  const pasos: (() => void)[] = [];
  for (const [clave, { fila, caja }] of ahora) {
    const previa = antes.get(clave)?.caja;
    if (!previa) {
      if (aLaVista(caja)) pasos.push(() => mover(fila, [{ opacity: 0, transform: "translateY(-12px)" }, { opacity: 1, transform: "none" }], FILA_MS, espera));
    } else {
      const x = previa.left - caja.left;
      const y = previa.top - caja.top;
      if ((Math.abs(x) >= 1 || Math.abs(y) >= 1) && (aLaVista(caja) || aLaVista(previa))) pasos.push(() => mover(fila, [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], FILA_MS, espera));
    }
  }
  return pasos;
}

const textoDe = (cifra: Element): string => [...cifra.children].filter((parte) => !parte.classList.contains("cifra-rueda")).map((parte) => parte.textContent).join("");

function rodar(cifra: HTMLElement, textoAntes: string, espera: number): void {
  const antes = leerCifra(textoAntes);
  const ahora = leerCifra(textoDe(cifra));
  const enCurso = ruedas.get(cifra);
  if (!antes || !ahora || antes.simbolo !== ahora.simbolo) { enCurso?.quitar(); return; }
  if (antes.centimos === ahora.centimos) return;
  /* Un segundo cambio a media vuelta sigue desde lo que se ve. */
  const desde = enCurso?.valor ?? antes.centimos;
  enCurso?.quitar();
  const copia = document.createElement("span");
  copia.className = "cifra-rueda";
  copia.setAttribute("aria-hidden", "true");
  for (const parte of cifra.children) copia.append(parte.cloneNode(true));
  const signo = copia.querySelector<HTMLElement>(".cifra-signo");
  const entero = copia.querySelector(".cifra-entero");
  const decimales = copia.querySelector(".cifra-decimales");
  let cuadro = 0;
  const rueda: Rueda = { valor: desde, quitar: () => { cancelAnimationFrame(cuadro); copia.remove(); delete cifra.dataset.rodando; ruedas.delete(cifra); } };
  /* Se escribe en el texto y no con `textContent`: cambiar el nodo recalcula el
     estilo de toda la tarjeta en cada cuadro. */
  const escribir = (parte: Element | null, texto: string) => { if (parte?.firstChild && parte.firstChild.nodeValue !== texto) parte.firstChild.nodeValue = texto; };
  const pintar = () => {
    const [soles, centimos] = (Math.abs(rueda.valor) / 100).toFixed(2).split(".");
    escribir(entero, soles.replace(/\B(?=(\d{3})+$)/g, ","));
    escribir(decimales, `.${centimos}`);
    if (signo) signo.style.visibility = rueda.valor < 0 ? "" : "hidden";
  };
  const inicio = performance.now() + espera;
  const seguir = () => {
    const parte = Math.min(1, Math.max(0, (performance.now() - inicio) / CIFRA_MS));
    rueda.valor = Math.round(desde + (ahora.centimos - desde) * (1 - (1 - parte) ** 3));
    if (parte === 1 || !cifra.isConnected) { rueda.quitar(); return; }
    pintar();
    cuadro = requestAnimationFrame(seguir);
  };
  pintar();
  cifra.append(copia);
  cifra.dataset.rodando = "";
  ruedas.set(cifra, rueda);
  cuadro = requestAnimationFrame(seguir);
}
