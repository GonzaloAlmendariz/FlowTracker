import { describe, expect, it } from "vitest";
import { cloudflareHeadersFile, configuredSyncOrigin, DEFAULT_SYNC_ORIGIN } from "./vite.config";
import { SECURITY_HEADERS } from "./worker/index.js";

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

describe("FlowTracker static security headers", () => {
  it("writes for every static file exactly the headers the Worker sets", () => {
    const [scope, ...lines] = cloudflareHeadersFile().trim().split("\n");
    expect(scope).toBe("/*");
    const written = Object.fromEntries(lines.map((line) => {
      const at = line.indexOf(": ");
      return [line.slice(0, at).trim(), line.slice(at + 2)];
    }));
    expect(written).toEqual(SECURITY_HEADERS);
    expect(written["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });
});
