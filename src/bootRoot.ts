/* Cargar la raíz de la app sin que un fallo al construirla deje la página en
 * blanco (E5).
 *
 * El store se construye al importar `Root` (lee y prepara el libro). Si eso
 * lanzaba —un documento a medio escribir—, `boot()` rechazaba antes de montar
 * nada: página en blanco, sin el botón «Descargar respaldo» del
 * `ErrorBoundary`, que es justo lo que hace falta en ese momento. Ahora el
 * fallo se convierte en un componente que lanza DENTRO del árbol protegido. */
import type { ComponentType } from "react";

export async function cargarRaiz(importar: () => Promise<{ Root: ComponentType }>): Promise<ComponentType> {
  try {
    return (await importar()).Root;
  } catch (error) {
    const causa = error instanceof Error ? error : new Error(String(error));
    return function RaizQueNoCargo(): never {
      throw causa;
    };
  }
}
