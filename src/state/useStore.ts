// Single app-wide store instance, consumed via React 19's useSyncExternalStore.
// The store persists through the repository and notifies other tabs; components
// just read the snapshot and call intents.

import { useSyncExternalStore } from "react";
import { FlowStore } from "./store";
import { DurableLocalAdapter } from "../data/dexie";

// localStorage (sync source of truth) mirrored to a durable Dexie/IndexedDB store.
export const store = new FlowStore(new DurableLocalAdapter());

export const useStore = () => useSyncExternalStore(store.subscribeScreen, store.getSnapshot, store.getSnapshot);
