/* El buzón de Atajos desde la app (ADR-0012).
 *
 * Lo que dejaron los atajos del iPhone se trae al abrir la app, al volver a
 * ella y después de cada sincronización de la cuenta. Se muestra en Inicio ›
 * Por revisar y la persona lo anota o lo descarta.
 *
 * El orden al anotar importa y está pensado: primero se valida el gasto aquí,
 * después se borra del buzón y recién entonces se escribe en el libro. Al
 * revés, un fallo de red entre los dos pasos dejaba el gasto anotado y la
 * propuesta todavía en el buzón, y el otro aparato la ofrecía otra vez: un
 * gasto duplicado. Así, lo peor que pasa sin red es que no se anota y se
 * puede volver a intentar.
 */

import { useEffect, useSyncExternalStore } from "react";
import { account } from "./controller";
import { mensajeParaLaPersona } from "./session";
import { store } from "../state/useStore";
import type { ProfileDocument } from "../data/model";
import { categoriasParaElAtajo, gastoDesdeCaptura, type CapturaDelAtajo } from "../data/captures";
import { validateMovement } from "../data/validate";
import { addMonths, todayISO } from "../data/dates";

export interface BuzonSnapshot {
  items: CapturaDelAtajo[];
  /** Ids que están anotándose o descartándose: su fila no acepta otro toque. */
  ocupados: ReadonlySet<string>;
}

const CLAVE_CATEGORIAS = "flowtracker.buzon.categorias";

class BuzonDeAtajos {
  private listeners = new Set<() => void>();
  private snapshot: BuzonSnapshot = { items: [], ocupados: new Set() };
  private enVuelo: Promise<void> | null = null;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): BuzonSnapshot => this.snapshot;

  private emit(next: Partial<BuzonSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }

  private ocupar(id: string, ocupado: boolean): void {
    const ocupados = new Set(this.snapshot.ocupados);
    if (ocupado) ocupados.add(id); else ocupados.delete(id);
    this.emit({ ocupados });
  }

  /** Trae lo pendiente. Sin sesión o sin red no cambia nada: la lista que se
   *  ve sigue siendo la última que se trajo. */
  refresh(): Promise<void> {
    if (!account.hasSession()) {
      if (this.snapshot.items.length) this.emit({ items: [] });
      return Promise.resolve();
    }
    this.enVuelo ??= account.captures()
      .then((items) => this.emit({ items }))
      .catch(() => { /* sin red: queda lo que se veía */ })
      .finally(() => { this.enVuelo = null; });
    return this.enVuelo;
  }

  /** Anota el gasto con lo elegido en la fila. Devuelve un mensaje de error
   *  para la persona, o `null` si quedó anotado. */
  async anotar(doc: ProfileDocument, captura: CapturaDelAtajo, elegido: { pagoKey: string; categoryId: string }): Promise<string | null> {
    const gasto = gastoDesdeCaptura(doc, captura, elegido);
    if ("error" in gasto) return gasto.error;
    const validez = validateMovement(gasto, doc);
    if (!validez.ok) return validez.errors[0] ?? "No se pudo anotar.";
    this.ocupar(captura.id, true);
    try {
      await account.discardCapture(captura.id);
    } catch (causa) {
      this.ocupar(captura.id, false);
      /* Otro aparato ya lo anotó o descartó: se quita de la lista y aquí no
         se escribe nada, o el gasto quedaría dos veces. */
      if ((causa as { code?: string }).code === "capture-gone") {
        this.emit({ items: this.snapshot.items.filter((item) => item.id !== captura.id) });
      }
      return mensajeParaLaPersona(causa, "No se pudo anotar: revisa tu conexión e inténtalo otra vez.");
    }
    this.emit({ items: this.snapshot.items.filter((item) => item.id !== captura.id) });
    this.ocupar(captura.id, false);
    /* El gasto es del perfil que se validó. Si mientras esperaba la red la
       persona cambió de perfil, se vuelve a ése un momento para escribirlo y
       luego al que eligió: escribir en el activo lo dejaba en otro libro. */
    const perfilActivo = store.getSnapshot().document.profileId;
    const cambio = perfilActivo !== doc.profileId;
    if (cambio && !store.switchProfile(doc.profileId)) {
      return `No se pudo anotar porque cambiaste de perfil. Era ${captura.monto}${captura.comercio ? ` en ${captura.comercio}` : ""}: anótalo a mano.`;
    }
    const anotado = store.addMovement(gasto);
    const motivo = store.getSnapshot().notice?.message;
    if (cambio) store.switchProfile(perfilActivo);
    /* Ya salió del buzón: si el libro lo rechazara ahora (no debería, se
       validó arriba contra el mismo documento), se avisa con lo que había. */
    if (!anotado) {
      return `${motivo ?? "No se pudo anotar."} Era ${captura.monto}${captura.comercio ? ` en ${captura.comercio}` : ""}: anótalo a mano.`;
    }
    return null;
  }

  async descartar(captura: CapturaDelAtajo): Promise<string | null> {
    this.ocupar(captura.id, true);
    try {
      await account.discardCapture(captura.id);
      this.emit({ items: this.snapshot.items.filter((item) => item.id !== captura.id) });
      return null;
    } catch (causa) {
      /* Ya no estaba: para descartar, eso es lo mismo que lograrlo. */
      if ((causa as { code?: string }).code === "capture-gone") {
        this.emit({ items: this.snapshot.items.filter((item) => item.id !== captura.id) });
        return null;
      }
      return mensajeParaLaPersona(causa, "No se pudo descartar: revisa tu conexión.");
    } finally {
      this.ocupar(captura.id, false);
    }
  }
}

