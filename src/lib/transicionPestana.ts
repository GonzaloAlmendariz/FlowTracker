/* Funde el contenido nuevo al cambiar de pestaña, salvo que la persona haya
   pedido menos movimiento.
   Antes era una View Transition del documento, y eso tapaba la barra de abajo:
   durante la transición el navegador pinta una FOTO del contenido encima de
   todo lo demás, y como la barra flota sobre el contenido, quedaba debajo de
   esa foto hasta que la animación terminaba; además una foto no lleva el
   vidrio (Gonzalo, 2026-12-13: «cuando cambio de sección la barra
   desaparece»). Ahora el cambio se aplica en el acto y solo el área principal
   entra con una animación CSS: la barra, el «+» y el riel siguen vivos. */
export function conTransicion(cambio: () => void, doc: Document = document) {
  cambio();
  const reducido = doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reducido) return;
  const contenido = doc.querySelector<HTMLElement>(".main-content");
  if (!contenido) return;
  contenido.classList.remove("entra-pestana");
  void contenido.offsetWidth; // reinicia la animación si se cambia rápido
  contenido.classList.add("entra-pestana");
  contenido.addEventListener("animationend", () => contenido.classList.remove("entra-pestana"), { once: true });
}
