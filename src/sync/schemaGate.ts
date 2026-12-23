/* La puerta de esquema de lo que llega de otro aparato (Y9).
 *
 * Un documento de un esquema MÁS NUEVO no pasa la validación (exige el
 * `schemaVersion` vigente) y antes caía en un `continue` mudo: el motor daba
 * el evento por aceptado y ese cambio no volvía nunca, ni tras actualizar.
 * Ahora se lanza antes del commit: el cursor no avanza, la pantalla dice que
 * hay que actualizar, y con la app al día el mismo evento entra.
 *
 * Uno mal formado del esquema vigente se sigue saltando: trabar la sync por un
 * documento roto era peor (Y7). No hay esquemas anteriores que migrar: la
 * sincronización nació con v3. */
import { SCHEMA_VERSION, type ProfileDocument } from "../data/model";

export const MENSAJE_ESQUEMA_NUEVO = "Otro aparato usa una versión más nueva de FlowTracker. Actualiza esta app para recibir sus cambios. Los datos se conservan.";

/** `true` si se puede aplicar; `false` si se salta; lanza si es de un esquema más nuevo. */
export function revisarEsquema(document: unknown, esValido: (d: unknown) => d is ProfileDocument): document is ProfileDocument {
  const version = (document as { meta?: { schemaVersion?: unknown } } | null)?.meta?.schemaVersion;
  if (typeof version === "number" && version > SCHEMA_VERSION) throw new Error(MENSAJE_ESQUEMA_NUEVO);
  return esValido(document);
}
