/* Dos pestañas abiertas escriben el mismo almacenamiento. Cada una escribía
 * su foto en memoria entera, así que la última pisaba lo de la otra (E4):
 * - la pestaña con la casa abierta borraba las piernas que la otra acababa de
 *   escribir registrando un gasto de la casa desde el perfil personal;
 * - la que tenía el registro viejo dejaba huérfano el perfil recién creado
 *   en la otra al cambiar un avatar.
 * Dos FlowStore sobre el MISMO adaptador son dos pestañas. */
import { describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;
const espera = () => new Promise((r) => setTimeout(r, 3));

describe("dos pestañas no se pisan", () => {
  it("lo que otra pestaña escribió en el mismo libro sobrevive a mi escritura", async () => {
    const disco = new MemoryAdapter();
    const a = new FlowStore(disco);
    const b = new FlowStore(disco);
    await espera();
    expect(a.addMovement({ ...gasto, note: "de la pestaña A" })).toBe(true);
    await espera();
    expect(b.addMovement({ ...gasto, note: "de la pestaña B" })).toBe(true);

    const c = new FlowStore(disco);
    const notas = c.getSnapshot().document.movements.filter((m) => m.deletedAt == null).map((m) => m.note).sort();
    expect(notas).toEqual(["de la pestaña A", "de la pestaña B"]);
  });

  it("un perfil creado en otra pestaña no queda huérfano cuando ésta guarda el registro", async () => {
    const disco = new MemoryAdapter();
    const a = new FlowStore(disco);
    const b = new FlowStore(disco);
    await espera();
    expect(a.createProfile("Creado en A", "personal")).toBeTruthy();
    await espera();
    const mio = b.getSnapshot().registry.profiles[0];
    expect(b.upsertProfile({ id: mio.id, name: "Renombrado en B" })).toBe(true);

    const c = new FlowStore(disco);
    const nombres = c.getSnapshot().registry.profiles.map((p) => p.name);
    expect(nombres).toContain("Creado en A");
    expect(nombres).toContain("Renombrado en B");
  });

  it("con cada pestaña en su perfil, el nombre que cambia una no vuelve al anterior al guardar en la otra", async () => {
    vi.stubGlobal("window", {});
    try {
      const disco = new MemoryAdapter();
      const a = new FlowStore(disco);
      expect(a.createProfile("Rocco", "personal")).toBeTruthy();
      const [mio, rocco] = a.getSnapshot().registry.profiles;
      a.switchProfile(rocco!.id);
      const b = new FlowStore(disco);
      a.switchProfile(mio!.id);
      expect(a.upsertProfile({ id: mio!.id, name: "Nombre nuevo" })).toBe(true);
      await espera(); await espera();

      expect(b.getSnapshot().registry.activeProfileId).toBe(rocco!.id);
      expect(b.upsertProfile({ id: rocco!.id, name: "Rocco B" })).toBe(true);
      expect(new FlowStore(disco).getSnapshot().registry.profiles.map((p) => p.name).sort()).toEqual(["Nombre nuevo", "Rocco B"]);
    } finally { vi.unstubAllGlobals(); }
  });

  it("deshacer un gasto de la casa no borra el que otra pestaña guardó después", async () => {
    vi.stubGlobal("window", {});
    try {
      const disco = new MemoryAdapter();
      const a = new FlowStore(disco);
      const mio = a.getSnapshot().registry.activeProfileId;
      const rocco = a.createProfile("Rocco", "personal")!.id;
      const casa = a.createProfile("Casa", "shared", [mio, rocco])!.id;
      a.switchProfile(mio);
      for (const cuenta of a.getSnapshot().document.accounts) a.upsertAccount({ ...cuenta, openingAsOf: "2026-01-01" });
      const b = new FlowStore(disco);
      b.switchProfile(rocco);
      for (const cuenta of b.getSnapshot().document.accounts) b.upsertAccount({ ...cuenta, openingAsOf: "2026-01-01" });
      await espera(); await espera();
      const pagar = (tab: FlowStore, payerProfileId: string, note: string) => tab.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId, amountMinor: 2_000, date: "2026-07-03", note, behavior: "flexible", shareMedium: true, sharedCategoryId: tab.householdCategories(casa)[0]!.id, instrument: { method: "debit", accountId: "acc-bank" } });
      expect(pagar(a, mio, "Pan")).toBeTruthy();
      await espera(); await espera();
      expect(pagar(b, rocco, "Luz")).toBeTruthy();
      await espera(); await espera();
      a.undo();

      const c = new FlowStore(disco);
      c.switchProfile(casa);
      expect(c.getSnapshot().document.movements.some((m) => m.note === "Luz" && m.kind === "expense" && m.deletedAt == null)).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });
});
