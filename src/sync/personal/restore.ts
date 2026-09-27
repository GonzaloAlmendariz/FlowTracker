/* Aplicar lo que baja mientras un escritorio se restaura con el código (Y6).
 *
 * El escritorio restaurado tiene el MISMO deviceId que el perdido, y el camino
 * normal salta los eventos propios: justo los que traen el libro. Aquí:
 *  - si aún no hay libro, la base es la instantánea más nueva del escritorio
 *    (reemplaza el perfil recién creado, que está vacío);
 *  - el resto se funde en orden de tiempo —el motor entrega el lote ordenado
 *    por aparato, no por hora—: lo del escritorio con `mergeRemote`, lo del
 *    teléfono como siempre, sólo sus movimientos. */
import type { ProfileDocument } from "../../data/model";
import type { LogicalStamp } from "../../collaboration/model";
import { compareStamps } from "../../collaboration/clock";
import type { FlowStore } from "../../state/store";
import { mergeDocuments } from "../merge";
import { projectPhoneDocument } from "./pure";

export interface InstantaneaRemota {
  deviceId: string;
  role: string;
  stamp: LogicalStamp;
  document: ProfileDocument;
}

type StoreRestaurable = Pick<FlowStore, "getSnapshot" | "replaceActive" | "mergeRemote" | "mergeRemoteMovements">;

const igual = (a: ProfileDocument, b: ProfileDocument) =>
  JSON.stringify({ ...a, meta: { ...a.meta, updatedAt: 0 } }) === JSON.stringify({ ...b, meta: { ...b.meta, updatedAt: 0 } });

export function aplicarRestauracion(store: StoreRestaurable, lote: InstantaneaRemota[], hidratado: boolean): boolean {
  const falla = (texto: string) => new Error(store.getSnapshot().notice?.message ?? texto);
  let pendientes = [...lote].sort((a, b) => compareStamps(a.stamp, b.stamp));
  let changed = false;
  if (!hidratado) {
    const base = [...pendientes].reverse().find((snap) => snap.role === "desktop");
    if (base) {
      if (!store.replaceActive(base.document)) throw falla("No se pudo reconstruir el libro desde el respaldo.");
      pendientes = pendientes.filter((snap) => snap !== base);
      changed = true;
    }
  }
  for (const snap of pendientes) {
    const local = store.getSnapshot().document;
    const remoto = snap.role === "phone-capture"
      ? projectPhoneDocument(local, { ...snap.document, profileId: local.profileId })
      : { ...snap.document, profileId: local.profileId };
    if (igual(mergeDocuments(local, remoto), local)) continue;
    const ok = snap.role === "phone-capture" ? store.mergeRemoteMovements(remoto) : store.mergeRemote(remoto);
    if (!ok) throw falla("No se pudo aplicar un cambio al restaurar.");
    changed = true;
  }
  return changed;
}
