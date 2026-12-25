/* Qué movimientos tienen voucher en ESTE dispositivo. El voucher vive en
   IndexedDB, fuera del libro (`data/attachments`); este hook sólo escucha. */

import { useEffect, useMemo, useState } from "react";
import { followMovedAttachments, movementsWithAttachments, onAttachmentsChange } from "../data/attachments";
import type { ProfileDocument } from "../data/model";
import { deviceOwnerId } from "../data/ownership";
import { store } from "./useStore";

function useOwnAttachedIds(profileId: string | undefined): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    let alive = true;
    const load = () => { void (profileId ? movementsWithAttachments(profileId) : Promise.resolve(new Set<string>())).then((next) => { if (alive) setIds(next); }); };
    load();
    const off = onAttachmentsChange(load);
    return () => { alive = false; off(); };
  }, [profileId]);
  return ids;
}

/** En la casa, el voucher de lo que pagó una persona vive con la salida de su
 *  libro (`sitioDelVoucher`): el mismo gasto también dice que lo tiene. */
export function useAttachedIds(profileId: string, doc: ProfileDocument): ReadonlySet<string> {
  const { registry } = store.getSnapshot();
  const owner = registry.profiles.find((profile) => profile.id === profileId)?.kind === "shared" ? deviceOwnerId(registry) : undefined;
  const own = useOwnAttachedIds(profileId);
  const ownerIds = useOwnAttachedIds(owner);
  const hasPhotos = own.size + ownerIds.size > 0;
  useEffect(() => {
    if (!hasPhotos) return;
    const book = owner ? store.documentOf(owner) : doc;
    if (book) void followMovedAttachments(book.profileId, book.movements);
  }, [doc, owner, hasPhotos]);
  return useMemo(() => {
    if (!owner || !ownerIds.size) return own;
    const links = new Set(store.documentOf(owner)?.movements.filter((m) => m.linkId && ownerIds.has(m.id)).map((m) => m.linkId));
    return new Set([...own, ...doc.movements.filter((m) => m.linkId && links.has(m.linkId)).map((m) => m.id)]);
  }, [doc, own, owner, ownerIds]);
}
