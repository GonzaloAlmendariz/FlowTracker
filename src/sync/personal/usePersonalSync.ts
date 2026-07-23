import { useEffect, useSyncExternalStore } from "react";
import { personalSync } from "./controller";

export function usePersonalSync() {
  const snapshot = useSyncExternalStore(personalSync.subscribe, personalSync.getSnapshot, personalSync.getSnapshot);
  useEffect(() => {
    void personalSync.init();
  }, []);
  return snapshot;
}
