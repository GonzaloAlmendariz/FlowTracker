import { capabilityHashes, type RelayCapabilities, type RelayCapabilityHashes } from "./capabilities";
import type { EncryptedWorkspaceEvent } from "./model";
import type { PullResult, PushResult, SyncTransport } from "./transport";

export class RelayHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

type FetchLike = typeof fetch;

export class CloudflareD1Transport implements SyncTransport {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private capabilities: RelayCapabilities,
    private readonly fetchImpl: FetchLike = globalThis.fetch.bind(globalThis)
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private workspacePath(suffix = ""): string {
    return `${this.baseUrl}/api/sync/v1/workspaces/${encodeURIComponent(this.capabilities.workspaceId)}${suffix}`;
  }

  private async request<T>(url: string, init: RequestInit, token?: string, acceptedErrorStatuses: number[] = []): Promise<T> {
    const response = await this.fetchImpl(url, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers
      },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    if (!response.ok && !acceptedErrorStatuses.includes(response.status)) {
      let code = "relay-request-failed";
      let message = `El servidor respondió ${response.status}.`;
      try {
        const body = await response.json() as { error?: { code?: string; message?: string } };
        code = body.error?.code ?? code;
        message = body.error?.message ?? message;
      } catch {
        // Do not include opaque response bodies in errors or telemetry.
      }
      throw new RelayHttpError(response.status, code, message);
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  provision(hashes: RelayCapabilityHashes, provisioningSecret: string): Promise<{ capabilityEpoch: number; currentKeyVersion: number }> {
    return this.request(`${this.baseUrl}/api/sync/v1/workspaces`, {
      method: "POST",
      headers: { "X-FlowTracker-Provisioning": provisioningSecret },
      body: JSON.stringify(hashes)
    });
  }

  push(events: EncryptedWorkspaceEvent[]): Promise<PushResult> {
    if (events.some((event) => event.workspaceId !== this.capabilities.workspaceId)) {
      return Promise.reject(new Error("No se pueden mezclar espacios en un envío."));
    }
    const publicEvents = events.map(({ workspaceId: _workspaceId, ...event }) => event);
    return this.request(this.workspacePath("/events"), {
      method: "POST",
      body: JSON.stringify({ events: publicEvents })
    }, this.capabilities.writeToken, [409]);
  }

  async pull(after: number, limit = 100): Promise<PullResult> {
    const query = new URLSearchParams({ after: String(after), limit: String(limit) });
    const result = await this.request<Omit<PullResult, "events"> & { events: Array<Omit<PullResult["events"][number], "workspaceId">> }>(
      `${this.workspacePath("/events")}?${query}`,
      { method: "GET" },
      this.capabilities.readToken
    );
    return {
      ...result,
      events: result.events.map((event) => ({ ...event, workspaceId: this.capabilities.workspaceId }))
    };
  }

  acknowledge(deviceId: string, cursor: number): Promise<void> {
    return this.request(this.workspacePath("/acks"), {
      method: "POST",
      body: JSON.stringify({ deviceId, cursor })
    }, this.capabilities.readToken);
  }

  /** Deja (o reemplaza) la bóveda de recuperación del espacio (Y6). */
  depositRecoveryVault(lookupId: string, vault: string): Promise<void> {
    return this.request(this.workspacePath("/recovery"), {
      method: "POST",
      body: JSON.stringify({ lookupId, vault })
    }, this.capabilities.adminToken);
  }

  async rotate(next: RelayCapabilities): Promise<{ capabilityEpoch: number; currentKeyVersion: number }> {
    if (next.workspaceId !== this.capabilities.workspaceId || next.capabilityEpoch !== this.capabilities.capabilityEpoch + 1) {
      throw new Error("La rotación de permisos no es contigua.");
    }
    const hashes = await capabilityHashes(next);
    const result = await this.request<{ capabilityEpoch: number; currentKeyVersion: number }>(
      this.workspacePath("/capabilities/rotate"),
      {
        method: "POST",
        body: JSON.stringify({
          expectedEpoch: this.capabilities.capabilityEpoch,
          currentKeyVersion: next.currentKeyVersion,
          readTokenHash: hashes.readTokenHash,
          writeTokenHash: hashes.writeTokenHash,
          adminTokenHash: hashes.adminTokenHash
        })
      },
      this.capabilities.adminToken
    );
    this.capabilities = next;
    return result;
  }

  deleteRemote(): Promise<void> {
    return this.request(this.workspacePath(), { method: "DELETE" }, this.capabilities.adminToken);
  }
}

/** Pide la bóveda de recuperación por su `lookupId` (derivado del código):
    no lleva capability, porque el aparato que la pide no tiene ninguna (Y6). */
export async function fetchRecoveryVault(
  baseUrl: string,
  lookupId: string,
  fetchImpl: FetchLike = globalThis.fetch.bind(globalThis)
): Promise<{ workspaceId: string; vault: string } | null> {
  const response = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/api/sync/v1/recovery/${encodeURIComponent(lookupId)}`, {
    method: "GET", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer"
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new RelayHttpError(response.status, "relay-request-failed", `El servidor respondió ${response.status}.`);
  return response.json() as Promise<{ workspaceId: string; vault: string }>;
}
