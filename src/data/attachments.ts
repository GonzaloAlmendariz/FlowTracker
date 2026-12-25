/* El voucher de un movimiento: una foto o un PDF guardado SÓLO en este
 * dispositivo.
 *
 * No entra al libro a propósito. El libro viaja por la sincronización y, con
 * cuenta, queda legible en el servidor (ADR-0010): meter fotos de boletas ahí
 * lo inflaría de megas y subiría imágenes que nadie decidió subir. Aquí viven en
 * su propia base de IndexedDB, llaveadas por perfil y movimiento; el movimiento
 * no sabe que tiene voucher, y la pantalla lo pregunta a esta base.
 *
 * Una foto se reduce antes de guardarse (lado mayor de 1600 px, JPEG): una
 * boleta se lee igual y pesa una fracción. */

import Dexie, { type Table } from "dexie";
import type { Movement } from "./model";

export interface Attachment {
  id: string;
  profileId: string;
  movementId: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  createdAt: number;
  /** La foto de la que es copia, si el movimiento pasó a ser otro (fusionado, o de la casa). */
  copyOf?: string;
  /** Los movimientos que ya la recibieron: quitarla de uno no la vuelve a traer. */
  pasoA?: string[];
}

class AttachmentDB extends Dexie {
  attachments!: Table<Attachment, string>;
  constructor() {
    super("flowtracker-attachments");
    this.version(1).stores({ attachments: "id, [profileId+movementId], profileId" });
  }
}

let db: AttachmentDB | null = null;
const open = (): AttachmentDB => (db ??= new AttachmentDB());

/** Tope por archivo después de reducir. Un PDF de un estado de cuenta entra;
 *  un video no es un voucher. */
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 1600;

const listeners = new Set<() => void>();
export const onAttachmentsChange = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const changed = () => listeners.forEach((listener) => listener());

const shrinkImage = async (file: File): Promise<Blob> => {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
};

/** Fotos y PDF. Un SVG no: puede llevar código, y se abre dentro de la app. */
export const esAdjuntable = (type: string): boolean => type === "application/pdf" || (/^image\/[a-z0-9.+-]{1,40}$/i.test(type) && !/svg/i.test(type));

export type AttachResult = { ok: true } | { ok: false; error: string };

export async function addAttachment(profileId: string, movementId: string, file: File): Promise<AttachResult> {
  if (!esAdjuntable(file.type)) {
    return { ok: false, error: "Solo fotos o PDF." };
  }
  const blob = await shrinkImage(file);
  if (blob.size > MAX_ATTACHMENT_BYTES) return { ok: false, error: "El archivo pesa más de 5 MB." };
  try {
    await open().attachments.put({
      id: `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      profileId,
      movementId,
      name: file.name || "voucher",
      type: blob.type || file.type,
      size: blob.size,
      blob,
      createdAt: Date.now()
    });
    changed();
    return { ok: true };
  } catch {
    return { ok: false, error: "Este navegador no permite guardar archivos. Ocurre en las ventanas privadas." };
  }
}

export async function attachmentsOf(profileId: string, movementId: string): Promise<Attachment[]> {
  try {
    return await open().attachments.where("[profileId+movementId]").equals([profileId, movementId]).sortBy("createdAt");
  } catch {
    return [];
  }
}

/** Qué movimientos de un perfil tienen voucher en este dispositivo. */
export async function movementsWithAttachments(profileId: string): Promise<Set<string>> {
  try {
    const rows = await open().attachments.where("profileId").equals(profileId).toArray();
    return new Set(rows.map((row) => row.movementId));
  } catch {
    return new Set();
  }
}

/** Cuántas fotos hay en este aparato, de todos los perfiles. */
export async function countAttachments(): Promise<number> {
  try { return await open().attachments.count(); } catch { return 0; }
}

export async function allAttachments(): Promise<Attachment[]> {
  return open().attachments.orderBy("id").toArray();
}

export async function putAttachments(rows: Attachment[]): Promise<void> {
  await open().attachments.bulkPut(rows);
  changed();
}

/** Retira varias y las devuelve, para que «Deshacer» pueda reponerlas. */
export async function takeOutAttachments(ids: readonly string[]): Promise<Attachment[]> {
  try {
    const rows = (await open().attachments.bulkGet([...ids])).filter((row): row is Attachment => row != null);
    await open().attachments.bulkDelete(rows.map((row) => row.id));
    changed();
    return rows;
  } catch { return []; }
}

/** Las fotos de varios movimientos, también en otro: al fusionar gastos o pasar
 *  uno a la casa. Se copian y no se mudan, para que «Deshacer» devuelva cada
 *  gasto con la suya. Dice si se pudo; si no, las originales siguen donde estaban. */
export async function copyAttachments(profileId: string, from: readonly string[], to: string, except: readonly string[] = []): Promise<boolean> {
  try {
    const { attachments } = open();
    const copied = await attachments.db.transaction("rw", attachments, async () => {
      const rows = (await attachments.where("[profileId+movementId]").anyOf(from.map((id) => [profileId, id])).toArray()).filter((row) => !row.pasoA?.includes(to));
      if (!rows.length) return 0;
      await attachments.bulkPut([
        ...rows.map((row) => ({ ...row, pasoA: [...(row.pasoA ?? []), to] })),
        ...rows.filter((row) => !except.includes(row.id)).map(({ pasoA: _, ...row }) => ({ ...row, id: `${row.id}-${to}`, movementId: to, copyOf: row.copyOf ?? row.id }))
      ]);
      return rows.length;
    });
    if (copied) changed();
    return true;
  } catch { return false; }
}

/** Un gasto fusionado o pasado a la casa en otro aparato llega aquí ya como otro
 *  movimiento, y la foto solo está en éste: se copia al que ocupó su lugar. */
export async function followMovedAttachments(profileId: string, movements: readonly Pick<Movement, "id" | "deletedAt" | "insteadOf">[]): Promise<void> {
  const live = new Set(movements.filter((m) => m.deletedAt == null).map((m) => m.id));
  for (const m of movements) {
    if (!live.has(m.id) || !m.insteadOf?.length) continue;
    const gone = m.insteadOf.filter((id) => !live.has(id));
    if (gone.length) await copyAttachments(profileId, gone, m.id);
  }
}

/** Una sola por foto: la del movimiento que sigue en el libro. Las copias de un
 *  gasto fusionado o deshecho no se cuentan dos veces. */
export function withoutCopies(rows: readonly Attachment[], isLive: (row: Attachment) => boolean): Attachment[] {
  const chosen = new Map<string, Attachment>();
  for (const row of rows) {
    const key = row.copyOf ?? row.id;
    const previous = chosen.get(key);
    if (!previous || (!isLive(previous) && isLive(row))) chosen.set(key, row);
  }
  return rows.filter((row) => chosen.get(row.copyOf ?? row.id) === row);
}
