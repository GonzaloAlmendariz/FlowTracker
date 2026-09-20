import { describe, expect, it } from "vitest";
import { parseBackup, isValidDocumentShape, movementSchema } from "../schema";
import { seedDocument, SCHEMA_VERSION } from "../model";

const envelope = (data: unknown) => ({ schema: "flowtracker.local-backup", schemaVersion: SCHEMA_VERSION, data });

describe("Zod boundary schema", () => {
  const seed = seedDocument("p1", 1_700_000_000_000, "2026-07-18");

  it("accepts a valid seed document backup", () => {
    const res = parseBackup(envelope(seed));
    expect(res.ok).toBe(true);
  });

  it("rejects a wrong envelope schema id", () => {
    const res = parseBackup({ schema: "other", schemaVersion: SCHEMA_VERSION, data: seed });
    expect(res.ok).toBe(false);
  });

  it("rejects a stale schemaVersion", () => {
    const res = parseBackup(envelope({ ...seed, meta: { updatedAt: 0, schemaVersion: 2 } }));
    expect(res.ok).toBe(false);
  });

  it("rejects a movement with a non-integer amount", () => {
    const bad = { ...seed, movements: [{ kind: "expense", id: "m1", amountMinor: 10.5, date: "2026-07-01", paymentMethod: "debit", categoryId: "c1", behavior: "flexible", createdAt: 0, updatedAt: 0 }] };
    expect(parseBackup(envelope(bad)).ok).toBe(false);
  });

  it("rejects a movement with a bad date", () => {
    expect(movementSchema.safeParse({ kind: "income", id: "m", amountMinor: 100, date: "07-2026", accountId: "a", sourceId: "s" }).success).toBe(false);
  });

  it("validates document shape directly", () => {
    expect(isValidDocumentShape(seed)).toBe(true);
    expect(isValidDocumentShape({ profileId: "x" })).toBe(false);
  });

  it("preserves valid account holders and rejects malformed holder metadata", () => {
    const sharedAccount = { ...seed.accounts[0], holderProfileIds: ["p1", "p2"] };
    const valid = parseBackup(envelope({ ...seed, accounts: [sharedAccount] }));
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.data.accounts[0].holderProfileIds).toEqual(["p1", "p2"]);

    expect(parseBackup(envelope({ ...seed, accounts: [{ ...sharedAccount, holderProfileIds: ["p1", 2] }] })).ok).toBe(false);
  });
});

/* La meta se describía como `versioned` a secas —id y `updatedAt`—, así que una
 * fila sin moneda ni objetivo cruzaba la frontera. Guardada, apagaba las nueve
 * rutas al siguiente arranque. Aquí sí se rechaza en vez de rellenar: una fila
 * sin nombre, sin moneda y sin objetivo no es una meta incompleta, es que no
 * hay meta, y rellenarla sería inventar el objetivo de alguien. */
describe("la frontera describe la meta entera", () => {
  const doc = (savingsGoals: unknown[]) => ({
    profileId: "p1", movements: [], accounts: [], creditCards: [], savingsAllocations: [],
    incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], savingsGoals,
    preferences: { updatedAt: 1 }, meta: { updatedAt: 1, schemaVersion: 3 }
  });
  const entera = { id: "g1", name: "Viaje", currency: "PEN", targetAmountMinor: 500_000,
    targetMode: "fixed", funding: "earmark", updatedAt: 1 };

  it("rechaza una meta que sólo trae id y updatedAt", () => {
    expect(isValidDocumentShape(doc([{ id: "g1", updatedAt: 1 }]))).toBe(false);
  });

  it("rechaza una meta sin moneda, que es la que apagaba la aplicación", () => {
    const { currency: _quitada, ...sinMoneda } = entera;
    expect(isValidDocumentShape(doc([sinMoneda]))).toBe(false);
  });

  it("y acepta la meta completa", () => {
    expect(isValidDocumentShape(doc([entera]))).toBe(true);
  });
});
