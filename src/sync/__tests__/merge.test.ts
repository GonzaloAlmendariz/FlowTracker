import { describe, expect, it } from "vitest";
import { mergeById, mergeDocuments, pruneTombstones } from "../merge";
import { emptyDoc, expense } from "../../data/__tests__/helpers";
import type { ProfileDocument, Versioned } from "../../data/model";

describe("LWW mergeById", () => {
  it("newest updatedAt wins", () => {
    expect(mergeById([{ id: "x", updatedAt: 1 }], [{ id: "x", updatedAt: 2 }])[0].updatedAt).toBe(2);
  });

  it("is commutative on an updatedAt tie", () => {
    const a = [{ id: "x", updatedAt: 5, v: "a" }];
    const b = [{ id: "x", updatedAt: 5, v: "b" }];
    expect(mergeById(a, b)).toEqual(mergeById(b, a));
  });

  it("a delete wins over a live edit on a tie, either order", () => {
    const live: Versioned[] = [{ id: "x", updatedAt: 5 }];
    const del: Versioned[] = [{ id: "x", updatedAt: 5, deletedAt: 5 }];
    expect(mergeById(live, del)[0].deletedAt).toBe(5);
    expect(mergeById(del, live)[0].deletedAt).toBe(5);
  });
});

describe("mergeDocuments guards", () => {
  it("does not blind-merge across schema versions", () => {
    const local = emptyDoc();
    const remote = emptyDoc({ meta: { updatedAt: 999, schemaVersion: 2 as ProfileDocument["meta"]["schemaVersion"] } });
    expect(mergeDocuments(local, remote)).toBe(local);
  });

  it("propagates a remote tombstone for the same record", () => {
    const local = emptyDoc({ movements: [expense({ id: "m", amountMinor: 100, updatedAt: 1 })] });
    const remote = emptyDoc({ movements: [expense({ id: "m", amountMinor: 100, updatedAt: 5, deletedAt: 5 })] });
    expect(mergeDocuments(local, remote).movements[0].deletedAt).toBe(5);
  });
});

describe("pruneTombstones", () => {
  it("drops old tombstones, keeps recent tombstones and live records", () => {
    const now = 1_700_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    const doc = emptyDoc({
      movements: [
        expense({ id: "live", amountMinor: 100 }),
        expense({ id: "old", amountMinor: 100, deletedAt: now - 100 * day }),
        expense({ id: "recent", amountMinor: 100, deletedAt: now - 1000 })
      ]
    });
    const ids = pruneTombstones(doc, now).movements.map((m) => m.id);
    expect(ids).toContain("live");
    expect(ids).toContain("recent");
    expect(ids).not.toContain("old");
  });
});

/* Esta prueba es la razón por la que el plan del ciclo es UNA FILA POR LÍNEA y
 * no un registro por ciclo. Con un solo objeto por ciclo el merge LWW se queda
 * con el más nuevo y descarta el otro entero: Renzo marcando Antonia mientras
 * Gonzalo ajusta el alquiler perdería un edit sin que nada lo diga. */
describe("el plan del ciclo se fusiona por línea, no por ciclo", () => {
  const linea = (id: string, over: Record<string, unknown>) => ({
    id, cycle: "2026-09", label: id, plannedMinor: 0, included: true, updatedAt: 1, ...over
  });

  it("dos dispositivos editan líneas distintas del mismo ciclo y no se pierde ninguna", () => {
    const base = [linea("alq", { label: "Alquiler", plannedMinor: 150000 }), linea("ant", { label: "Antonia", plannedMinor: 8900 })];
    // Gonzalo sube el alquiler; Renzo, a la vez, excluye a Antonia de este ciclo.
    const deGonzalo = emptyDoc({ householdPlan: [{ ...base[0], plannedMinor: 155000, updatedAt: 10 }, base[1]] });
    const deRenzo = emptyDoc({ householdPlan: [base[0], { ...base[1], included: false, updatedAt: 11 }] });

    const fusionado = mergeDocuments(deGonzalo, deRenzo).householdPlan;
    expect(fusionado.find((line) => line.id === "alq")?.plannedMinor).toBe(155000);
    expect(fusionado.find((line) => line.id === "ant")?.included).toBe(false);
  });

  /* Como CONJUNTO, no como lista: el orden del array no significa nada —para
     eso está `sortOrder`— y exigirlo convertiría una prueba de convergencia en
     una prueba de implementación. */
  it("y da lo mismo en qué orden se fusionen", () => {
    const a = emptyDoc({ householdPlan: [linea("alq", { plannedMinor: 155000, updatedAt: 10 })] });
    const b = emptyDoc({ householdPlan: [linea("ant", { plannedMinor: 8900, updatedAt: 11 })] });
    const porId = (lines: { id: string }[]) => [...lines].sort((x, y) => x.id.localeCompare(y.id));
    expect(porId(mergeDocuments(a, b).householdPlan)).toEqual(porId(mergeDocuments(b, a).householdPlan));
  });

  it("una línea retirada en un dispositivo se queda retirada al fusionar", () => {
    const viva = emptyDoc({ householdPlan: [linea("alq", { updatedAt: 5 })] });
    const retirada = emptyDoc({ householdPlan: [linea("alq", { updatedAt: 5, deletedAt: 5 })] });
    expect(mergeDocuments(viva, retirada).householdPlan[0].deletedAt).toBe(5);
  });
});
