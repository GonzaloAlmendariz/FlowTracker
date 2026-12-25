// Qué salidas de la casa ya vio quien usa ESTE aparato. Es del aparato, no del
// libro: no se sincroniza. Si la persona vuelve y sale otra vez, se avisa de nuevo.

import { useSyncExternalStore } from "react";

const KEY = "flowtracker.salidas-vistas";
const listeners = new Set<() => void>();

const read = (): readonly string[] => {
  try {
    const parsed: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
};

let current = read();

const write = (next: readonly string[]) => {
  current = next;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* Sin almacenamiento (modo privado) lo visto vale para esta visita. */
  }
  listeners.forEach((listener) => listener());
};

export const markDepartureSeen = (key: string) => { if (!current.includes(key)) write([...current, key]); };

/** Olvida las salidas de quienes volvieron. */
export const keepDepartures = (keys: readonly string[]) => {
  const next = current.filter((key) => keys.includes(key));
  if (next.length !== current.length) write(next);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useDeparturesSeen = () => useSyncExternalStore(subscribe, () => current, () => current);
