/* Y4 · La cuenta subía TODOS los perfiles en un solo POST, sin decir qué
 * revisión había leído: con 3–4k movimientos el POST pasaba de 1 MiB (413) y la
 * cuenta dejaba de subir; y dos aparatos casi a la vez se pisaban lo suyo.
 * Ahora: un POST por documento que cambió, con `baseRevision`; si el servidor
 * responde conflicto, se baja, se funde y se vuelve a subir. */
import { describe, expect, it, vi } from "vitest";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
vi.stubGlobal("location", { reload: vi.fn(), origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true });

/* Un servidor con las reglas de Y4: CAS por revisión. */
type Fila = { document: { movements: Array<{ id: string }> } & Record<string, unknown>; updatedAt: number; revision: number };
const servidor = { registry: null as unknown, docs: new Map<string, Fila>() };
const posts: Array<{ documents: Array<{ profileId: string; baseRevision?: number }>; registry?: unknown }> = [];
const respuesta = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  if (!String(url).endsWith("/accounts/data")) return new Response(null, { status: 204 });
  if ((init?.method ?? "GET") === "GET") {
    return respuesta({ registry: servidor.registry, houses: [], documents: [...servidor.docs].map(([profileId, f]) => ({ profileId, document: structuredClone(f.document), updatedAt: f.updatedAt, revision: f.revision })) });
  }
  const cuerpo = JSON.parse(String(init?.body));
  posts.push(cuerpo);
  const saved: unknown[] = [];
  const conflicts: unknown[] = [];
  for (const d of cuerpo.documents) {
    const previa = servidor.docs.get(d.profileId);
    if ((previa?.revision ?? 0) !== d.baseRevision) { conflicts.push({ profileId: d.profileId, revision: previa?.revision ?? 0 }); continue; }
    const revision = (previa?.revision ?? 0) + 1;
    servidor.docs.set(d.profileId, { document: d.document, updatedAt: d.updatedAt, revision });
    saved.push({ profileId: d.profileId, revision });
  }
  if (cuerpo.registry) servidor.registry = cuerpo.registry;
  return respuesta({ saved, conflicts });
}));

describe("subir a la cuenta documento por documento, sin pisar", () => {
  it("un POST por documento, sólo los que cambiaron, y un conflicto se funde en vez de pisarse", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    store.createProfile("Otro perfil", "personal");
    const activo = store.getSnapshot().registry.profiles[0].id;
    store.switchProfile(activo);
    await account.adoptar({ token: "t", email: "g@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true });
    await account.syncNow();

    // Primera subida: cada POST lleva a lo sumo un documento, con la revisión leída (0).
    expect(servidor.docs.size).toBe(2);
    expect(posts.every((p) => p.documents.length <= 1)).toBe(true);
    expect(posts.flatMap((p) => p.documents).every((d) => d.baseRevision === 0)).toBe(true);

    const gasto = () => ({ kind: "expense" as const, amountMinor: 1_500, date: "2026-09-10", paymentMethod: "debit" as const, accountId: store.getSnapshot().document.accounts[0].id, categoryId: store.getSnapshot().document.categories[0].id, behavior: "flexible" as const });
    posts.length = 0;
    expect(store.addMovement(gasto())).toBe(true);
    await account.syncNow();
    // Sólo cambió el perfil activo: sólo ése sube.
    expect(posts.flatMap((p) => p.documents).map((d) => d.profileId)).toEqual([activo]);

    // Otro aparato escribe en el mismo perfil (revisión nueva en el servidor)…
    const fila = servidor.docs.get(activo)!;
    const suyo = { ...structuredClone(fila.document.movements[0]), id: "mov-del-otro-aparato", updatedAt: Date.now() + 1 };
    servidor.docs.set(activo, { ...fila, document: { ...fila.document, movements: [...fila.document.movements, suyo] }, revision: fila.revision + 1 });
    // …y este sube sin haber bajado eso todavía.
    expect(store.addMovement({ ...gasto(), amountMinor: 2_500 })).toBe(true);
    await account.syncNow();
    await new Promise((r) => setTimeout(r, 20));
    await account.syncNow();

    const ids = servidor.docs.get(activo)!.document.movements.map((m) => m.id);
    expect(ids).toContain("mov-del-otro-aparato");
    expect(store.getSnapshot().document.movements.some((m) => m.id === "mov-del-otro-aparato")).toBe(true);
    expect(servidor.docs.get(activo)!.document.movements.filter((m) => (m as unknown as { amountMinor: number }).amountMinor === 2_500)).toHaveLength(1);
  });
});
