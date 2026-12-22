import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const policy = require("../../../electron/policy.cjs") as {
  devServerUrl: (env: Record<string, string>, packaged: boolean) => string | undefined;
  qaMode: (env: Record<string, string>, packaged: boolean) => boolean;
  smokeMode: (env: Record<string, string>, packaged: boolean) => boolean;
  allowAccountAction: (method: string, path: unknown) => boolean;
  allowPermission: (permission: string, url: string | undefined, trusted: (u: string) => boolean) => boolean;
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
    expect(policy.allowAccountAction("DELETE", "/shares/p-123")).toBe(true);
    expect(policy.allowAccountAction("DELETE", "/shares/p-123/members/p-456")).toBe(true);
    expect(policy.allowAccountAction("DELETE", "/invitations/a1b2c3")).toBe(true);
    expect(policy.allowAccountAction("POST", "/sessions/revoke-others")).toBe(true);
    expect(policy.allowAccountAction("GET", "/shares/p-123")).toBe(false);
    expect(policy.allowAccountAction("DELETE", "/data")).toBe(false);
    expect(policy.allowAccountAction("DELETE", "/shares/../data")).toBe(false);
  });
});

/* Lo que la cuenta pide desde la app y lo que el puente de escritorio deja
 * pasar son dos listas en dos archivos. Cuando una creció sin la otra, los
 * botones de Ajustes › Cuenta fallaban sólo en la Mac. */
describe("la app de escritorio puede hacer todo lo que ofrece Ajustes › Cuenta", () => {
  const principal = readFileSync(new URL("../../../electron/main.cjs", import.meta.url), "utf8");
  const sesion = readFileSync(new URL("../../account/session.ts", import.meta.url), "utf8");
  const [, cuerpo] = /const ACCOUNT_PATH = \/(.*)\/;/.exec(principal)!;
  const basicas = new RegExp(cuerpo);
  const pasa = (metodo: string, ruta: string) => (basicas.test(ruta) && metodo !== "DELETE") || policy.allowAccountAction(metodo, ruta);

  const llamadas = [...sesion.matchAll(/pedir<[^(]*>\(\s*(["`])(\/.*?)\1(?:,\s*\{([^}]*(?:\{[^}]*\})?[^}]*)\})?/g)].map(([, , ruta, init]) => ({
    ruta: ruta.replace(/\$\{encodeURIComponent\(dia\)\}/g, "2026-12-20").replace(/\$\{[^}]*\}/g, "p-1797889001340"),
    metodo: /method: "([A-Z]+)"/.exec(init ?? "")?.[1] ?? "GET"
  }));

  it("encuentra las llamadas de verdad", () => {
    expect(llamadas.length).toBeGreaterThanOrEqual(18);
    expect(llamadas).toContainEqual({ ruta: "/sessions/revoke-others", metodo: "POST" });
    expect(llamadas).toContainEqual({ ruta: "/shares/p-1797889001340/members/p-1797889001340", metodo: "DELETE" });
  });

  it("cada una pasa el puente", () => {
    expect(llamadas.filter(({ metodo, ruta }) => !pasa(metodo, ruta))).toEqual([]);
  });

  it("ver las invitaciones que esperan a esta cuenta, sólo para leerlas", () => {
    expect(policy.allowAccountAction("GET", "/invitations/received")).toBe(true);
    expect(policy.allowAccountAction("POST", "/invitations/received")).toBe(false);
  });

  it("y nada más: ni otro método, ni otra ruta, ni rutas armadas a mano", () => {
    for (const [metodo, ruta] of [
      ["DELETE", "/data"], ["PUT", "/shares/abc"], ["GET", "/me/delete"], ["DELETE", "/shares/../workspaces"], ["DELETE", "/shares/a/b/c"],
      ["DELETE", "/shares/a%2Fb"], ["DELETE", "/copies/abc"], ["GET", "/copies/abc/hoy"], ["DELETE", "/invitations/"], ["POST", "/sessions/revoke-others?x=1"], ["DELETE", "https://otro.example/"], ["DELETE", undefined]
    ] as const) expect(policy.allowAccountAction(metodo, ruta), `${metodo} ${ruta}`).toBe(false);
  });
});
