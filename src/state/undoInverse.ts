/* Deshacer como cambio INVERSO, no como foto (E2).
 *
 * Reponer el documento anterior tal cual —con su marca vieja y sin lápidas—
 * choca con la sincronización, que funde registro a registro por fecha: lo
 * creado y deshecho no tenía lápida y volvía desde la nube; lo editado o
 * borrado y deshecho perdía contra la versión remota, más nueva. Aquí se
 * calcula, registro a registro, qué hay que escribir para volver a la foto, y
 * se escribe con la marca de AHORA: la sync lo trata como el cambio más
 * reciente, que es lo que es. */
import { traerCambios } from "../sync/camposMarcados";
import { sinRepetir } from "../sync/merge";
import { SYNC_ARRAYS, type ProfileDocument, type Versioned } from "../data/model";

export function invertirHacia(actual: ProfileDocument, foto: ProfileDocument, t: number): ProfileDocument {
  const salida = { ...foto } as unknown as Record<string, unknown>;
  for (const clave of SYNC_ARRAYS) {
    const ahora = sinRepetir(((actual as unknown as Record<string, unknown>)[clave] ?? []) as Versioned[]);
    const antes = sinRepetir(((foto as unknown as Record<string, unknown>)[clave] ?? []) as Versioned[]);
    const deAntes = new Map(antes.map((r) => [r.id, r]));
    const resultado: Versioned[] = [];
    for (const registro of ahora) {
      const previo = deAntes.get(registro.id);
      if (!previo) {
        // Nació después de la foto: deshacer lo borra CON lápida. Sin `bornAt`: deshacer
        // lo que anoté aquí no alcanza a la copia que otro aparato anotó por su cuenta.
        const { bornAt: _copias, ...propio } = registro;
        resultado.push(registro.deletedAt != null ? registro : { ...propio, deletedAt: t, updatedAt: t });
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
    const marcas: Record<string, number> = { ...(prefsAntes.fieldUpdatedAt ?? {}), ...(prefsAhora.fieldUpdatedAt ?? {}) };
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

/** Una foto del deshacer, con lo que la sincronización trajo entre `antes` y
 *  `despues`. Sin esto, volver a la foto borraba lo que la otra persona había
 *  registrado mientras tanto: para la foto, eso «nació después». */
export function absorberCambios(foto: ProfileDocument, antes: ProfileDocument, despues: ProfileDocument): ProfileDocument {
  const salida = { ...foto } as unknown as Record<string, unknown>;
  for (const clave of SYNC_ARRAYS) {
    const previos = new Map(((antes[clave] ?? []) as Versioned[]).map((r) => [r.id, r]));
    const llegados = new Map(((despues[clave] ?? []) as Versioned[])
      .filter((r) => { const previo = previos.get(r.id); return previo !== r && JSON.stringify(previo) !== JSON.stringify(r); })
      .map((r) => [r.id, r]));
    if (!llegados.size) continue;
    const enFoto = (foto[clave] ?? []) as Versioned[];
    /* De un registro que ya estaba entra sólo lo que cambió: si él corrige el
       monto y ella la categoría, deshacer su monto respeta la categoría. Uno
       que aquí ya existía y la foto no tiene lo creó este aparato después de
       la foto: no se agrega, o deshacer dejaría de quitarlo. */
    salida[clave] = [
      ...enFoto.map((r) => { const nuevo = llegados.get(r.id); return nuevo ? traerCambios(r, previos.get(r.id), nuevo) : r; }),
      ...[...llegados.values()].filter((r) => !previos.has(r.id))
    ];
  }
  const a = antes.preferences as unknown as Record<string, unknown>;
  const b = despues.preferences as unknown as Record<string, unknown>;
  const cambiadas = Object.keys(b).filter((k) => k !== "updatedAt" && k !== "fieldUpdatedAt" && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (cambiadas.length) salida.preferences = { ...foto.preferences, ...Object.fromEntries(cambiadas.map((k) => [k, b[k]])) };
  return salida as unknown as ProfileDocument;
}

/** Volver a una copia de antes del ingreso de alguien no cambia desde cuándo
 *  participa: sin su fecha se le repartiría todo lo anterior. */
export function conservarIngresos(actual: ProfileDocument, foto: ProfileDocument): ProfileDocument {
  const ingresos = (actual.householdAgreements ?? []).filter((row) => row.deletedAt == null && row.joinedOn);
  if (ingresos.length === 0) return foto;
  const filas = foto.householdAgreements ?? [];
  return { ...foto, householdAgreements: [
    ...filas.map((row) => {
      const suyo = row.deletedAt == null ? ingresos.find((entry) => entry.profileId === row.profileId) : undefined;
      return suyo ? { ...row, joinedOn: suyo.joinedOn, joinedAt: suyo.joinedAt } : row;
    }),
    ...ingresos.filter((suyo) => !filas.some((row) => row.deletedAt == null && row.profileId === suyo.profileId))
      .map(({ id, profileId, joinedOn, joinedAt, updatedAt }) => ({ id, profileId, joinedOn, joinedAt, updatedAt }))
  ] };
}
