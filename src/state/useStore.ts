// Single app-wide store instance, consumed via React 19's useSyncExternalStore.
// The store persists through the repository and notifies other tabs; components
// just read the snapshot and call intents.

import { useSyncExternalStore } from "react";
import { FlowStore } from "./store";

export const store = new FlowStore();

export const useStore = () => useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
