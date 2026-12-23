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

/* El corte en que el Inicio apila el carrusel y su detalle en UNA columna
   (`.card-carousel` en styles.css). Entre 521 y 900 px —un teléfono en
   horizontal, una tableta, una ventana angosta— el carrusel ya iba solo y a
   todo el ancho, pero seguía hojeándose de arriba abajo porque el modo
   horizontal colgaba del corte del teléfono. */
export const CARRUSEL_EN_COLUMNA = "(max-width: 900px)";

export function useCoincide(consulta: string): boolean {
  const [coincide, setCoincide] = useState(
    () => typeof window !== "undefined" && window.matchMedia(consulta).matches
  );
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const alCambiar = () => setCoincide(mq.matches);
    alCambiar();
    mq.addEventListener("change", alCambiar);
    return () => mq.removeEventListener("change", alCambiar);
  }, [consulta]);
  return coincide;
}

export function useEsTelefono(): boolean {
  return useCoincide(TELEFONO);
}

/* Tableta en vertical y ventanas medianas: hay riel (no es teléfono), pero
   no cabe abierto sin estrujar el contenido. */
export const TABLETA_VERTICAL = "(min-width: 761px) and (max-width: 1100px)";

/* Donde la barra de abajo reemplaza al riel. */
export const NAVEGACION_DE_TELEFONO = "(max-width: 760px)";
