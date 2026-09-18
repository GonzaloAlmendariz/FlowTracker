// Arranque limpio (docs/scope-lock-v4-workspaces-2026-09-18.md). La importación de datos
// v1/v2 se retiró: el dueño del producto empieza de cero, y mantener un camino de entrada
// que nadie va a usar sólo estorbaba el trabajo de v4.
import { describe, expect, it } from "vitest";
import { MemoryAdapter, Repository } from "../repository";
import { bootstrap } from "../migrate";
import { V1_KEYS, REGISTRY_KEY } from "../model";

const NOW = 1_700_000_000_000;

describe("arranque", () => {
  it("siembra un perfil nuevo cuando no hay nada", () => {
    const boot = bootstrap(new Repository(new MemoryAdapter()), NOW, "2026-07-18");

    expect(boot.registry.profiles).toHaveLength(1);
    expect(boot.document.accounts.length).toBeGreaterThan(0);
  });

  it("no importa datos v1: arranca limpio y los deja donde están", () => {
    const adapter = new MemoryAdapter();
    const legacy = JSON.stringify([{ id: "t1", description: "Mercado", amount: 45.5, type: "expense", categoryId: "food", date: "2026-07-10" }]);
    adapter.write(V1_KEYS.transactions, legacy);

    const boot = bootstrap(new Repository(adapter), NOW, "2026-07-18");

    expect(boot.document.movements).toHaveLength(0);
    // Y lo viejo sigue en disco intacto: no leerlo no es borrarlo.
    expect(adapter.read(V1_KEYS.transactions)).toBe(legacy);
  });

  it("recupera el perfil guardado cuando ya existe", () => {
    const adapter = new MemoryAdapter();
    const first = bootstrap(new Repository(adapter), NOW, "2026-07-18");
    expect(adapter.read(REGISTRY_KEY)).toBeTruthy();

    const second = bootstrap(new Repository(adapter), NOW + 1, "2026-07-19");

    expect(second.registry.activeProfileId).toBe(first.registry.activeProfileId);
  });
});
