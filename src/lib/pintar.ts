/* Hacer algo DESPUÉS de que la pantalla muestre lo que acaba de cambiar.
 *
 * Al guardar un gasto, la hoja empieza a bajar y recién después se recalculan
 * las pantallas (VEL-11). `requestAnimationFrame` solo no basta: con la app en
 * segundo plano no corre, y quien guarda y bloquea el teléfono dejaría el
 * recálculo colgado. Por eso hay un tope de tiempo y se adelanta al ocultarse. */

/** Más que un cuadro lento, menos que una espera que se note. */
const TOPE_MS = 120;

export function despuesDePintar(hacer: () => void): void {
  if (typeof document === "undefined" || typeof requestAnimationFrame !== "function" || document.visibilityState === "hidden") { hacer(); return; }
  let hecho = false;
  const una = () => {
    if (hecho) return;
    hecho = true;
    clearTimeout(tope);
    document.removeEventListener("visibilitychange", una);
    hacer();
  };
  const tope = setTimeout(una, TOPE_MS);
  document.addEventListener("visibilitychange", una);
  requestAnimationFrame(() => setTimeout(una));
}
