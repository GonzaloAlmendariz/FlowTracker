/* Cerrar sesión, con sus preguntas (2026-12-21).
 *
 * Cerrar sesión borra lo de este aparato, y hay tres cosas que pueden no tener
 * otra copia: las fotos de los vouchers, una casa de la que ya no formas parte y
 * los cambios sin subir. Cada una se pregunta aparte, y un sí vale SÓLO para esa
 * pregunta y para ese intento. Guardar cada sí por su lado fallaba: quien
 * aceptaba borrar la casa, se arrepentía en la pregunta siguiente y otro día
 * volvía a cerrar sesión perdía la casa sin que nadie le preguntara. */
import { CambiosSinSubir, CasaSoloAqui, FotosSinCopia } from "./localWipe";

export interface PermisosDeSalida { force?: boolean; borrarCasas?: boolean; fotos?: "borrar" }
export type PreguntaDeSalida =
  | { sobre: "fotos"; cuantas: number }
  | { sobre: "casa"; mensaje: string }
  | { sobre: "cambios" };
/** Lo ya respondido en este intento y lo que falta responder. */
export interface Salida { permisos: PermisosDeSalida; pregunta: PreguntaDeSalida | null }

/** Sin nada respondido: así empieza cada intento, y así queda al cancelar. */
export const SIN_SALIDA: Salida = { permisos: {}, pregunta: null };

/** Lo respondido hasta aquí más el sí a la pregunta que está en pantalla. */
export function aceptar({ permisos, pregunta }: Salida): PermisosDeSalida {
  if (pregunta?.sobre === "fotos") return { ...permisos, fotos: "borrar" };
  if (pregunta?.sobre === "casa") return { ...permisos, borrarCasas: true };
  if (pregunta?.sobre === "cambios") return { ...permisos, force: true };
  return permisos;
}

/** Intenta cerrar sesión; si algo se perdería, devuelve qué preguntar. */
export async function intentarSalir(logout: (permisos: PermisosDeSalida) => Promise<void>, permisos: PermisosDeSalida = {}): Promise<Salida> {
  try {
    await logout(permisos);
    return SIN_SALIDA;
  } catch (causa) {
    if (causa instanceof FotosSinCopia) return { permisos, pregunta: { sobre: "fotos", cuantas: causa.cuantas } };
    if (causa instanceof CasaSoloAqui) return { permisos, pregunta: { sobre: "casa", mensaje: causa.message } };
    if (causa instanceof CambiosSinSubir) return { permisos, pregunta: { sobre: "cambios" } };
    throw causa;
  }
}
