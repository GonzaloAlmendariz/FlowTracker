/* Deshacer como cambio INVERSO, no como foto (E2).
 *
 * Reponer el documento anterior tal cual —con su marca vieja y sin lápidas—
 * choca con la sincronización, que funde registro a registro por fecha: lo
 * creado y deshecho no tenía lápida y volvía desde la nube; lo editado o
 * borrado y deshecho perdía contra la versión remota, más nueva. Aquí se
 * calcula, registro a registro, qué hay que escribir para volver a la foto, y
 * se escribe con la marca de AHORA: la sync lo trata como el cambio más
 * reciente, que es lo que es. */
import { SYNC_ARRAYS, type ProfileDocument, type Versioned } from "../data/model";

export function invertirHacia(actual: ProfileDocument, foto: ProfileDocument, t: number): ProfileDocument {
  const salida = { ...foto } as unknown as Record<string, unknown>;
  for (const clave of SYNC_ARRAYS) {
    const ahora = ((actual as unknown as Record<string, unknown>)[clave] ?? []) as Versioned[];
    const antes = ((foto as unknown as Record<string, unknown>)[clave] ?? []) as Versioned[];
    const deAntes = new Map(antes.map((r) => [r.id, r]));
    const resultado: Versioned[] = [];
    for (const registro of ahora) {
      const previo = deAntes.get(registro.id);
      if (!previo) {
        // Nació después de la foto: deshacer lo borra CON lápida.
        resultado.push(registro.deletedAt != null ? registro : { ...registro, deletedAt: t, updatedAt: t });
      } else if (JSON.stringify(previo) !== JSON.stringify(registro)) {
        // Cambió (o se borró) después de la foto: vuelve como estaba, con marca nueva.
        const { deletedAt: _borrado, ...vivo } = previo;
        resultado.push(previo.deletedAt != null ? { ...previo, updatedAt: t } : { ...vivo, updatedAt: t } as Versioned);
      } else {
        resultado.push(registro);
      }
      deAntes.delete(registro.id);
    }
    // Lo que estaba en la foto y ya no está en absoluto (poda): vuelve con marca nueva.
    for (const previo of deAntes.values()) resultado.push({ ...previo, updatedAt: t });
    salida[clave] = resultado;
  }
  const prefsAhora = actual.preferences;
  const prefsAntes = foto.preferences;
  if (JSON.stringify(prefsAhora) !== JSON.stringify(prefsAntes)) {
    const marcas: Record<string, number> = { ...(prefsAntes.fieldUpdatedAt ?? {}) };
    const a = prefsAhora as unknown as Record<string, unknown>;
    const b = prefsAntes as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (k === "updatedAt" || k === "fieldUpdatedAt") continue;
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) marcas[k] = t;
    }
    salida.preferences = { ...prefsAntes, updatedAt: t, fieldUpdatedAt: marcas };
  }
  salida.meta = { ...foto.meta, updatedAt: t };
  return salida as unknown as ProfileDocument;
}
