// Dependency-free Last-Writer-Wins merge with tombstones (ADR-0002/0003). For a
// single user across their own devices, concurrent edits to the SAME record are rare;
// per-record newest-`updatedAt` wins, deletes are tombstones. The merge is generalized
// across ALL syncable arrays (SYNC_ARRAYS) and its tie-break is DETERMINISTIC and
// COMMUTATIVE — merge(a,b) === merge(b,a) — so two devices converge to the same result
// regardless of who syncs first. (Automerge/Yjs is the documented upgrade path if true
// concurrent multi-user editing is ever approved.)

import { fundirRegistro } from "./camposMarcados";
import { ahora } from "../lib/reloj";
import { repararDocumento } from "./reparar";
import { capturaDelGasto } from "../data/captures";
import { SYNC_ARRAYS, type Movement, type Preferences, type Profile, type ProfileDocument, type Registry, type Versioned } from "../data/model";

// Total order over two versions of the same record: newer updatedAt wins; on a tie a
// delete wins over a live edit; on a further tie the larger JSON serialization wins
// (arbitrary but stable and order-independent).
//
// Exported because the v4 event projection needs the SAME order: an event log replayed
// in a different order on another device must land on the same record, and reproving
// that property for a second comparator would be reproving it badly.
export function better<T extends Versioned>(x: T, y: T): T {
  if (x.updatedAt !== y.updatedAt) return x.updatedAt > y.updatedAt ? x : y;
  const xDel = x.deletedAt != null;
  const yDel = y.deletedAt != null;
  if (xDel !== yDel) return xDel ? x : y;
  return JSON.stringify(x) >= JSON.stringify(y) ? x : y;
}

/** Una lista con dos filas del mismo id, una viva y otra borrada, se queda con la
 *  viva: es la que usan los movimientos. Así quedaba «Para la casa» al registrar,
 *  deshacer y volver a registrar un gasto de la casa con tarjeta, y al juntar con
 *  el otro aparato ganaba la borrada. */
export function sinRepetir<T extends Versioned>(filas: T[]): T[] {
  if (new Set(filas.map((fila) => fila.id)).size === filas.length) return filas;
  const queda = new Map<string, T>();
  for (const fila of filas) {
    const otra = queda.get(fila.id);
    const vivas = [otra, fila].filter((candidata): candidata is T => candidata != null && candidata.deletedAt == null);
    queda.set(fila.id, !otra ? fila : vivas.length === 1 ? vivas[0] : better(otra, fila));
  }
  return [...queda.values()];
}

/** El mismo gasto del atajo confirmado en dos aparatos sin sincronizar: en uno, personal, y
 *  en el otro, de la casa. Llevan el mismo id y son dos altas. Queda la de la casa, que tiene
 *  su otra mitad en ese libro: con la personal, la casa contaba un gasto que nadie había pagado. */
function altaEnLaCasa<T extends Versioned>(x: T, y: T): T | undefined {
  const [a, b] = [x, y] as unknown as Partial<Movement>[];
  if (!capturaDelGasto(x.id) || a.createdAt === b.createdAt || Boolean(a.linkId) === Boolean(b.linkId)) return undefined;
  const deLaCasa = a.linkId ? x : y;
  return deLaCasa.deletedAt == null ? deLaCasa : undefined;
}

/** Los dos valores se escriben igual, con las claves en el mismo orden. */
function identico(x: unknown, y: unknown): boolean {
  if (x === y) return true;
  if (typeof x !== "object" || typeof y !== "object" || !x || !y || Array.isArray(x) !== Array.isArray(y)) return false;
  const [a, b] = [x as Record<string, unknown>, y as Record<string, unknown>];
  const [clavesA, clavesB] = [Object.keys(a), Object.keys(b)];
  return clavesA.length === clavesB.length && clavesA.every((clave, i) => clave === clavesB[i] && identico(a[clave], b[clave]));
}

// Merge two lists of versioned records by id under the total order above — field by field
// when the records say when each field was written (`camposMarcados.ts`). Tombstones
// are retained (never resurrected) so a delete on one device propagates.
// What did not change keeps its identity —the row and the whole list— so the screens do not
// recompute everything when one expense arrives from the other device.
export function mergeById<T extends Versioned>(local: T[], remote: T[]): T[] {
  const winner = new Map<string, T>();
  for (const rec of [...sinRepetir(local), ...sinRepetir(remote)]) {
    const cur = winner.get(rec.id);
    const fundido = cur ? altaEnLaCasa(cur, rec) ?? fundirRegistro(cur, rec, better) : rec;
    winner.set(rec.id, cur && identico(cur, fundido) ? cur : fundido);
  }
  const fundidos = [...winner.values()];
  return fundidos.length === local.length && fundidos.every((rec, i) => rec === local[i]) ? local : fundidos;
}

