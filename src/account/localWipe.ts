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

import { CLAVE_ESPEJO_POR_VACIAR } from "../data/dexie";
import type { AccountSession } from "./session";

/** Qué cuenta llenó el libro de este aparato. Se escribe al empezar cada
 *  sincronización; sin él (libro de antes de tener cuenta) el libro
 *  local se funde con la cuenta, que es lo que se quiere al crearla. */
export const CLAVE_DUENO = "flowtracker.v3.owner";

const PROPIAS = /^(flowtracker|flow-catcher)\./;
const DE_LA_SESION = /^flowtracker\.v3\.account(\.|$)/;

const BASE_FOTOS = "flowtracker-attachments";

export const BASES_LOCALES = [
  "flowtracker",
  BASE_FOTOS,
  "flowtracker-previous-state",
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
    // El motor de Safari a veces no contesta: cerrar sesión no se queda esperando.
    setTimeout(resolve, 3_000);
  } catch {
    resolve();
  }
});

async function dejarDeRecibirAvisos(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  await (await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription())?.unsubscribe();
}

/** `conservarFotos`: deja las fotos de los vouchers y a quién pertenecen. Es
 *  para cuando la MISMA persona va a volver a entrar (el enlace para elegir
 *  otra contraseña); si entra otra cuenta, se pregunta antes (`OtraCuentaSinCopia`). */
export async function borrarDatosLocales({ conservarSesion = false, conservarFotos = false } = {}): Promise<void> {
  /* Los avisos de esta cuenta dejan de llegar a este aparato, aunque no haya red
     para decírselo al servidor. */
  await Promise.race([dejarDeRecibirAvisos().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3_000))]);
  const dueno = conservarFotos ? localStorage.getItem(CLAVE_DUENO) : null;
  for (const clave of clavesLocales(localStorage, { conservarSesion })) localStorage.removeItem(clave);
  if (dueno) localStorage.setItem(CLAVE_DUENO, dueno);
  /* Si la base del espejo no llega a borrarse, al abrir devolvería este libro a
     quien entre después: queda dicho que no se use (`hydrateFromDexie`). */
  localStorage.setItem(CLAVE_ESPEJO_POR_VACIAR, "1");
  await Promise.all(BASES_LOCALES.filter((base) => !(dueno && base === BASE_FOTOS)).map(borrarBase));
}

/** ¿El libro de este aparato lo llenó OTRA cuenta? */
export function esDeOtraCuenta(email: string): boolean {
  const dueno = localStorage.getItem(CLAVE_DUENO);
  return Boolean(dueno) && dueno!.toLowerCase() !== email.trim().toLowerCase();
}

/** Qué versión de cada libro tiene ya la cuenta, y cuándo se comprobó. Se guarda
 *  en el aparato: al vencer la sesión es la única forma de saber qué no subió. */
const CLAVE_SUBIDO = "flowtracker.v3.subido";
export interface Subido { at: number; docs: Record<string, number> }

export function leerSubido(): Subido | undefined {
  try {
    const leido = JSON.parse(localStorage.getItem(CLAVE_SUBIDO) ?? "null") as Subido | null;
    return leido && typeof leido.docs === "object" && leido.docs ? { at: Number(leido.at) || 0, docs: leido.docs } : undefined;
  } catch { return undefined; }
}

/** `at` solo cuando todo quedó al día: es lo que se muestra como última revisión. */
export function anotarSubido(docs: Iterable<[string, number]>, at?: number): void {
  try {
    const antes = leerSubido();
    localStorage.setItem(CLAVE_SUBIDO, JSON.stringify({ at: at ?? antes?.at ?? 0, docs: { ...antes?.docs, ...Object.fromEntries(docs) } }));
  } catch { /* sin espacio: se dirá que no consta */ }
}

/** Por qué se pide entrar otra vez. El servidor no dice quién cerró la sesión. */
const CLAVE_CIERRE = "flowtracker.v3.cierre";
export type Cierre = "vencida" | "cerrada";
export const leerCierre = (): Cierre | undefined => {
  const valor = localStorage.getItem(CLAVE_CIERRE);
  return valor === "vencida" || valor === "cerrada" ? valor : undefined;
};
export const anotarCierre = (motivo?: Cierre): void => {
  try { if (motivo) localStorage.setItem(CLAVE_CIERRE, motivo); else localStorage.removeItem(CLAVE_CIERRE); } catch { /* solo es un aviso */ }
};

/** El correo dueño de este aparato, oculto en parte: la entrada la ve cualquiera. */
export function duenoOculto(): string | undefined {
  const dueno = localStorage.getItem(CLAVE_DUENO);
  const arroba = dueno?.lastIndexOf("@") ?? -1;
  return dueno && arroba > 0 ? `${dueno[0]}***${dueno.slice(arroba)}` : undefined;
}

/** Lo que vive solo en este aparato y se perdería al borrarlo. */
export interface SinCopia {
  /** Registros que no llegaron a la cuenta. Sin constancia de la última subida, `undefined`. */
  registros?: number;
  /** Hay cambios sin subir, aunque ninguno sea un registro. */
  cambios: boolean;
  /** Registros de una casa de la que ya no se forma parte. */
  deOtraCasa: number;
  fotos: number;
}

/** Entró otra cuenta en un aparato donde queda algo sin copia. */
export class OtraCuentaSinCopia extends Error {
  constructor(readonly sesion: AccountSession, readonly sinCopia: SinCopia) {
    super("Este aparato conserva datos de otra cuenta que no tienen copia.");
    this.name = "OtraCuentaSinCopia";
  }
}

export class CambiosSinSubir extends Error {
  constructor() {
    super("Hay cambios sin subir a tu cuenta. Si cierras sesión ahora, se pierden en este aparato.");
    this.name = "CambiosSinSubir";
  }
}

/** Las fotos de los vouchers viven sólo aquí: ni la cuenta ni el respaldo las
 *  tienen, así que antes de borrarlas se pregunta. */
export class FotosSinCopia extends Error {
  constructor(readonly cuantas: number) {
    super(cuantas === 1 ? "Hay una foto de voucher que está solo en este aparato." : `Hay ${cuantas} fotos de vouchers que están solo en este aparato.`);
    this.name = "FotosSinCopia";
  }
}

/** Una casa de la que ya no formas parte no está en tu cuenta: la única copia es
 *  la de este aparato, y cerrar sesión la borraría sin forma de recuperarla. */
export class CasaSoloAqui extends Error {
  constructor(readonly casas: string[]) {
    super(`Lo registrado en ${casas.join(" y ")} solo está en este aparato, porque ya no formas parte de esa casa. Para conservarlo, abre Ajustes › Perfiles y elige "Seguir por mi cuenta".`);
    this.name = "CasaSoloAqui";
  }
}

/** Salir de una casa con algo sin subir: después ya no hay cómo subirlo. */
export class SalirSinSubir extends Error {
  constructor() {
    super("Hay cambios sin subir. Si sales ahora, la otra persona no los verá. Revisa tu conexión e inténtalo otra vez.");
    this.name = "SalirSinSubir";
  }
}
