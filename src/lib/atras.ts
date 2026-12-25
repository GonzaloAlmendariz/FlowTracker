/* «Atrás» con una hoja abierta cierra la hoja, no la pantalla de detrás (T-01).
 *
 * Al abrirse la primera hoja se añade una entrada al historial con la misma
 * dirección. «Atrás» la gasta y se le pide a la hoja de arriba que se cierre: si
 * hay algo escrito, pregunta, y la entrada se recupera.
 *
 * Al cerrar con un botón NO se retrocede: esa vuelta llega un momento después y
 * podía deshacer la navegación del propio botón («Ver movimientos»). La entrada
 * queda, sirve a la hoja siguiente y, si se gasta sin hoja, se retrocede otra vez
 * para que ningún «atrás» quede sin efecto. */
import { useEffect, useRef } from "react";

const MARCA = "hojaAbierta";
type Pedir = () => void;

/** Lo que se usa del navegador; las pruebas ponen el suyo. */
export interface Navegador {
  history: Pick<History, "state" | "pushState" | "back" | "forward">;
  location: Pick<Location, "hash">;
  addEventListener: (tipo: "popstate", oyente: () => void) => void;
  setTimeout: (hacer: () => void, ms: number) => unknown;
}

export function crearAtras(nav: Navegador) {
  let abiertas: Pedir[] = [];
  const enMarca = () => Boolean((nav.history.state as Record<string, unknown> | null)?.[MARCA]);
  const donde = () => ({ marca: enMarca(), hash: nav.location.hash });
  let antes = donde();

  nav.addEventListener("popstate", () => {
    const ahora = donde();
    /* De la entrada de la hoja a la de su misma pantalla: eso solo lo hace «atrás».
       Cambiar de pantalla desde un botón también avisa aquí, con otra dirección. */
    const gastada = antes.marca && !ahora.marca && antes.hash === ahora.hash;
    antes = ahora;
    if (!gastada) return;
    const arriba = abiertas[abiertas.length - 1];
    if (!arriba) { nav.history.back(); return; }
    arriba();
    /* Preguntó, o queda otra hoja debajo: el siguiente «atrás» también es para ellas. */
    nav.setTimeout(() => { if (abiertas.length > 0 && !enMarca()) nav.history.forward(); }, 0);
  });

  return (pedir: Pedir): (() => void) => {
    abiertas = [...abiertas, pedir];
    if (!enMarca()) nav.history.pushState({ [MARCA]: true }, "");
    antes = donde();
    return () => { abiertas = abiertas.filter((otra) => otra !== pedir); };
  };
}

let anotar: ReturnType<typeof crearAtras> | undefined;

/** `pedirCierre` es la misma salida que la ✕: cierra o pregunta. */
export function useAtras(abierta: boolean, pedirCierre: () => unknown) {
  const pedir = useRef(pedirCierre);
  pedir.current = pedirCierre;
  useEffect(() => {
    if (!abierta) return;
    anotar ??= crearAtras(window);
    return anotar(() => { pedir.current(); });
  }, [abierta]);
}