/** Preferencias que NO viajan: son de este aparato, no del documento.
 *
 *  El tema, la animación y la densidad se leen del documento ACTIVO
 *  (`App.tsx:257-267`). En un libro compartido eso significa que si Rocco pone
 *  tema oscuro en la casa, se lo cambia a Gonzalo — y en un libro personal, que
 *  el teléfono en la oscuridad le impone su tema a la laptop al sol. Cómo se lee
 *  la plata (combinar monedas, cuál mirar) es lo mismo: es una lente, no un
 *  hecho de la casa.
 *
 *  Hoy el documento compartido todavía no se sincroniza entre dos personas, así
 *  que esto es una fuga que aún no ha ocurrido. Se cierra ANTES porque después
 *  sería una migración: el tema de uno ya estaría escrito en el libro del otro. */
const DEVICE_LOCAL_PREFERENCES = ["motion", "compact", "theme", "combinedCurrencyView", "preferredCurrency"] as const;

const estable = (valor: unknown): unknown => {
  if (Array.isArray(valor)) return valor.map(estable);
  if (!valor || typeof valor !== "object") return valor;
  return Object.fromEntries(Object.entries(valor).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, estable(v)]));
};

/** Lo que dos aparatos comparten de un documento, en una forma que no depende
 *  del orden de las filas ni de las claves: sirve para saber si al servidor le
 *  falta algo de lo de aquí. Fuera quedan la marca de guardado y lo que es de
 *  cada aparato (el tema), que nunca coincide entre dos personas. */
export function contenidoCompartido(document: ProfileDocument): string {
  const { meta: _meta, preferences, ...resto } = document;
  const { updatedAt: _u, fieldUpdatedAt: _f, ...prefs } = preferences as unknown as Record<string, unknown>;
  for (const clave of DEVICE_LOCAL_PREFERENCES) delete prefs[clave];
  const colecciones = Object.fromEntries(Object.entries(resto).map(([clave, valor]) => [clave,
    Array.isArray(valor) ? [...valor as { id?: string }[]].sort((a, b) => ((a.id ?? "") < (b.id ?? "") ? -1 : 1)) : valor]));
  return JSON.stringify(estable({ ...colecciones, prefs }));
}

/** El objeto entero gana por `updatedAt` —no hay marca de tiempo por campo— y
 *  luego este aparato recupera lo suyo.
 *
 *  Esto ROMPE a propósito la conmutatividad que promete la cabecera de este
 *  archivo, y sólo en estas claves: el estado compartido tiene que converger,
 *  el estado de cada aparato tiene que NO converger. Que `merge(a,b)` y
 *  `merge(b,a)` difieran en el tema es exactamente lo que se quiere. */
export function mergePreferences(local: Preferences, remote: Preferences): Preferences {
  const mine = local as unknown as Record<string, unknown>;
  const theirs = remote as unknown as Record<string, unknown>;
  /* Cada clave se resuelve por su propia marca; sin marca cae a la del objeto,
     que es el comportamiento que había. Así dos ediciones simultáneas de campos
     DISTINTOS llegan las dos, y el empate se rompe igual que en `better`: por
     la serialización mayor, que es arbitraria pero estable y no depende del
     orden. La colisión real —los dos tocando el MISMO campo— sigue siendo
     último-en-escribir-gana, que es lo que este producto ya decidió. */
  /* El respaldo importa tanto como la marca. Si una clave sin marca cayera a
     `updatedAt`, cualquier escritura en OTRO campo le reclamaría frescura a
     todo lo que este documento nunca tocó, y volvería el defecto entero. Un
     documento que ya trae marcas fue escrito por un build que las pone, así
     que lo que sigue sin marca es que nadie lo tocó: no tiene nada que
     reclamar. Un documento sin ninguna marca viene de un build anterior y cae
     a `updatedAt`, que es el comportamiento que tenía. */
  const stampOf = (preferences: Preferences, key: string): number => {
    const stamp = preferences.fieldUpdatedAt?.[key];
    if (stamp != null) return stamp;
    return preferences.fieldUpdatedAt ? 0 : preferences.updatedAt;
  };

  const merged: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)]);
  keys.delete("updatedAt");
  keys.delete("fieldUpdatedAt");
  for (const key of keys) {
    const a = stampOf(local, key);
    const b = stampOf(remote, key);
    if (a !== b) { merged[key] = a > b ? mine[key] : theirs[key]; continue; }
    /* En un EMPATE, un valor le gana a una ausencia. El desempate por
       serialización es estable y no depende del orden, pero es ciego: con
       `"null" >= "900000"` cierto, un aparato que nunca tocó el presupuesto le
       ganaba al que acababa de ponerlo, y la cifra se perdía sin decir nada.
       Dos aparatos escribiendo campos DISTINTOS en el mismo milisegundo es
       raro y posible, y perder un dato frente a la nada no es «último gana»:
       es borrar. Con los dos definidos, el desempate sigue igual. */
    const mío = mine[key] !== undefined && mine[key] !== null;
    const suyo = theirs[key] !== undefined && theirs[key] !== null;
    if (mío !== suyo) { merged[key] = mío ? mine[key] : theirs[key]; continue; }
    merged[key] = JSON.stringify(mine[key] ?? null) >= JSON.stringify(theirs[key] ?? null) ? mine[key] : theirs[key];
  }

  const fieldUpdatedAt: Record<string, number> = { ...remote.fieldUpdatedAt, ...local.fieldUpdatedAt };
  for (const [key, stamp] of Object.entries(remote.fieldUpdatedAt ?? {})) {
    fieldUpdatedAt[key] = Math.max(stamp, fieldUpdatedAt[key] ?? 0);
  }
  merged.updatedAt = Math.max(local.updatedAt, remote.updatedAt);
  if (Object.keys(fieldUpdatedAt).length > 0) merged.fieldUpdatedAt = fieldUpdatedAt;

  // Asignar `undefined` cuando este aparato no ha elegido nada es lo correcto:
  // lo que no se debe heredar es el valor del otro, y un `undefined` no
  // sobrevive a `JSON.stringify`, que es como el documento viaja y se guarda.
  for (const key of DEVICE_LOCAL_PREFERENCES) merged[key] = mine[key];
  return merged as unknown as Preferences;
}

