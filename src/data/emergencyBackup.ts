/* El archivo que ofrece la pantalla de error.
 *
 * Se arma leyendo el almacenamiento en crudo, porque ya se sabe que algo no se
 * pudo leer. Lleva SÓLO los perfiles y su lista: la persona puede mandarle ese
 * archivo a quien la ayude, así que la sesión de la cuenta, los enlaces y las
 * preferencias del aparato no entran. La lista es de lo que SÍ entra, para que
 * una clave nueva quede fuera mientras nadie la agregue aquí.
 *
 * Se restaura con «Restaurar todos los perfiles» (ver `emergencyRestore.ts`). */
import { REGISTRY_KEY, profileKey } from "./model";

export const EMERGENCY_BACKUP_SCHEMA = "flowtracker.local-storage-dump";

const PREFIJO_PERFIL = profileKey("");
export const entraEnElArchivoDeEmergencia = (clave: string): boolean =>
  clave === REGISTRY_KEY || clave.startsWith(PREFIJO_PERFIL);

export interface EmergencyBackup {
  schema: typeof EMERGENCY_BACKUP_SCHEMA;
  exportedAt: string;
  datos: Record<string, string>;
}

export function armarArchivoDeEmergencia(almacen: Pick<Storage, "length" | "key" | "getItem">, ahora = new Date()): EmergencyBackup {
  const datos: Record<string, string> = {};
  for (let i = 0; i < almacen.length; i += 1) {
    const clave = almacen.key(i);
    if (clave && entraEnElArchivoDeEmergencia(clave)) datos[clave] = almacen.getItem(clave) ?? "";
  }
  return { schema: EMERGENCY_BACKUP_SCHEMA, exportedAt: ahora.toISOString(), datos };
}
