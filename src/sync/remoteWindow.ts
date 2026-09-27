/* La ventana en que se aplica lo remoto (Y10).
 *
 * Aplicar lo que bajó tiene `await` en medio (el esquema, la réplica). Si la
 * persona edita en esa ventana, el documento «después» incluye su edición, y
 * antes la marca de «ya encolado» avanzaba hasta ahí: la edición no se subía
 * nunca (hasta la próxima). El vigilante anota qué marca dejó CADA escritura
 * remota —se lee sincrónicamente justo antes y justo después— y si en algún
 * hueco apareció otra, la ventana no está limpia y no se marca nada. */

export function vigilarVentana(leer: () => number) {
  let esperado = leer();
  let limpio = true;
  return {
    /** Justo antes de escribir lo remoto: ¿alguien escribió desde la última? */
    antes() { if (leer() !== esperado) limpio = false; },
    /** Justo después: la marca que dejó esta escritura remota. */
    despues() { esperado = leer(); },
    cerrar() {
      if (leer() !== esperado) limpio = false;
      return { limpio, hasta: esperado };
    }
  };
}

/** Hasta dónde se puede dar por encolado tras aplicar lo remoto: sólo si lo
    aplicado cambió algo, no había nada local sin encolar y nadie editó en medio. */
export function marcaDeEncolado(
  lastQueued: number,
  aplicado: { changed: boolean; huboCambioSinEncolar: boolean; limpio: boolean; hasta: number }
): number {
  return aplicado.changed && !aplicado.huboCambioSinEncolar && aplicado.limpio
    ? Math.max(lastQueued, aplicado.hasta)
    : lastQueued;
}
