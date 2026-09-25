/* Qué movimientos tienen voucher en ESTE dispositivo. El voucher vive en
   IndexedDB, fuera del libro (`data/attachments`); este hook sólo escucha. */

import { useEffect, useState } from "react";
import { movementsWithAttachments, onAttachmentsChange } from "../data/attachments";

export function useAttachedIds(profileId: string): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    let alive = true;
    const load = () => { void movementsWithAttachments(profileId).then((next) => { if (alive) setIds(next); }); };
    load();
    const off = onAttachmentsChange(load);
    return () => { alive = false; off(); };
  }, [profileId]);
  return ids;
}
