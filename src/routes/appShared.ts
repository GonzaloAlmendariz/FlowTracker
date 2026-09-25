/* Tipos y ayudas que comparten App y las rutas que salieron de App.tsx. */
import type { ProfileDocument } from "../data/model";

export type MovementType = "income" | "expense";

export interface Totals { income: number; expense: number; fixed: number; flexible: number; balance: number }

export async function readBackupFile(file: File): Promise<ProfileDocument> {
  if (file.size > 4_000_000) throw new Error("El respaldo supera el límite local de 4 MB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("El archivo no contiene JSON válido.");
  }
  /* El esquema (zod) se carga al restaurar, no con la app: es la frontera de lo
     que entra desde un archivo, y un archivo se elige pocas veces. */
  const { parseBackup } = await import("../data/schema");
  const result = parseBackup(parsed); // Zod boundary schema (src/data/schema.ts)
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
