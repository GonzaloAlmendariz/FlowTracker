// Qué comentarios de la casa ya vio quien usa ESTE aparato. Es del aparato, no
// del libro: no se sincroniza, porque «ya lo leí» es de cada persona y de cada
// teléfono. Se guarda por casa y por gasto la hora del último comentario visto.

import { useSyncExternalStore } from "react";
import type { MovementComment } from "../data/model";

const KEY = "flowtracker.comentarios-vistos";
type Seen = Record<string, Record<string, number>>;
const listeners = new Set<() => void>();

function read(): Seen {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Seen) : {};
  } catch {
    return {};
  }
}

let current: Seen = read();

export function markCommentsSeen(houseId: string, movementId: string, at: number) {
  if ((current[houseId]?.[movementId] ?? 0) >= at) return;
  current = { ...current, [houseId]: { ...current[houseId], [movementId]: at } };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    /* Sin almacenamiento (modo privado) lo visto vale para esta visita. */
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useCommentsSeen = (): Seen => useSyncExternalStore(subscribe, () => current, () => current);

/** Hay algo nuevo cuando otra persona escribió o cambió un comentario después
 *  de la última vez que este aparato abrió ese gasto. Lo propio nunca es nuevo. */
export const hasUnseen = (comments: readonly MovementComment[], me: string | undefined, seenAt = 0): boolean =>
  comments.some((comment) => comment.authorProfileId !== me && comment.updatedAt > seenAt);

/** Sólo para las pruebas. */
export function resetCommentsSeen() {
  current = {};
  try { globalThis.localStorage?.removeItem(KEY); } catch { /* nada que limpiar */ }
  listeners.forEach((listener) => listener());
}
