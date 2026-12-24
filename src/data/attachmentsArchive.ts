/* Las fotos de los vouchers, en un archivo.
 *
 * Viven sólo en este aparato y no entran en el respaldo ni en la cuenta: al
 * cerrar sesión, al perder el teléfono o al borrar la app se iban sin que
 * hubiera de dónde recuperarlas. Este archivo se abre como cualquier carpeta
 * de fotos y además se puede volver a poner en FlowTracker, porque trae una
 * lista que dice de qué movimiento es cada una. */
import { crearZip, leerZip, type EntradaZip } from "../lib/zip";
import { allAttachments, esAdjuntable, putAttachments, type Attachment } from "./attachments";
import type { ProfileDocument } from "./model";
import { recortar } from "../lib/letras";

const LISTA = "flowtracker-fotos.json";
const ESQUEMA = "flowtracker.voucher-photos";

type Fila = Pick<Attachment, "id" | "profileId" | "movementId" | "name" | "type" | "createdAt" | "copyOf"> & { archivo: string };

const EXTENSION: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/gif": "gif" };
/** Lo que se pudo adjuntar tiene que poder volver, también AVIF, BMP o TIFF. */
const extensionDe = (type: string) => EXTENSION[type] ?? (/^image\/([a-z0-9]{2,5})$/i.exec(type)?.[1].toLowerCase() ?? "jpg");
/** Un nombre de archivo que acepten Windows, macOS y el teléfono. */
const limpio = (texto: string) => recortar(texto.replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ").replace(/\p{Surrogate}/gu, "").replace(/\s+/g, " ").trim(), 40);

export async function archivoDeFotos(documentoDe: (profileId: string) => ProfileDocument | null): Promise<{ archivo: Blob; cuantas: number }> {
  const fotos = await allAttachments();
  const entradas: EntradaZip[] = [];
  const filas: Fila[] = [];
  fotos.forEach((foto, i) => {
    const movimiento = documentoDe(foto.profileId)?.movements.find((m) => m.id === foto.movementId);
    const partes = [movimiento?.date ?? new Date(foto.createdAt).toISOString().slice(0, 10), limpio(movimiento?.note ?? "") || "Voucher", String(i + 1)];
    const archivo = `Fotos/${partes.join(" ")}.${extensionDe(foto.type)}`;
    entradas.push({ nombre: archivo, contenido: foto.blob });
    filas.push({ archivo, id: foto.id, profileId: foto.profileId, movementId: foto.movementId, name: foto.name, type: foto.type, createdAt: foto.createdAt, ...(foto.copyOf ? { copyOf: foto.copyOf } : {}) });
  });
  entradas.push({ nombre: LISTA, contenido: new Blob([JSON.stringify({ schema: ESQUEMA, version: 1, fotos: filas }, null, 2)], { type: "application/json" }) });
  return { archivo: await crearZip(entradas), cuantas: fotos.length };
}

const esTexto = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 300;

/** Vuelve a poner las fotos en este aparato. Las que ya estaban no se repiten:
 *  cada una conserva su identificador. `omitidas`: las que la lista nombra y no
 *  se pudieron poner. */
export async function restaurarFotos(archivo: Blob): Promise<{ puestas: number; omitidas: number }> {
  const entradas = new Map((await leerZip(archivo)).map((e) => [e.nombre, e.contenido]));
  const lista = entradas.get(LISTA);
  let crudo: { schema?: unknown; fotos?: unknown } | null = null;
  try { crudo = lista ? JSON.parse(await lista.text()) : null; } catch { /* se rechaza abajo */ }
  if (crudo?.schema !== ESQUEMA || !Array.isArray(crudo.fotos)) throw new Error("El archivo no contiene fotos de FlowTracker.");
  const filas: Attachment[] = [];
  for (const f of crudo.fotos as Partial<Fila>[]) {
    // Un archivo descargado antes puede traer un emoji cortado en el nombre: el ZIP lo guardó como «�».
    const contenido = esTexto(f?.archivo) ? entradas.get(f.archivo.replace(/\p{Surrogate}/gu, "\ufffd")) : undefined;
    if (!contenido || !esTexto(f.id) || !esTexto(f.profileId) || !esTexto(f.movementId)) continue;
    /* Sólo los tipos que se pueden adjuntar: un archivo armado a mano no mete
       una página que después se abra dentro de la app. */
    const type = typeof f.type === "string" && esAdjuntable(f.type) ? f.type : null;
    if (!type) continue;
    filas.push({ id: f.id, profileId: f.profileId, movementId: f.movementId, name: esTexto(f.name) ? f.name : "voucher", type, size: contenido.size, blob: contenido.slice(0, contenido.size, type), createdAt: typeof f.createdAt === "number" ? f.createdAt : Date.now(), ...(esTexto(f.copyOf) ? { copyOf: f.copyOf } : {}) });
  }
  if (!filas.length) throw new Error("El archivo no contiene fotos de FlowTracker.");
  await putAttachments(filas);
  return { puestas: filas.length, omitidas: crudo.fotos.length - filas.length };
}