// Merge two profile documents. Guards: different profiles never merge (local wins);
// a schemaVersion mismatch is NOT blind-merged (that would drop fields the other
// schema doesn't know) — local is kept and the caller migrates first.
/** Cuánto puede adelantarse una marca respecto de este reloj al fundir (Y8). */
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/* Un `updatedAt` del futuro (reloj adelantado, dato corrupto) dejaba el
   registro INMORTAL: nada le ganaba hasta que el reloj de todos alcanzara esa
   fecha. En la frontera se acota a `ahora + tolerancia`, en los DOS lados
   —así la fusión sigue siendo conmutativa— y lo fundido guarda la marca
   acotada, de modo que una edición posterior vuelve a ganar. */
function acotarMarcas<T extends Versioned>(records: T[], tope: number): T[] {
  if (records.every((record) => record.updatedAt <= tope && (record.deletedAt == null || record.deletedAt <= tope))) return records;
  return records.map((record) => {
    if (record.updatedAt <= tope && (record.deletedAt == null || record.deletedAt <= tope)) return record;
    return {
      ...record,
      updatedAt: Math.min(record.updatedAt, tope),
      ...(record.fieldUpdatedAt ? { fieldUpdatedAt: Object.fromEntries(Object.entries(record.fieldUpdatedAt).map(([campo, t]) => [campo, Math.min(t, tope)])) } : {}),
      ...(record.deletedAt != null ? { deletedAt: Math.min(record.deletedAt, tope) } : {})
    };
  });
}

/** `document` con sus marcas acotadas como las deja una fusión hecha a `now`.
 *  Sirve para comparar: contra el original, un reloj adelantado en el otro
 *  aparato parecía un cambio nuevo en cada vuelta, y los dos subían sin parar. */
export function conMarcasAcotadas(document: ProfileDocument, now: number): ProfileDocument {
  const salida = { ...document } as unknown as Record<string, unknown>;
  for (const key of SYNC_ARRAYS) if (document[key]) salida[key] = acotarMarcas(document[key] as Versioned[], now + MAX_CLOCK_SKEW_MS);
  return salida as unknown as ProfileDocument;
}

export function mergeDocuments(local: ProfileDocument, remote: ProfileDocument, now: number = ahora()): ProfileDocument {
  if (local.profileId !== remote.profileId) return local;
  if (remote.meta.schemaVersion !== local.meta.schemaVersion) return local;

  const tope = now + MAX_CLOCK_SKEW_MS;
  const merged: ProfileDocument = { ...local };
  const mergedArrays = merged as unknown as Record<string, unknown>;
  for (const key of SYNC_ARRAYS) {
    // `?? []`: una clave de SYNC_ARRAYS puede faltar en un documento que viene
    // de otro dispositivo con una versión anterior de la app. Sin esto la fusión
    // entera muere con «local is not iterable» y el sync se para en seco.
    mergedArrays[key] = mergeById(
      acotarMarcas((local[key] ?? []) as Versioned[], tope),
      acotarMarcas((remote[key] ?? []) as Versioned[], tope)
    );
  }
  const preferences = mergePreferences(local.preferences, remote.preferences);
  /* Dos registros que cada uno por su lado estaban bien pueden no estarlo
     juntos: dos cajas, dos acuerdos de la misma persona, un fijo cuya categoría
     borró el otro. Se arregla aquí, igual en los dos aparatos. */
  return repararDocumento({
    ...merged,
    preferences,
    meta: { updatedAt: Math.max(local.meta.updatedAt, remote.meta.updatedAt), schemaVersion: local.meta.schemaVersion }
  });
}

