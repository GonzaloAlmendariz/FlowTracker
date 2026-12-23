/* Leer el archivo de la pantalla de error para restaurarlo.
 *
 * Viene de un aparato donde algo no se pudo leer, así que no se rechaza entero:
 * los movimientos que no se entienden se separan y se cuentan, y un perfil roto
 * se nombra. Lo que se restaura pasa después por la misma validación que
 * cualquier respaldo (`restoreEverything`). */
import { EMERGENCY_BACKUP_SCHEMA } from "./emergencyBackup";
import { REGISTRY_KEY, profileKey, type Movement, type ProfileDocument, type Registry } from "./model";
import { validateMovement } from "./validate";

export type EmergencyRead =
  | { ok: true; registry: Registry; profiles: Record<string, ProfileDocument>; /** Movimientos que no se pudieron leer. */ apartados: number; /** Perfiles que venían rotos: no se tocan. */ sinLeer: string[] }
  | { ok: false; error: string };

const leer = (texto: unknown): unknown => {
  if (typeof texto !== "string") return null;
  try { return JSON.parse(texto); } catch { return null; }
};
const esObjeto = (valor: unknown): valor is Record<string, unknown> => Boolean(valor) && typeof valor === "object" && !Array.isArray(valor);
const tieneId = (valor: unknown): valor is { id: string } => esObjeto(valor) && typeof valor.id === "string" && valor.id.length > 0;

/** Un perfil del archivo, sin los movimientos que no se entienden. `null` si
 *  lo que no se entiende es el perfil. */
function sanear(crudo: unknown): { documento: ProfileDocument; apartados: number } | null {
  if (!esObjeto(crudo) || !Array.isArray(crudo.movements) || !Array.isArray(crudo.accounts) || !Array.isArray(crudo.categories) || !esObjeto(crudo.preferences)) return null;
  let documento = Object.fromEntries(Object.entries(crudo).map(([clave, valor]) =>
    [clave, Array.isArray(valor) ? valor.filter(tieneId) : valor])) as unknown as ProfileDocument;
  const sirve = (movimiento: Movement): boolean => {
    try {
      return movimiento.deletedAt != null || validateMovement(movimiento, documento, { movementId: movimiento.id, allowHistoricalReferences: true, enforceCurrentFunds: false }).ok;
    } catch { return false; }
  };
  /* Apartar un gasto deja sin original a su devolución, y un solo movimiento
     así hacía rechazar el archivo entero: se repite contra lo que va quedando. */
  for (let quedaban = -1; quedaban !== documento.movements.length;) {
    quedaban = documento.movements.length;
    documento = { ...documento, movements: documento.movements.filter(sirve) };
  }
  return { documento, apartados: crudo.movements.length - documento.movements.length };
}

export function leerArchivoDeEmergencia(archivo: unknown): EmergencyRead {
  if (!esObjeto(archivo) || archivo.schema !== EMERGENCY_BACKUP_SCHEMA || !esObjeto(archivo.datos)) return { ok: false, error: "Ese archivo no es un respaldo de FlowTracker." };
  const datos = archivo.datos;
  const registry = leer(datos[REGISTRY_KEY]) as Registry | null;
  if (!esObjeto(registry) || !Array.isArray(registry.profiles)) return { ok: false, error: "El archivo no contiene la lista de perfiles." };
  const profiles: Record<string, ProfileDocument> = {};
  const sinLeer: string[] = [];
  let apartados = 0;
  const vivos = registry.profiles.filter((perfil) => {
    if (!tieneId(perfil)) return false;
    const sano = sanear(leer(datos[profileKey(perfil.id)]));
    if (!sano) { sinLeer.push(perfil.name || "Sin nombre"); return false; }
    profiles[perfil.id] = sano.documento;
    apartados += sano.apartados;
    return true;
  });
  if (!vivos.length) return { ok: false, error: "No se pudo leer ningún perfil de ese archivo." };
  const activeProfileId = vivos.some((p) => p.id === registry.activeProfileId) ? registry.activeProfileId : vivos[0].id;
  return { ok: true, registry: { ...registry, profiles: vivos, activeProfileId }, profiles, apartados, sinLeer };
}
