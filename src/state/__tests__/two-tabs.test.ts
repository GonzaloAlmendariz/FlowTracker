/* Dos pestañas abiertas escriben el mismo almacenamiento. Cada una escribía
 * su foto en memoria entera, así que la última pisaba lo de la otra (E4):
 * - la pestaña con la casa abierta borraba las piernas que la otra acababa de
 *   escribir registrando un gasto de la casa desde el perfil personal;
 * - la que tenía el registro viejo dejaba huérfano el perfil recién creado
 *   en la otra al cambiar un avatar.
 * Dos FlowStore sobre el MISMO adaptador son dos pestañas. */
import { describe, expect, it } from "vitest";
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
});
