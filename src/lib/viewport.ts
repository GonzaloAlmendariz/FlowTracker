/* «¿Estamos en un teléfono?», respondido por el ancho y reactivo al cambio.
 *
 * No es lo mismo que `compact`, que es una preferencia que la persona elige:
 * esto es una propiedad del aparato, y hay decisiones que no se pueden tomar
 * sólo con CSS —el eje de un arrastre, o si un formulario va flotando o en
 * línea— porque cambian el comportamiento, no la apariencia.
 *
 * El corte es el mismo que usa la hoja de estilos para el teléfono, y eso
 * importa: dos umbrales distintos producen estados intermedios en los que la
 * colocación dice una cosa y el comportamiento otra.
 */
import { useEffect, useState } from "react";

export const TELEFONO = "(max-width: 520px)";

export function useEsTelefono(): boolean {
  const [esTelefono, setEsTelefono] = useState(
    () => typeof window !== "undefined" && window.matchMedia(TELEFONO).matches
  );
  useEffect(() => {
    const mq = window.matchMedia(TELEFONO);
    const alCambiar = () => setEsTelefono(mq.matches);
    alCambiar();
    mq.addEventListener("change", alCambiar);
    return () => mq.removeEventListener("change", alCambiar);
  }, []);
  return esTelefono;
}
