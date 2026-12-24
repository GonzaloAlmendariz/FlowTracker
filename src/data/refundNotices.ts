/* Aviso de devolución (Gonzalo, 2026-12-24): quien recibió un reembolso de un
 * contacto se lo avisa, y el contacto lo acepta indicando de qué cuenta salió.
 *
 * El aviso viaja en el libro de la casa, el único que los dos leen. Lleva el
 * gasto, el monto y la fecha; nunca una cuenta ni una tarjeta (ADR-0014). */
import { compareISO } from "./dates";
import type { ProfileDocument, RefundNotice } from "./model";

const vivos = (house: ProfileDocument): RefundNotice[] => (house.refundNotices ?? []).filter((notice) => notice.deletedAt == null)
  .sort((a, b) => compareISO(b.date, a.date) || b.createdAt - a.createdAt);

/** En qué va el aviso, como lo lee quien lo envió. */
export const refundNoticeState = (notice: RefundNotice): string => notice.answer === "aceptado" ? "Aceptado" : notice.answer === "rechazado" ? "Rechazado" : "Por aceptar";

/** Las que esperan respuesta de esta persona. */
export const refundNoticesFor = (house: ProfileDocument, profileId: string): RefundNotice[] =>
  vivos(house).filter((notice) => notice.toProfileId === profileId && !notice.answer);

/** Las que esta persona envió y el contacto rechazó, hasta que la cierre. */
export const rejectedRefundNotices = (house: ProfileDocument, profileId: string): RefundNotice[] =>
  vivos(house).filter((notice) => notice.fromProfileId === profileId && notice.answer === "rechazado" && !notice.closedAt);
