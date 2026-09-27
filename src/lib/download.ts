/* Bajar un archivo generado en el aparato (U8.3).
 *
 * La URL del archivo se revocaba justo después de `click()`. En Safari y
 * Firefox la descarga arranca después del clic, y con la URL ya revocada podía
 * no bajar nada —también el respaldo de emergencia, cuando más importa—. Se
 * revoca un rato después; hasta entonces el archivo sólo ocupa memoria. */
const ESPERA_REVOCAR_MS = 30_000;

export function descargarArchivo(contenido: BlobPart, nombre: string, tipo: string): void {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), ESPERA_REVOCAR_MS);
}
