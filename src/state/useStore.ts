// Single app-wide store instance, consumed via React 19's useSyncExternalStore.
// The store persists through the repository and notifies other tabs; components
// just read the snapshot and call intents.

import { useSyncExternalStore } from "react";
import { FlowStore } from "./store";
import { DurableLocalAdapter } from "../data/dexie";
import { conMovimiento } from "../lib/movimiento";

// localStorage (sync source of truth) mirrored to a durable Dexie/IndexedDB store.
export const store = new FlowStore(new DurableLocalAdapter());
store.alCambiarAqui = conMovimiento;

/** Por qué no se guardó lo último, para decirlo donde se está mirando: el aviso
 *  general sale en la página, y dentro de una hoja queda detrás y no se ve. */
export const motivoDelRechazo = (porDefecto: string): string => {
  const motivo = store.getSnapshot().notice?.message ?? porDefecto;
  store.clearNotice();
  return motivo;
};

export const useStore = () => useSyncExternalStore(store.subscribeScreen, store.getSnapshot, store.getSnapshot);
