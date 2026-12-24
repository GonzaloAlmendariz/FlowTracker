/* A qué perfil llega el libro al emparejar el teléfono (Y12).
 *
 * Antes siempre al perfil activo, reemplazándolo en silencio: si tenía
 * movimientos propios, se perdían. Ahora, si el activo tiene algo registrado,
 * el libro llega a un perfil nuevo con el nombre del de la laptop; si está
 * vacío (teléfono recién estrenado), se usa ése y no se siembra otro. */
import type { FlowStore } from "../../state/store";
import type { PersonalReplicaRecord, PersonalSyncConfig } from "./types";

type StoreParaEmparejar = Pick<FlowStore, "getSnapshot" | "createProfile" | "switchProfile">;

export function perfilParaEmparejar(store: StoreParaEmparejar, nombre: string): string {
  const activo = store.getSnapshot().document;
  if (!activo.movements.some((movement) => movement.deletedAt == null)) return activo.profileId;
  const nuevo = store.createProfile(nombre, "personal");
  if (!nuevo) throw new Error(store.getSnapshot().notice?.message ?? "No se pudo crear el perfil en este teléfono.");
  store.switchProfile(nuevo.id);
  return nuevo.id;
}

/** Qué hacer al abrir un enlace que este aparato ya conoce.
 *
 *  Volver a conectarlo empezaba de cero: borraba los registros que aún no subían
 *  y ponía encima el libro de la computadora. En la computadora que lo generó la
 *  convertía en teléfono, y se quedaba sin la sincronización que administra. */
export function enlaceConocido(
  previa: { role: PersonalSyncConfig["role"]; capabilities: Pick<PersonalSyncConfig["capabilities"], "workspaceId"> } | undefined,
  replica: Pick<PersonalReplicaRecord, "hydrated"> | undefined,
  workspaceId: string
): "nuevo" | "conectado" | "computadora" {
  if (previa?.capabilities.workspaceId !== workspaceId) return "nuevo";
  if (previa.role === "desktop") return "computadora";
  return replica?.hydrated ? "conectado" : "nuevo";
}
