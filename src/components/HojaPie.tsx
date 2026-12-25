/* El pie de una hoja: la acción principal, siempre en el mismo sitio.
 *
 *     <form onSubmit={…}>
 *       …
 *       <HojaPie><button type="submit" className="button-primary">Guardar</button></HojaPie>
 *     </form>
 *
 * Se escribe dentro de su formulario y se dibuja al pie de la hoja, fuera de lo
 * que se desplaza (`DetailSheet`). Como el botón queda fuera del <form> en la
 * página, se le dice a cuál pertenece con el atributo `form`: guardar con el
 * botón o con Enter funciona igual. Fuera de una hoja se queda en su lugar.
 *
 * El orden lo pone src/styles/40-hojas.css: lo secundario a la izquierda y la
 * principal a la derecha; un error o una nota, en su renglón, encima. */
import { createContext, useContext, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { anotarPieNuevo } from "../lib/salida";

/** Dónde se dibuja el pie. `undefined`: no hay hoja; `null`: aún no se monta. */
export const PieDeLaHoja = createContext<HTMLElement | null | undefined>(undefined);

export function HojaPie({ children, className }: {
  children: ReactNode;
  /** La caja que lleva fuera de una hoja; sin ella, los botones van sueltos. */
  className?: string;
}) {
  const sitio = useContext(PieDeLaHoja);
  const lugar = useRef<HTMLSpanElement>(null);
  const id = useId();
  // Sin dependencias: el botón puede cambiar entre un dibujo y otro.
  useLayoutEffect(() => {
    const form = lugar.current?.closest("form");
    if (!sitio || !form) return;
    if (!form.id) form.id = id;
    for (const boton of sitio.querySelectorAll('button[type="submit"]')) boton.setAttribute("form", form.id);
  });
  useLayoutEffect(() => { if (sitio) anotarPieNuevo(sitio); }, [sitio]);
  if (sitio === undefined) return className ? <div className={className}>{children}</div> : <>{children}</>;
  return <><span ref={lugar} hidden />{sitio && createPortal(children, sitio)}</>;
}
