/* A qué perfil llega el libro al emparejar el teléfono (Y12).
 *
 * Antes siempre al perfil activo, reemplazándolo en silencio: si tenía
 * movimientos propios, se perdían. Ahora, si el activo tiene algo registrado,
 * el libro llega a un perfil nuevo con el nombre del de la laptop; si está
 * vacío (teléfono recién estrenado), se usa ése y no se siembra otro. */
import type { FlowStore } from "../../state/store";

type StoreParaEmparejar = Pick<FlowStore, "getSnapshot" | "createProfile" | "switchProfile">;

export function perfilParaEmparejar(store: StoreParaEmparejar, nombre: string): string {
  const activo = store.getSnapshot().document;
  if (!activo.movements.some((movement) => movement.deletedAt == null)) return activo.profileId;
  const nuevo = store.createProfile(nombre, "personal");
  if (!nuevo) throw new Error(store.getSnapshot().notice?.message ?? "No se pudo crear un perfil para el libro de la laptop.");
  store.switchProfile(nuevo.id);
  return nuevo.id;
}
