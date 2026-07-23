import { describe, expect, it } from "vitest";
import { configuredSyncOrigin, DEFAULT_SYNC_ORIGIN } from "./vite.config";

describe("FlowTracker sync-origin build contract", () => {
  it("uses the published private relay when no override is provided", () => {
    expect(configuredSyncOrigin()).toBe(DEFAULT_SYNC_ORIGIN);
    expect(configuredSyncOrigin("")).toBe(DEFAULT_SYNC_ORIGIN);
  });

  it("keeps an explicit localhost relay for isolated QA", () => {
    expect(configuredSyncOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
  });

  it("rejects paths and non-local insecure origins", () => {
    expect(() => configuredSyncOrigin("https://example.com/path")).toThrow(/solo el origen/);
    expect(() => configuredSyncOrigin("http://example.com")).toThrow(/HTTPS/);
  });
});
