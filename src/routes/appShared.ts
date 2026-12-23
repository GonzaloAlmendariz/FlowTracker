/* Tipos y ayudas que comparten App y las rutas que salieron de App.tsx. */
import { EMERGENCY_BACKUP_SCHEMA } from "../data/emergencyBackup";
import type { ProfileDocument } from "../data/model";
import { FULL_BACKUP_SCHEMA } from "../state/store";

export type MovementType = "income" | "expense";

export interface Totals { income: number; expense: number; fixed: number; flexible: number; balance: number }

export async function readBackupFile(file: File): Promise<ProfileDocument> {
  if (file.size > 4_000_000) throw new Error("El respaldo supera el límite local de 4 MB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("No se pudo leer el archivo: no es un respaldo de FlowTracker.");
  }
  /* Los archivos con todos los perfiles tienen su propio botón: se dice cuál,
     en vez de un reparo técnico sobre el formato. */
  const esquema = (parsed as { schema?: unknown } | null)?.schema;
  if (esquema === FULL_BACKUP_SCHEMA || esquema === EMERGENCY_BACKUP_SCHEMA) throw new Error('El archivo contiene todos los perfiles. Usa "Restaurar todos los perfiles".');
  /* El esquema (zod) se carga al restaurar, no con la app: es la frontera de lo
     que entra desde un archivo, y un archivo se elige pocas veces. */
  const { parseBackup } = await import("../data/schema");
  const result = parseBackup(parsed); // Zod boundary schema (src/data/schema.ts)
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
