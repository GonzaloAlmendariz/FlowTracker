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
import { publishAviso } from "../../account/session";
import { avisoDeLaCasa } from "./avisos";

type StoreDeLaCasa = Pick<FlowStore, "getSnapshot" | "mergeRemote" | "adoptRemoteDocument" | "documentOf"> & Partial<Pick<FlowStore, "alignOwnBooks">>;

/* Y12: fundir lo que ya se tenía no es un cambio. Escribirlo igual subía el
   `updatedAt`, la casa lo reempujaba como nuevo y el otro teléfono hacía lo
   mismo: un ping-pong de snapshots idénticos en cada vuelta. */
const sinMarca = (d: ProfileDocument) => JSON.stringify({ ...d, meta: null });

export function aplicarALaCasa(store: StoreDeLaCasa, casaId: string, entrante: ProfileDocument): "aplicado" | "igual" {
  const remoto: ProfileDocument = { ...entrante, profileId: casaId };
  const falla = () => new Error(store.getSnapshot().notice?.message ?? "No se pudo aplicar un cambio de la casa.");
  const abierta = store.getSnapshot().document.profileId === casaId;
  const guardada = abierta ? store.getSnapshot().document : store.documentOf(casaId);
  /* Sin la casa en este aparato no hay dónde escribir: se lanza para que el
     commit no avance el cursor y el cambio vuelva en la próxima vuelta. */
  if (!guardada) throw new Error("La casa no está en este aparato. Se intentará de nuevo.");
  const fundida = mergeDocuments(guardada, remoto);
  if (sinMarca(fundida) === sinMarca(guardada)) return "igual";
  if (abierta) {
    if (!store.mergeRemote(remoto)) throw falla();
  } else if (!store.adoptRemoteDocument(casaId, fundida)) throw falla();
  // Lo que la otra persona borró o corrigió de lo que tú pusiste, también en tu libro.
  const avisos = store.alignOwnBooks?.() ?? [];
  if (avisos.length) publishAviso({ message: avisos.map(({ house, cambios }) => avisoDeLaCasa(house, cambios)).join(" "), tone: "info" });
  return "aplicado";
}
