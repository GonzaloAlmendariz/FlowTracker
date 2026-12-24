/* ¿Hay algo escrito en esta hoja que se perdería al cerrarla? (EST-16)
 *
 * Cada campo recuerda con qué valor lo encontró la persona. Se compara sólo lo
 * que sigue en pantalla: escribir y borrar no deja nada pendiente, y pasar a
 * otro paso de la misma hoja es decisión suya. El buscador no cuenta. */

type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const CAMPO = 'input:not([type="search"], [type="file"], [type="button"], [type="submit"], [type="checkbox"], [type="radio"], [type="range"], [readonly]), textarea:not([readonly]), select';
const esCampo = (nodo: unknown): nodo is Campo => nodo instanceof Element && nodo.matches(CAMPO) && !nodo.closest('[role="search"], .flow-searchbar');

/* Lo que se elige tocando: listas y fechas (`data-valor`), interruptores y
   opciones. Sólo dentro de un formulario; fuera de él, tocar ya
   aplica. `data-vista` marca lo que sólo cambia qué se ve. */
const ELEGIDO = ["[data-valor]", "[aria-checked]", "[aria-pressed]:not([data-vista])", 'input[type="checkbox"]', 'input[type="radio"]', 'input[type="range"]'].map((s) => `form ${s}`).join(", ");

const valorDe = (nodo: Element): string => {
  if (nodo.matches(CAMPO)) return (nodo as Campo).value;
  if (nodo instanceof HTMLInputElement) return nodo.type === "range" ? nodo.value : String(nodo.checked);
  return nodo.getAttribute("data-valor") ?? nodo.getAttribute("aria-checked") ?? nodo.getAttribute("aria-pressed") ?? "";
};

export function crearBorrador() {
  const alEncontrarlo = new Map<Element, string>();
  const anotar = (nodo: Element) => { if (!alEncontrarlo.has(nodo)) alEncontrarlo.set(nodo, valorDe(nodo)); };
  return {
    /** Al entrar a un campo, antes de escribir en él. */
    entrar(nodo: unknown) { if (esCampo(nodo)) anotar(nodo); },
    /** Al tocar o teclear en la hoja, antes de que el toque cambie nada. */
    tocar(hoja: ParentNode | null) { hoja?.querySelectorAll(ELEGIDO).forEach(anotar); },
    pendiente(): boolean { return [...alEncontrarlo].some(([nodo, valor]) => nodo.isConnected && valorDe(nodo) !== valor); },
    /** Se guardó y la hoja sigue abierta: lo de ahora es el punto de partida. */
    asentar() { for (const nodo of alEncontrarlo.keys()) alEncontrarlo.set(nodo, valorDe(nodo)); },
    /** La hoja se cerró: se empieza de nuevo. */
    olvidar() { alEncontrarlo.clear(); }
  };
}
