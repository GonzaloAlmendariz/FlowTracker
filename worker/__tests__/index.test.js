import { describe, expect, it, vi } from "vitest";
import worker from "../index.js";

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
