/* Un voucher y el movimiento al que pertenece: con qué nombre, color y monto se
 * enseña. Lo comparten la galería de Ajustes, el detalle del movimiento y el
 * visor, para que el mismo papel se vea igual en los tres. */
import { useEffect, useState } from "react";
import type { Attachment } from "../data/attachments";
import { attachmentsOf, onAttachmentsChange } from "../data/attachments";
import { dayMonthMaybeYear, monthLabelLong } from "../data/format";
import { formatMoney } from "../data/money";
import { movementCurrency } from "../data/selectors";
import { peruDateOf } from "../data/dates";
import { fechaLarga } from "../lib/cuando";
import { store } from "../state/useStore";
import { subcategoryColor } from "../visual-kit/categoryVisual";

export interface DatosVoucher {
  titulo: string;
  fecha?: string;
  /** «2026-12»: con qué mes se agrupa. */
  mes?: string;
  monto?: string;
  categoria?: string;
  emoji?: string;
  color?: string;
}

/** Lo que el visor necesita: un archivo guardado o uno que espera a guardarse. */
export interface Voucher { id: string; name: string; type: string; blob: Blob; datos: DatosVoucher }

/** Dónde vive el voucher de un movimiento. El de un gasto de la casa que pagó
 *  una persona se guarda con la salida de su libro, también si se abre desde la
 *  casa: así es uno solo y se ve desde los dos. */
export function sitioDelVoucher(profileId: string, movementId: string): { profileId: string; movementId: string } {
  const linkId = store.documentOf(profileId)?.movements.find((m) => m.id === movementId)?.linkId;
  const { profiles } = store.getSnapshot().registry;
  if (linkId && profiles.find((p) => p.id === profileId)?.kind === "shared") {
    for (const perfil of profiles) {
      if (perfil.kind !== "personal") continue;
      const pierna = store.documentOf(perfil.id)?.movements.find((m) => m.linkId === linkId && m.deletedAt == null);
      if (pierna) return { profileId: perfil.id, movementId: pierna.id };
    }
  }
  return { profileId, movementId };
}

/** ¿El movimiento de esta foto sigue en el libro? */
export const sigueEnElLibro = (foto: Attachment): boolean =>
  Boolean(store.documentOf(foto.profileId)?.movements.some((m) => m.id === foto.movementId && m.deletedAt == null));

/** Si el movimiento ya se borró, queda la fecha en que se guardó la foto. */
export function datosDe(foto: Attachment): DatosVoucher {
  const doc = store.documentOf(foto.profileId);
  const mov = doc?.movements.find((m) => m.id === foto.movementId && m.deletedAt == null);
  // Los documentos de un préstamo o acuerdo se guardan con su id.
  const prestamo = doc?.loans?.find((loan) => loan.id === foto.movementId)?.name;
  if (!doc || !mov) return { titulo: prestamo ?? "Voucher", fecha: fechaLarga(foto.createdAt), mes: peruDateOf(foto.createdAt).slice(0, 7) };
  const categoria = "categoryId" in mov ? doc.categories.find((c) => c.id === mov.categoryId) : undefined;
  const moneda = movementCurrency(doc, mov) ?? doc.preferences.preferredCurrency ?? "PEN";
  return {
    titulo: mov.note?.trim() || categoria?.name || ("forHousehold" in mov && mov.forHousehold?.categoryLabel) || "Voucher",
    fecha: dayMonthMaybeYear(mov.date),
    mes: mov.date.slice(0, 7),
    monto: formatMoney(mov.amountMinor, moneda),
    categoria: categoria?.name,
    emoji: categoria?.emoji,
    color: categoria ? subcategoryColor(categoria, doc.categoryGroups) : undefined
  };
}

export const comoVoucher = (foto: Attachment): Voucher => ({ id: foto.id, name: foto.name, type: foto.type, blob: foto.blob, datos: datosDe(foto) });

const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Los vouchers por mes, en el orden en que vienen dentro de cada uno. */
export function porMes(vouchers: readonly Voucher[]): { mes: string; titulo: string; vouchers: Voucher[] }[] {
  const meses = new Map<string, Voucher[]>();
  for (const v of vouchers) { const mes = v.datos.mes ?? ""; meses.set(mes, [...(meses.get(mes) ?? []), v]); }
  return [...meses].sort(([a], [b]) => b.localeCompare(a)).map(([mes, lista]) => ({ mes, titulo: mes ? conMayuscula(monthLabelLong(mes)) : "Sin fecha", vouchers: lista }));
}

/** Los vouchers de un movimiento, al día mientras se añaden o se quitan. */
export function useVouchersDe(profileId: string | undefined, movementId: string | undefined): Attachment[] {
  const [guardados, setGuardados] = useState<{ de?: string; filas: Attachment[] }>({ filas: [] });
  useEffect(() => {
    if (!profileId || !movementId) { setGuardados({ filas: [] }); return; }
    let vivo = true;
    const leer = () => { void attachmentsOf(profileId, movementId).then((filas) => { if (vivo) setGuardados({ de: movementId, filas }); }); };
    leer();
    const soltar = onAttachmentsChange(leer);
    return () => { vivo = false; soltar(); };
  }, [profileId, movementId]);
  /* Al pasar de un movimiento a otro no se enseña ni un cuadro el del anterior. */
  return guardados.de === movementId ? guardados.filas : [];
}
