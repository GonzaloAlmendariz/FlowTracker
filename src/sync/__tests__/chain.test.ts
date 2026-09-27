/* Y3 · Encolar leía `nextDeviceSequence` FUERA de la transacción, cifraba con
 * ese número y recién después lo incrementaba. Dos encolados solapados (dos
 * pestañas, o un «Sincronizar» encima del automático) firmaban DOS eventos con
 * la misma secuencia: el relay responde `device-sequence-fork` y el aparato
 * queda fuera para siempre. */
import { describe, expect, it } from "vitest";
import { encolarEncadenado, posicionEnCadena, type ChainRecord } from "../chain";

interface Registro extends ChainRecord { outbox: Array<{ id: string; seq: number; prev?: string }>; lastQueuedUpdatedAt: number }

/* Una «base» con transacciones atómicas como las de Dexie: leer y escribir son
   asíncronos, y la escritura aplica la función sobre el valor vigente. */
function base(inicial: Registro) {
  let valor = inicial;
  const pausa = () => new Promise((r) => setTimeout(r, 1));
  return {
    get: () => valor,
    leer: async () => { await pausa(); return structuredClone(valor); },
    guardar: async (cambio: (actual: Registro) => Registro) => { await pausa(); valor = cambio(structuredClone(valor)); return valor; }
  };
}

let contador = 0;
const encolar = (db: ReturnType<typeof base>, updatedAt: number) => encolarEncadenado<Registro, { id: string; seq: number; prev?: string }>({
  leer: db.leer,
  guardar: db.guardar,
  preparar: async (registro) => {
    if (updatedAt <= registro.lastQueuedUpdatedAt) return null;
    await new Promise((r) => setTimeout(r, 3)); // cifrar lleva su tiempo
    return { id: `ev-${++contador}`, seq: registro.nextDeviceSequence, ...(registro.previousDeviceEventId ? { prev: registro.previousDeviceEventId } : {}) };
  },
  aplicar: (registro, evento) => ({
    ...registro,
    outbox: [...registro.outbox, evento],
    nextDeviceSequence: registro.nextDeviceSequence + 1,
    previousDeviceEventId: evento.id,
    lastQueuedUpdatedAt: Math.max(registro.lastQueuedUpdatedAt, updatedAt)
  })
});

describe("encolar sin bifurcar la cadena del aparato", () => {
  it("dos encolados solapados quedan encadenados, no con la misma secuencia", async () => {
    const db = base({ nextDeviceSequence: 1, outbox: [], lastQueuedUpdatedAt: 0 });
    await Promise.all([encolar(db, 10), encolar(db, 20)]);
    const { outbox, nextDeviceSequence } = db.get();
    expect(outbox.map((e) => e.seq)).toEqual([1, 2]);
    expect(outbox[1].prev).toBe(outbox[0].id);
    expect(nextDeviceSequence).toBe(3);
  });

  it("si el otro ya subió el mismo documento, no se encola dos veces", async () => {
    const db = base({ nextDeviceSequence: 1, outbox: [], lastQueuedUpdatedAt: 0 });
    await Promise.all([encolar(db, 10), encolar(db, 10)]);
    expect(db.get().outbox).toHaveLength(1);
  });
});

describe("el CAS solo, sin cerrojo", () => {
  it("si la cadena se movió entre leer y guardar, se vuelve a preparar", async () => {
    const db = base({ nextDeviceSequence: 1, outbox: [], lastQueuedUpdatedAt: 0 });
    let primera = true;
    const hecho = await encolarEncadenado<Registro, { id: string; seq: number; prev?: string }>({
      leer: db.leer,
      guardar: async (cambio) => {
        // Otra pestaña encola justo antes de esta escritura.
        if (primera) { primera = false; await db.guardar((r) => ({ ...r, outbox: [...r.outbox, { id: "otra", seq: 1 }], nextDeviceSequence: 2, previousDeviceEventId: "otra" })); }
        return db.guardar(cambio);
      },
      preparar: async (r) => ({ id: "mia", seq: r.nextDeviceSequence, ...(r.previousDeviceEventId ? { prev: r.previousDeviceEventId } : {}) }),
      aplicar: (r, e) => ({ ...r, outbox: [...r.outbox, e], nextDeviceSequence: r.nextDeviceSequence + 1, previousDeviceEventId: e.id })
    });
    expect(hecho).toMatchObject({ seq: 2, prev: "otra" });
    expect(db.get().outbox.map((e) => e.seq)).toEqual([1, 2]);
  });
});

/* Y3 · Re-abrir el enlace de emparejamiento (Safari borró IndexedDB) deja la
 * réplica en la secuencia 1 con el MISMO deviceId. El teléfono baja sus eventos
 * viejos —el checkpoint ya sabe que iba en la 7— y aun así encolaba la 1: fork. */
describe("la posición de la cadena respeta lo que el relay ya tiene", () => {
  it("si el checkpoint vio eventos propios más adelante, sigue desde ahí", () => {
    const registro = { nextDeviceSequence: 1, checkpoint: { acceptedEventIds: [], deviceHeads: { tel: { sequence: 7, eventId: "e7" } } } };
    expect(posicionEnCadena(registro, "tel")).toEqual({ nextDeviceSequence: 8, previousDeviceEventId: "e7" });
  });
  it("si lo local va más adelante (aún sin subir), manda lo local", () => {
    const registro = { nextDeviceSequence: 9, previousDeviceEventId: "e8", checkpoint: { acceptedEventIds: [], deviceHeads: { tel: { sequence: 7, eventId: "e7" } } } };
    expect(posicionEnCadena(registro, "tel")).toEqual({ nextDeviceSequence: 9, previousDeviceEventId: "e8" });
  });
});
