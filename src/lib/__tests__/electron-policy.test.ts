import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const policy = require("../../../electron/policy.cjs") as {
  devServerUrl: (env: Record<string, string>, packaged: boolean) => string | undefined;
  qaMode: (env: Record<string, string>, packaged: boolean) => boolean;
  smokeMode: (env: Record<string, string>, packaged: boolean) => boolean;
  allowPermission: (permission: string, url: string | undefined, trusted: (u: string) => boolean) => boolean;
  isHouseAccountRequest: (method: unknown, path: unknown) => boolean;
};
const confiable = (u: string) => u.startsWith("flowtracker://app");

describe("reglas del proceso principal de escritorio", () => {
  it("en la app instalada, el entorno no cambia en quién se confía", () => {
    const env = { FLOWTRACKER_DEV_SERVER_URL: "https://evil.example", FLOWTRACKER_QA: "1", FLOWTRACKER_SMOKE: "1" };
    expect(policy.devServerUrl(env, true)).toBeUndefined();
    expect(policy.qaMode(env, true)).toBe(false);
    expect(policy.smokeMode(env, true)).toBe(false);
    expect(policy.devServerUrl(env, false)).toBe("https://evil.example");
  });

  it("sólo se conceden notificaciones, y sólo a la propia app", () => {
    expect(policy.allowPermission("notifications", "flowtracker://app/", confiable)).toBe(true);
    expect(policy.allowPermission("notifications", "https://otro.example/", confiable)).toBe(false);
    expect(policy.allowPermission("media", "flowtracker://app/", confiable)).toBe(false);
    expect(policy.allowPermission("notifications", undefined, confiable)).toBe(false);
  });

  it("salir de una casa, quitar a alguien y anular una invitación llegan al servidor", () => {
    expect(policy.isHouseAccountRequest("DELETE", "/shares/p-123")).toBe(true);
    expect(policy.isHouseAccountRequest("DELETE", "/shares/p-123/members/p-456")).toBe(true);
    expect(policy.isHouseAccountRequest("DELETE", "/invitations/a1b2c3")).toBe(true);
    expect(policy.isHouseAccountRequest("POST", "/sessions/revoke-others")).toBe(true);
    expect(policy.isHouseAccountRequest("GET", "/shares/p-123")).toBe(false);
    expect(policy.isHouseAccountRequest("DELETE", "/data")).toBe(false);
    expect(policy.isHouseAccountRequest("DELETE", "/shares/../data")).toBe(false);
  });
});
