// Arranque limpio (docs/scope-lock-v4-workspaces-2026-09-18.md). La importación de datos
// v1/v2 se retiró: el dueño del producto empieza de cero, y mantener un camino de entrada
// que nadie va a usar sólo estorbaba el trabajo de v4.
import { describe, expect, it } from "vitest";
import { MemoryAdapter, Repository } from "../repository";
import { backfillDocument, bootstrap } from "../migrate";
import { V1_KEYS, REGISTRY_KEY, seedDocument } from "../model";
import { mergeById } from "../../sync/merge";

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

/* Una tarjeta sin sus dos anclas atraviesa la frontera porque `schema.ts` nunca
 * las exigió —a diferencia de cuentas y préstamos— y toda su aritmética daba
 * NaN. En una app de plata, «S/ NaN» es la única salida que no puede ocurrir:
 * un cero es discutible, un guión es honesto, NaN no es nada. */
describe("una tarjeta a medio escribir no imprime NaN", () => {
  const conTarjeta = (card: Record<string, unknown>) => ({
    profileId: "p1", movements: [], accounts: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [],
    recurringRules: [], creditCards: [card],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: NOW },
    meta: { updatedAt: NOW, schemaVersion: 3 }
  } as unknown as Parameters<typeof backfillDocument>[0]);

  const media = { id: "c1", name: "Visa", currency: "PEN", creditLimitMinor: 800_000,
    closingDay: 20, dueDay: 5, colorRole: "debt", iconKey: "card", updatedAt: NOW };

  it("le pone el ancla neutra en vez de perder la tarjeta", () => {
    const filled = backfillDocument(conTarjeta(media), NOW);
    expect(filled.creditCards).toHaveLength(1);
    expect(filled.creditCards[0].openingDebtMinor).toBe(0);
    expect(filled.creditCards[0].openingAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("y no toca la que sí venía completa", () => {
    const entera = { ...media, openingDebtMinor: 64_000, openingAsOf: "2026-01-15" };
    const doc = conTarjeta(entera);
    const filled = backfillDocument(doc, NOW);
    expect(filled.creditCards[0].openingDebtMinor).toBe(64_000);
    expect(filled.creditCards[0].openingAsOf).toBe("2026-01-15");
  });
});

/* Un libro que no se puede leer no se lleva a los demás (E5). Antes, si el
 * perfil activo o el registro no parseaban, el arranque sembraba un perfil
 * nuevo y guardaba un registro de UNO: los otros libros quedaban en disco sin
 * que nada los nombrara. */
describe("arranque con datos dañados", () => {
  const conTres = () => {
    const adapter = new MemoryAdapter();
    const repo = new Repository(adapter);
    const perfiles = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), kind: "personal", currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1 }));
    repo.saveRegistry({ schemaVersion: 3, activeProfileId: "a", profiles: perfiles } as never);
    for (const id of ["b", "c"]) {
      const { document } = bootstrap(new Repository(new MemoryAdapter()), NOW, "2026-07-18");
      repo.saveProfile({ ...document, profileId: id });
    }
    return { adapter, repo };
  };

  it("con el perfil activo ilegible abre otro y no reescribe el registro", () => {
    const { adapter, repo } = conTres();
    adapter.write("flowtracker.v3.profile.a", "{esto no es json");
    const registroAntes = adapter.read(REGISTRY_KEY);

    const boot = bootstrap(repo, NOW, "2026-07-18");

    expect(["b", "c"]).toContain(boot.document.profileId);
    expect(boot.registry.profiles.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(adapter.read(REGISTRY_KEY)).toBe(registroAntes);
    expect(adapter.read("flowtracker.v3.profile.a")).toBe("{esto no es json");
  });

  it("un perfil activo sin forma de libro (sin movimientos) cuenta como ilegible", () => {
    const { adapter, repo } = conTres();
    adapter.write("flowtracker.v3.profile.a", JSON.stringify({ profileId: "a" }));
    expect(["b", "c"]).toContain(bootstrap(repo, NOW, "2026-07-18").document.profileId);
  });

  it("con el registro ilegible lo rehace con los libros que sí se leen, guardando el dañado aparte", () => {
    const { adapter, repo } = conTres();
    adapter.write(REGISTRY_KEY, "{roto");

    const boot = bootstrap(repo, NOW, "2026-07-18");

    expect(boot.registry.profiles.map((p) => p.id).sort()).toEqual(["b", "c"]);
    expect(adapter.keys().some((k) => k.startsWith(`${REGISTRY_KEY}.corrupto-`) && adapter.read(k) === "{roto")).toBe(true);
  });
});

describe("el grupo que se llamaba «Mi plata»", () => {
  const con = (name: string) => {
    const libro = seedDocument("p", 1_000, "2026-12-01");
    return { ...libro, categoryGroups: libro.categoryGroups.map((g) => (g.id === "pg-plata" ? { ...g, name } : g)) };
  };
  const grupo = (libro: ReturnType<typeof con>) => libro.categoryGroups.find((g) => g.id === "pg-plata")!;

  it("pasa a «Mi dinero», igual en dos aparatos, y le gana a la copia vieja", () => {
    const viejo = con("Mi plata");
    const uno = backfillDocument(viejo, 5_000);
    expect(grupo(uno).name).toBe("Mi dinero");
    expect(grupo(backfillDocument(viejo, 9_000))).toEqual(grupo(uno));
    expect(mergeById([grupo(viejo)], [grupo(uno)])[0].name).toBe("Mi dinero");
    expect(backfillDocument(uno, 9_000)).toBe(uno);
  });

  it("si la persona le puso otro nombre, se respeta", () => {
    expect(grupo(backfillDocument(con("Bancos"), 5_000)).name).toBe("Bancos");
  });
});
