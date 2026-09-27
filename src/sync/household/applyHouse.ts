/* Aplicar lo que manda la pareja al perfil de la casa (Y5).
 *
 * Antes, si el perfil abierto no era la casa, el cambio se saltaba; pero el
 * motor avanzaba el cursor igual, así que ese cambio no volvía nunca y cada
 * teléfono quedaba con una casa distinta. Ahora se funde contra lo que la
 * casa tiene guardada y se escribe con `adoptRemoteDocument`, que valida igual
 * que una escritura y no toca el perfil abierto ni su deshacer. */
import type { ProfileDocument } from "../../data/model";
import type { FlowStore } from "../../state/store";
import { mergeDocuments } from "../merge";

type StoreDeLaCasa = Pick<FlowStore, "getSnapshot" | "mergeRemote" | "adoptRemoteDocument" | "documentOf">;

export function aplicarALaCasa(store: StoreDeLaCasa, casaId: string, entrante: ProfileDocument): "aplicado" {
  const remoto: ProfileDocument = { ...entrante, profileId: casaId };
  const falla = () => new Error(store.getSnapshot().notice?.message ?? "No se pudo aplicar un cambio de la casa.");
  if (store.getSnapshot().document.profileId === casaId) {
    if (!store.mergeRemote(remoto)) throw falla();
    return "aplicado";
  }
  const guardada = store.documentOf(casaId);
  /* Sin la casa en este aparato no hay dónde escribir: se lanza para que el
     commit no avance el cursor y el cambio vuelva en la próxima vuelta. */
  if (!guardada) throw new Error("La casa no está en este aparato; se reintentará.");
  if (!store.adoptRemoteDocument(casaId, mergeDocuments(guardada, remoto))) throw falla();
  return "aplicado";
}
