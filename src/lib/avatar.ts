/* La foto de un espacio, reducida antes de guardarla.
 *
 * Una foto del carrete pesa megas y el registro de perfiles se reescribe en
 * cada cambio de espacio, así que guardarla tal cual llenaría `localStorage` y
 * haría fallar escrituras que no tienen nada que ver con la foto. Aquí se
 * recorta al cuadrado central y se reduce a 360 px (nítido en pantallas 3x) antes de que llegue al
 * store, que además comprueba el tamaño final.
 *
 * Se recorta al centro y no se deforma: una cara estirada para caber en un
 * círculo se ve peor que una cara con los bordes fuera.
 */

const LADO = 360;
const CALIDAD = 0.82;

export const AVATAR_ACCEPT = "image/png,image/jpeg,image/webp,image/heic,image/heif";

/** Reduce y recorta. Devuelve una `data:` URL, o lanza con un motivo decible. */
export async function prepareAvatar(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Elige una imagen.");
  const bitmap = await crearBitmap(file);
  try {
    const lado = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = LADO;
    canvas.height = LADO;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Este navegador no pudo preparar la imagen.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (bitmap.width - lado) / 2, (bitmap.height - lado) / 2, lado, lado, 0, 0, LADO, LADO);
    const url = canvas.toDataURL("image/jpeg", CALIDAD);
    if (!url.startsWith("data:image/")) throw new Error("No se pudo preparar la imagen.");
    return url;
  } finally {
    if ("close" in bitmap) bitmap.close();
  }
}

/** `createImageBitmap` no está en todas partes y con HEIC falla en algunas;
 *  el camino por `<img>` cubre lo que el navegador sepa decodificar. */
async function crearBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file); } catch { /* se intenta por <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Este navegador no pudo leer esa imagen."));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
