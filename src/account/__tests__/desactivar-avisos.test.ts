/* Desactivar los avisos cuando el navegador no logra quitar la inscripción: el
 * servidor tiene que enterarse igual, o seguirían llegando. */
import { afterEach, expect, it, vi } from "vitest";

const deletePush = vi.fn(async () => undefined);
vi.mock("../session", async (original) => ({ ...await original<typeof import("../session")>(), deletePush }));
vi.mock("../controller", () => ({ account: { hasSession: () => true, sessionToken: () => "sesion", subscribe: () => () => {}, getSnapshot: () => ({ phase: "ready" }) } }));
vi.mock("../../lib/reminders", async (original) => ({
  ...await original<typeof import("../../lib/reminders")>(),
  remindersSupported: () => true,
  setRemindersEnabled: async () => ({ ok: true }),
  swListo: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: "https://avisos.example/1", unsubscribe: () => Promise.reject(new Error("falló")) }) } })
}));

afterEach(() => { vi.unstubAllGlobals(); });

it("avisa al servidor aunque el navegador falle", async () => {
  vi.stubGlobal("window", { PushManager: class {} });
  const { cambiarAvisos } = await import("../avisos");
  expect((await cambiarAvisos(false)).ok).toBe(true);
  expect(deletePush).toHaveBeenCalledWith("sesion", "https://avisos.example/1");
});
