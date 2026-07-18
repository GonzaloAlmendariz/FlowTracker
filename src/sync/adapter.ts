// Sync transport seam (ADR-0002). The UI never knows which transport is active.
// pull() returns a remote document to merge; push() writes the merged local doc.

import type { ProfileDocument } from "../data/model";

export type SyncCapability = "filesystem" | "manual";

export interface SyncAdapter {
  readonly kind: SyncCapability;
  readonly label: string;
  isAvailable(): boolean;
  pull(): Promise<ProfileDocument | null>;
  push(doc: ProfileDocument): Promise<void>;
}

// Feature-detect the File System Access API (Chromium). Elsewhere (Firefox,
// Safari) we degrade to the manual encrypted export/import path.
export const supportsFileSystemAccess = (): boolean =>
  typeof window !== "undefined" && "showSaveFilePicker" in window && "showOpenFilePicker" in window;
