/* Registros que no se pueden leer, para que la pantalla de error tenga salida
 * (EST-18).
 *
 * Un solo registro dañado impedía abrir la app, y «Reintentar» volvía a la
 * misma pantalla. Aquí se separan los que están rotos DE VERDAD: sin
 * identificador, sin tipo, sin fecha o sin monto. No se usa la validación de
 * los respaldos: también rechaza registros antiguos que la app muestra bien, y
 * una falla del código los ofrecería como dañados.
 *
 * Nada se borra: lo separado queda en este aparato, tal como estaba. */
import { isValidISODate } from "./dates";
import { REGISTRY_KEY, SYNC_ARRAYS, profileKey } from "./model";

const APARTADO = "flowtracker.apartado.";

type Almacen = Pick<Storage, "getItem" | "setItem">;
type Libro = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Record<string, unknown> => Boolean(valor) && typeof valor === "object" && !Array.isArray(valor);
const leer = (texto: string | null): unknown => {
  if (texto == null) return null;
  try { return JSON.parse(texto); } catch { return null; }
};
const seIdentifica = (fila: unknown): fila is Record<string, unknown> => esObjeto(fila) && typeof fila.id === "string" && fila.id.length > 0;
const esMovimiento = (fila: unknown): boolean => seIdentifica(fila) && (fila.deletedAt != null
  || (["income", "expense", "transfer"].includes(String(fila.kind)) && isValidISODate(fila.date) && Number.isFinite(fila.amountMinor)));

interface Revision { clave: string; sano: Libro; apartados: Record<string, unknown[]> }

function revisar(almacen: Almacen): Revision[] {
  const registro = leer(almacen.getItem(REGISTRY_KEY));
  if (!esObjeto(registro) || !Array.isArray(registro.profiles)) return [];
  return registro.profiles.filter(seIdentifica).flatMap((perfil) => {
    const clave = profileKey(String(perfil.id));
    const libro = leer(almacen.getItem(clave));
    if (!esObjeto(libro)) return [];
    const sano: Libro = { ...libro };
    const apartados: Record<string, unknown[]> = {};
    for (const lista of SYNC_ARRAYS) {
      const filas = libro[lista];
      if (!Array.isArray(filas)) continue;
      const sirve = lista === "movements" ? esMovimiento : seIdentifica;
      const malas = filas.filter((fila) => !sirve(fila));
      if (!malas.length) continue;
      apartados[lista] = malas;
      sano[lista] = filas.filter(sirve);
    }
    return Object.keys(apartados).length ? [{ clave, sano, apartados }] : [];
  });
}

const cuantos = (revision: Revision) => Object.values(revision.apartados).reduce((total, filas) => total + filas.length, 0);

/** Cuántos registros no se pueden leer, entre todos los perfiles del aparato. */
export function contarDanados(almacen: Almacen): number {
  try { return revisar(almacen).reduce((total, revision) => total + cuantos(revision), 0); } catch { return 0; }
}

/** Separa los dañados y deja el resto listo para abrir. Primero se guarda la
 *  copia: si no hay espacio para ella, ese perfil no se toca. */
export function apartarDanados(almacen: Almacen, ahora = Date.now()): boolean {
  try {
    for (const { clave, sano, apartados } of revisar(almacen)) {
      almacen.setItem(`${APARTADO}${clave}.${ahora}`, JSON.stringify(apartados));
      almacen.setItem(clave, JSON.stringify(sano));
    }
    return true;
  } catch {
    return false;
  }
}
