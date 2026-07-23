/// <reference types="vite/client" />

declare const __FLOWTRACKER_IDENTITY_VERSION__: string;
declare const __FLOWTRACKER_IDENTITY_HASH__: string;
declare const __FLOWTRACKER_SYNC_ORIGIN__: string;

interface Window {
  flowTrackerDesktop?: Readonly<{
    isElectron: boolean;
    platform: string;
    provisionPersonalSync: (request: {
      relayUrl: string;
      workspace: {
        workspaceId: string;
        readTokenHash: string;
        writeTokenHash: string;
        adminTokenHash: string;
        currentKeyVersion: number;
      };
    }) => Promise<
      | { ok: true; status: number }
      | { ok: false; status: number; code: string; message: string }
    >;
  }>;
}
