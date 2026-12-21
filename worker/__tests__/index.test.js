import { describe, expect, it, vi } from "vitest";
import worker, { SECURITY_HEADERS } from "../index.js";

describe("worker D1 consistency boundary", () => {
  it("starts every sync request from the primary database version", async () => {
    const session = {};
    const withSession = vi.fn(() => session);
    const response = await worker.fetch(
      new Request("https://flowtracker.example/api/sync/v1/health", {
        headers: { Origin: "https://flowtracker.example" }
      }),
      {
        SYNC_DB: { withSession },
        SYNC_ALLOWED_ORIGINS: "flowtracker://app"
      }
    );

    expect(response.status).toBe(200);
    expect(withSession).toHaveBeenCalledTimes(1);
    expect(withSession).toHaveBeenCalledWith("first-primary");
  });
});

describe("worker security headers", () => {
  const assets = (status = 200) => ({ fetch: vi.fn(async () => new Response("<!doctype html>", { status, headers: { "Content-Type": "text/html" } })) });

  it("serves the app with anti-framing, nosniff and a CSP without localhost", async () => {
    const response = await worker.fetch(new Request("https://flowtracker.example/", { headers: { accept: "text/html" } }), { ASSETS: assets() });
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Content-Security-Policy")).not.toContain("127.0.0.1");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("Content-Type")).toBe("text/html");
  });

  it("keeps the headers on the SPA fallback to index.html", async () => {
    const env = { ASSETS: { fetch: vi.fn(async (request) => new Response("x", { status: new URL(request.url).pathname === "/index.html" ? 200 : 404 })) } };
    const response = await worker.fetch(new Request("https://flowtracker.example/cuentas", { headers: { accept: "text/html" } }), env);
    expect(response.status).toBe(200);
    for (const name of Object.keys(SECURITY_HEADERS)) expect(response.headers.get(name)).toBe(SECURITY_HEADERS[name]);
  });
});

describe("worker scheduled cleanup", () => {
  it("purga lo vencido de la base en cada disparo programado", async () => {
    const statements = [];
    const db = {
      prepare: (sql) => ({ bind: (...args) => { statements.push({ sql, args }); return { sql, args }; } }),
      batch: vi.fn(async () => [])
    };
    const esperas = [];
    await worker.scheduled({ scheduledTime: 100 * 86_400_000 }, { SYNC_DB: db }, { waitUntil: (p) => esperas.push(p) });
    await Promise.all(esperas);

    // Dos limpiezas aparte, para que una que falle no deje sin hacer la otra.
    expect(db.batch).toHaveBeenCalledTimes(2);
    expect(statements.some((s) => /DELETE FROM account_sessions/.test(s.sql))).toBe(true);
    expect(statements.some((s) => /DELETE FROM account_document_copies/.test(s.sql))).toBe(true);
  });
});
