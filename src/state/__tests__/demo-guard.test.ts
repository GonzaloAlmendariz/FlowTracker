/* U5 · «Cargar demo» (#lab/data, alcanzable desde ⌘K en producción)
 * reemplazaba el perfil ACTIVO; si era la casa, la sync mandaba el escenario
 * ficticio al teléfono de la pareja. En un libro compartido se niega. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

describe("la demo nunca pisa un libro compartido", () => {
  it("con la casa abierta, se niega y no toca nada", () => {
    const s = new FlowStore(new MemoryAdapter());
    const personal = s.getSnapshot().document.profileId;
    const casa = s.createProfile("Casa", "shared", [personal])!.id;
    s.switchProfile(casa);
    const antes = JSON.stringify(s.getSnapshot().document);
    expect(s.loadDemoData()).toBe(false);
    expect(JSON.stringify(s.getSnapshot().document)).toBe(antes);
    expect(s.getSnapshot().notice?.message).toMatch(/compartid/i);
  });

  it("en un perfil personal sigue funcionando (lo usa el QA)", () => {
    const s = new FlowStore(new MemoryAdapter());
    expect(s.loadDemoData()).toBe(true);
    expect(s.getSnapshot().document.movements.length).toBeGreaterThan(0);
  });
});
