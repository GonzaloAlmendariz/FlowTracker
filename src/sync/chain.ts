/* Encolar un evento sin bifurcar la cadena del aparato (Y3).
 *
 * Cada evento firma su `deviceSequence` y el id del anterior. Antes se leía la
 * posición fuera de la transacción, se cifraba (lento) y recién después se
 * incrementaba: dos encolados solapados —dos pestañas, o «Sincronizar» encima
 * del automático— firmaban la MISMA secuencia, el relay respondía
 * `device-sequence-fork` y el aparato quedaba fuera para siempre.
 *
 * Ahora: (1) un cerrojo por espacio serializa los encolados (`navigator.locks`
 * alcanza a todas las pestañas; sin él, una cola en el proceso), y (2) aun así
 * la escritura comprueba dentro de la transacción que la cadena no se movió
 * desde la lectura; si se movió, se descarta lo cifrado y se vuelve a preparar. */

export interface ChainRecord {
  nextDeviceSequence: number;
  previousDeviceEventId?: string;
}

/* Se reconoce por nombre: una transacción de Dexie puede re-envolver lo lanzado. */
const CADENA_MOVIDA = "CadenaMovida";
const cadenaMovida = () => Object.assign(new Error("Los cambios de este aparato se actualizaron desde otra pestaña."), { name: CADENA_MOVIDA });
const esCadenaMovida = (error: unknown) => (error as { name?: string; inner?: { name?: string } } | null)?.name === CADENA_MOVIDA
  || (error as { inner?: { name?: string } } | null)?.inner?.name === CADENA_MOVIDA;

/** Dónde sigue la cadena de `deviceId`: lo local o, si el relay ya devolvió
    eventos propios más adelante (réplica rehecha tras re-emparejar), desde ahí. */
export function posicionEnCadena(
  registro: ChainRecord & { checkpoint?: { deviceHeads: Record<string, { sequence: number; eventId: string }> } },
  deviceId: string
): ChainRecord {
  const head = registro.checkpoint?.deviceHeads[deviceId];
  if (head && head.sequence + 1 > registro.nextDeviceSequence) return { nextDeviceSequence: head.sequence + 1, previousDeviceEventId: head.eventId };
  return {
    nextDeviceSequence: registro.nextDeviceSequence,
    ...(registro.previousDeviceEventId ? { previousDeviceEventId: registro.previousDeviceEventId } : {})
  };
}

const colas = new Map<string, Promise<unknown>>();

/** Corre `tarea` de a una por `nombre`: entre pestañas si hay Web Locks. */
export function conCerrojo<T>(nombre: string, tarea: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks?.request) return locks.request(nombre, tarea) as Promise<T>;
  const previa = colas.get(nombre) ?? Promise.resolve();
  const esta = previa.catch(() => {}).then(tarea);
  const cola = esta.catch(() => {});
  colas.set(nombre, cola);
  void cola.then(() => { if (colas.get(nombre) === cola) colas.delete(nombre); });
  return esta;
}

export async function encolarEncadenado<R extends ChainRecord, T>(p: {
  leer: () => Promise<R>;
  /** Posición efectiva de la cadena (por defecto, los campos del registro). */
  posicion?: (registro: R) => ChainRecord;
  /** Cifra con la posición dada; `null` = no hay nada que encolar. */
  preparar: (registro: R, posicion: ChainRecord) => Promise<T | null>;
  aplicar: (registro: R, preparado: T) => R;
  /** Aplica el cambio dentro de una transacción sobre el valor vigente. */
  guardar: (cambio: (actual: R) => R) => Promise<unknown>;
  intentos?: number;
}): Promise<T | null> {
  const intentos = p.intentos ?? 3;
  const posicion = p.posicion ?? ((r: R) => ({ nextDeviceSequence: r.nextDeviceSequence, previousDeviceEventId: r.previousDeviceEventId }));
  for (let intento = 1; ; intento += 1) {
    const registro = await p.leer();
    const leida = posicion(registro);
    const preparado = await p.preparar(registro, leida);
    if (preparado === null) return null;
    try {
      await p.guardar((actual) => {
        const vigente = posicion(actual);
        if (vigente.nextDeviceSequence !== leida.nextDeviceSequence || vigente.previousDeviceEventId !== leida.previousDeviceEventId) {
          throw cadenaMovida();
        }
        return p.aplicar(actual, preparado);
      });
      return preparado;
    } catch (error) {
      if (!esCadenaMovida(error)) throw error;
      if (intento >= intentos) throw new Error("Otra pestaña está sincronizando este perfil. Inténtalo de nuevo.");
    }
  }
}
