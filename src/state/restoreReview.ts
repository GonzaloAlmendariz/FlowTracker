/* Lo que trae un respaldo de todos los perfiles, perfil por perfil, comparado con
 * lo que hay ahora. Se lee antes de reemplazar nada. */
import type { ProfileDocument, Registry } from "../data/model";
import { backfillDocument } from "../data/migrate";
import { deviceOwnerId, housemateIds } from "../data/ownership";
import { dayChanges, sinCambios } from "./dayChanges";
import type { RestorePlan } from "./store";

export interface RestoreRow { id: string; name: string; value: string; detail: string; /** Cambia la casa, y con ella lo que ven los demás. */ changesHouse?: boolean }

const movimientos = (n: number) => (n === 1 ? "1 movimiento" : `${n.toLocaleString("es-PE")} movimientos`);
const vivos = (doc: ProfileDocument) => doc.movements.filter((m) => m.deletedAt == null).length;

const IGUAL = "Igual que ahora";
const comparado = (antes: ProfileDocument, ahora: ProfileDocument | undefined): string => {
  if (!ahora) return "No está en este aparato";
  /* Los dos completados igual: lo que la app agrega sola a un libro viejo no es un cambio. */
  const cambios = dayChanges(backfillDocument(ahora, 0), backfillDocument(antes, 0));
  if (sinCambios(cambios)) return IGUAL;
  const vuelven = cambios.vuelven.length;
  const seQuitan = cambios.seQuitan.length;
  if (vuelven && seQuitan) return `${vuelven === 1 ? "Vuelve 1" : `Vuelven ${vuelven}`} y ${seQuitan === 1 ? "se quita 1" : `se quitan ${seQuitan}`}`;
  if (vuelven) return `${vuelven} más que ahora`;
  if (seQuitan) return `${seQuitan} menos que ahora`;
  return cambios.cambian.length ? `${cambios.cambian.length} con otros datos` : "Con otros ajustes";
};

export function restoreReview(plan: RestorePlan, registry: Registry, documentOf: (id: string) => ProfileDocument | undefined): RestoreRow[] {
  const traidos = new Map(plan.documents.map((document) => [document.profileId, document]));
  const enArchivo = plan.backup.registry.profiles;
  const casaDe = (id: string) => enArchivo.find((p) => p.kind === "shared" && p.linkedProfileIds?.includes(id))?.name;
  const filas = enArchivo.map((profile): RestoreRow & { integrante: boolean } => {
    const document = traidos.get(profile.id);
    if (document) {
      const detail = comparado(plan.backup.profiles[profile.id] ?? document, documentOf(profile.id));
      return { id: profile.id, name: profile.name, value: movimientos(vivos(document)), detail, integrante: false, ...(profile.kind === "shared" && detail !== IGUAL ? { changesHouse: true } : {}) };
    }
    const casa = casaDe(profile.id);
    return { id: profile.id, name: profile.name, value: casa ? `Integrante de ${casa}` : "Integrante", detail: "Sus datos están en su aparato", integrante: true };
  });
  /* Restaurar reemplaza también la lista de perfiles: el que se creó después deja de
     estar, y eso se dice con lo que tiene dentro. */
  const ids = new Set(enArchivo.map((p) => p.id));
  const fuera = registry.profiles.filter((p) => !ids.has(p.id) && !p.remote).flatMap((profile): RestoreRow[] => {
    const document = documentOf(profile.id);
    return document ? [{ id: profile.id, name: profile.name, value: "No está en el respaldo", detail: `Se quita con ${movimientos(vivos(document))}` }] : [];
  });
  return [...filas.filter((f) => !f.integrante), ...fuera, ...filas.filter((f) => f.integrante)].map(({ integrante: _, ...fila }: RestoreRow & { integrante?: boolean }) => fila);
}

/** De quién es el respaldo, si es de otra persona: quien usa este aparato no está en él
 *  con sus propios datos. Con el perfil de aquí sin movimientos no hay nada que
 *  confundir: es la forma de llevar un respaldo a una cuenta o a un aparato nuevos. */
export function respaldoAjeno(plan: RestorePlan, registry: Registry, documentOf: (id: string) => ProfileDocument | undefined): { de: string; aqui: string } | null {
  const archivo = plan.backup.registry;
  const mio = registry.profiles.find((p) => p.id === deviceOwnerId(registry));
  const suyo = archivo.profiles.find((p) => p.id === deviceOwnerId(archivo));
  if (!mio || !suyo || mio.id === suyo.id) return null;
  const propio = archivo.profiles.some((p) => p.id === mio.id && !p.remote) && !housemateIds(archivo).has(mio.id);
  const documento = documentOf(mio.id);
  if (propio || !documento || !vivos(documento)) return null;
  return { de: suyo.name.trim() || "otra persona", aqui: mio.name.trim() || "este aparato" };
}