// Drop tombstones older than `ttlMs` to keep documents from growing forever. Safe only
// once every device has seen the delete; the generous default trades space for safety.
// (A "seen-by-all" watermark prune is the documented follow-on — see ADR-0002 §sync.)
export function pruneTombstones(doc: ProfileDocument, now: number, ttlMs = 1000 * 60 * 60 * 24 * 90): ProfileDocument {
  const fresh = <T extends Versioned>(r: T) => r.deletedAt == null || now - r.deletedAt < ttlMs;
  const pruned: ProfileDocument = { ...doc };
  const prunedArrays = pruned as unknown as Record<string, unknown>;
  for (const key of SYNC_ARRAYS) {
    prunedArrays[key] = ((doc[key] ?? []) as Versioned[]).filter(fresh);
  }
  return pruned;
}

/** Funde el REGISTRO de perfiles, que hasta ahora no se fundía nunca.
 *
 *  Los documentos se funden campo a campo desde ADR-0003, pero el registro
 *  —donde vive el NOMBRE de cada espacio y su foto— se reemplazaba entero por
 *  el de la cuenta. Consecuencia real, y la reportó Gonzalo: renombró su
 *  perfil a «Gonzalo», volvió a entrar y se llamaba «Personal» otra vez. Un
 *  `Profile` tiene `updatedAt` desde siempre; sólo faltaba usarlo.
 *
 *  La regla para los perfiles que sólo existen de un lado no es simétrica, y
 *  tiene que serlo así:
 *
 *  - Los que sólo están en la cuenta entran: es un aparato estrenado bajando
 *    lo suyo.
 *  - Los que sólo están en este aparato entran **únicamente si este aparato
 *    ya pertenece a la cuenta**, y eso se sabe sin guardar nada nuevo: si
 *    comparten aunque sea un perfil, ya han sincronizado antes. Sin esa
 *    condición, cada navegador nuevo sumaría a la cuenta el perfil vacío que
 *    se siembra al arrancar, y la lista de espacios crecería con basura.
 *  - Con la cuenta todavía vacía —alguien que se registra con datos ya en su
 *    navegador— no hay nada que fundir y lo local se conserva entero.
 *
 *  El perfil ACTIVO es una elección de este aparato, no de la cuenta: se
 *  respeta si sobrevive a la fusión. Si no sobrevive (navegador estrenado,
 *  cuyo perfil sembrado no es de la cuenta) manda el de la cuenta, porque si
 *  no se quedaría mirando un espacio vacío con sus datos detrás.
 */
/** `conRegistros` dice si un perfil tiene algo registrado en este aparato o en la
 *  cuenta: uno así no se da por eliminado, aunque otro aparato lo viera vacío. */
export function mergeRegistries(local: Registry, remote: Registry, conRegistros: (id: string) => boolean = () => false): Registry {
  const eliminados = [...new Set([...(local.removedProfileIds ?? []), ...(remote.removedProfileIds ?? [])])].filter((id) => !conRegistros(id)).sort();
  const conocidos = new Set(remote.profiles.map((profile) => profile.id));
  const mismoAparato = local.profiles.some((profile) => conocidos.has(profile.id));
  const cuentaVacia = remote.profiles.length === 0;

  const porId = new Map<string, Profile>();
  for (const profile of local.profiles) {
    if (conocidos.has(profile.id) || mismoAparato || cuentaVacia) porId.set(profile.id, profile);
  }
  for (const profile of remote.profiles) {
    const mio = porId.get(profile.id);
    if (!mio || (profile.updatedAt ?? 0) > (mio.updatedAt ?? 0)) porId.set(profile.id, profile);
  }

  const profiles = [...porId.values()].filter((profile) => !eliminados.includes(profile.id));
  const esta = (id?: string) => profiles.some((profile) => profile.id === id);
  const sobrevive = esta(local.activeProfileId);
  return {
    schemaVersion: local.schemaVersion,
    activeProfileId: sobrevive ? local.activeProfileId : esta(remote.activeProfileId) ? remote.activeProfileId : profiles[0]?.id ?? remote.activeProfileId,
    profiles,
    ...(eliminados.length ? { removedProfileIds: eliminados } : {}),
    // Quién es el dueño lo decide este aparato; si no lo sabe, lo que diga la cuenta.
    ...(local.ownerProfileId ?? remote.ownerProfileId ? { ownerProfileId: local.ownerProfileId ?? remote.ownerProfileId } : {})
  };
}
