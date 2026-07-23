import { describe, expect, it, vi } from "vitest";
import worker from "../../index.js";

describe("application worker routing", () => {
  it("preserves the SPA asset fallback outside sync routes", async () => {
    const fetch = vi.fn(async (request) => {
      const path = new URL(request.url).pathname;
      return path === "/index.html" ? new Response("app", { status: 200 }) : new Response("missing", { status: 404 });
    });
    const response = await worker.fetch(new Request("https://flowtracker.example/gastos", {
      headers: { Accept: "text/html" }
    }), { ASSETS: { fetch } });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("app");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not fall through to assets when the D1 binding is missing", async () => {
    const fetch = vi.fn();
    const response = await worker.fetch(new Request("https://flowtracker.example/api/sync/v1/workspaces"), { ASSETS: { fetch } });
    expect(response.status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });
});