export const buzon = new BuzonDeAtajos();

/** Las categorías de gasto más usadas en los últimos 120 días, como las del
 *  registro rápido. */
export function categoriasFrecuentes(doc: ProfileDocument): string[] {
  const since = addMonths(todayISO(), -4);
  const counts = new Map<string, number>();
  for (const movement of doc.movements) {
    if (movement.deletedAt != null || movement.kind !== "expense" || movement.date < since || !movement.categoryId) continue;
    counts.set(movement.categoryId, (counts.get(movement.categoryId) ?? 0) + 1);
  }
  return [...counts].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

/** Sube al servidor la lista de un toque del atajo si cambió desde la última
 *  vez. `forzar` tras crear la clave: la lista vive junto a ella. */
export async function subirCategoriasDelAtajo(doc: ProfileDocument, { forzar = false } = {}): Promise<void> {
  if (!account.hasSession()) return;
  const lista = categoriasParaElAtajo(doc, categoriasFrecuentes(doc));
  const texto = JSON.stringify(lista);
  let previa: string | null = null;
  try { previa = localStorage.getItem(CLAVE_CATEGORIAS); } catch { /* sin almacenamiento */ }
  if (!forzar && previa === texto) return;
  await account.setCaptureCategories(lista);
  try { localStorage.setItem(CLAVE_CATEGORIAS, texto); } catch { /* sin almacenamiento */ }
}

/** Inicio: trae el buzón y mantiene al día la lista del atajo. Sólo con un
 *  perfil personal: el gasto de una tarjeta o un Yape es de alguien. */
export function useBuzonDeAtajos(doc: ProfileDocument, personal: boolean): BuzonSnapshot {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const snapshot = useSyncExternalStore(buzon.subscribe, buzon.getSnapshot, buzon.getSnapshot);
  const listo = estado.phase === "ready" && personal;

  useEffect(() => {
    if (!listo) return;
    void buzon.refresh();
    const alVolver = () => { if (document.visibilityState === "visible") void buzon.refresh(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [listo, estado.lastSyncedAt]);

  useEffect(() => {
    if (!listo) return;
    /* Con retardo: no compite con la carga de Inicio y junta los cambios de
       una racha de registros en una sola subida. */
    const t = setTimeout(() => { void subirCategoriasDelAtajo(doc).catch(() => {}); }, 5_000);
    return () => clearTimeout(t);
  }, [listo, doc]);

  return listo ? snapshot : { items: [], ocupados: snapshot.ocupados };
}
