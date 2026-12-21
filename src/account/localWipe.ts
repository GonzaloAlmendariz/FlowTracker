/* Borrar del aparato lo que es de la cuenta (E3).
 *
 * Con cuenta, la nube es la fuente: lo que hay aquí es una copia que se
 * vuelve a bajar al entrar. Por eso cerrar sesión la borra — en un aparato
 * que usa más de una persona, dejarla era dejar el libro a la vista de quien
 * viniera después, y la siguiente cuenta lo heredaba y lo subía como suyo.
 *
 * Qué se borra: todas las claves `flowtracker.*` / `flow-catcher.*` de
 * localStorage (libro, registro, preferencias del aparato) y las bases de
 * IndexedDB de la app (espejo, comprobantes, avisos, sync entre aparatos). La
 * sesión se conserva sólo cuando se borra para ENTRAR con otra cuenta. */

/** Qué cuenta llenó el libro de este aparato. Se escribe tras cada
 *  sincronización buena; sin él (libro de antes de tener cuenta) el libro
 *  local se funde con la cuenta, que es lo que se quiere al crearla. */
export const CLAVE_DUENO = "flowtracker.v3.owner";

const PROPIAS = /^(flowtracker|flow-catcher)\./;
const DE_LA_SESION = /^flowtracker\.v3\.account(\.|$)/;

export const BASES_LOCALES = [
  "flowtracker",
  "flowtracker-attachments",
  "flowtracker-reminders",
  "flowtracker-identity",
  "flowtracker-household-sync",
  "flowtracker-personal-sync",
  "flowtracker.sync"
];

export function clavesLocales(storage: Storage, { conservarSesion = false } = {}): string[] {
  return Object.keys(storage).filter((k) => PROPIAS.test(k) && !(conservarSesion && DE_LA_SESION.test(k)));
}

const borrarBase = (nombre: string): Promise<void> => new Promise((resolve) => {
  if (typeof indexedDB === "undefined") { resolve(); return; }
  try {
    const pedido = indexedDB.deleteDatabase(nombre);
    // `blocked`: otra conexión sigue abierta; el borrado se completa en
    // cuanto se cierre (la recarga que sigue la cierra). No se espera más.
    pedido.onsuccess = pedido.onerror = pedido.onblocked = () => resolve();
  } catch {
    resolve();
  }
});

export async function borrarDatosLocales({ conservarSesion = false } = {}): Promise<void> {
  for (const clave of clavesLocales(localStorage, { conservarSesion })) localStorage.removeItem(clave);
  await Promise.all(BASES_LOCALES.map(borrarBase));
}

/** ¿El libro de este aparato lo llenó OTRA cuenta? */
export function esDeOtraCuenta(email: string): boolean {
  const dueno = localStorage.getItem(CLAVE_DUENO);
  return Boolean(dueno) && dueno!.toLowerCase() !== email.trim().toLowerCase();
}

export class CambiosSinSubir extends Error {
  constructor() {
    super("Hay cambios sin subir a tu cuenta. Si cierras sesión ahora, se pierden en este aparato.");
    this.name = "CambiosSinSubir";
  }
}

/** Una casa de la que ya no formas parte no está en tu cuenta: la única copia es
 *  la de este aparato, y cerrar sesión la borraría sin forma de recuperarla. */
export class CasaSoloAqui extends Error {
  constructor(readonly casas: string[]) {
    super(`Lo anotado en ${casas.join(" y ")} sólo está en este aparato, porque ya no formas parte de esa casa. Para conservarlo, abre Ajustes › Perfiles y elige "Seguir por mi cuenta".`);
    this.name = "CasaSoloAqui";
  }
}

/** Salir de una casa con algo sin subir: después ya no hay cómo subirlo. */
export class SalirSinSubir extends Error {
  constructor() {
    super("Lo último que anotaste todavía no subió, y si sales ahora la otra persona no lo verá. Revisa tu conexión e inténtalo otra vez.");
    this.name = "SalirSinSubir";
  }
}
