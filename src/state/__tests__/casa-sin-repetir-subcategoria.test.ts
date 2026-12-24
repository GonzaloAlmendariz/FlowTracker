/* Un gasto de la casa con tarjeta crea en tu libro la subcategoría «Para la casa».
 * Registrarlo, deshacerlo y volverlo a registrar dejaba dos filas con el mismo id,
 * una viva y otra borrada, y al sincronizar podía ganar la borrada. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { validateDocumentIntegrity } from "../../data/validate";
import type { ProfileDocument } from "../../data/model";
import { mergeDocuments } from "../../sync/merge";
import { FlowStore } from "../store";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-10T15:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const ids = (doc: ProfileDocument) => [...doc.categories, ...doc.categoryGroups].filter((row) => ["para-la-casa", "pg-casa"].includes(row.id));

const casa = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const house = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(house);
  store.upsertCategory({ id: "solo-de-la-casa", name: "Solo de la casa" });
  store.switchProfile(mine);
  store.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 15, dueDay: 5 });
  const luego = () => vi.advanceTimersByTime(10_000);
  const gasto = () => { luego(); return store.addHouseholdAdvance({ sharedProfileId: house, payerProfileId: mine, amountMinor: 12_000, date: "2026-12-10", sharedCategoryId: "solo-de-la-casa", behavior: "flexible", instrument: { method: "credit", cardId: "visa" } }); };
  const deshacer = () => { luego(); return store.undo(); };
  return { store, mine, gasto, deshacer, luego, libro: () => store.documentOf(mine)! };
};

it("registrar, deshacer y registrar otra vez deja una sola «Para la casa», viva", () => {
  const { gasto, deshacer, libro } = casa();
  expect(gasto()).toBe(true);
  expect(deshacer()).toBe(true);
  expect(gasto()).toBe(true);

  expect(ids(libro()).map((row) => [row.id, row.deletedAt])).toEqual([["para-la-casa", undefined], ["pg-casa", undefined]]);
});

it("un libro que ya las tenía repetidas conserva la viva al deshacer y al sincronizar", () => {
  const { store, mine, gasto, luego, deshacer, libro } = casa();
  expect(gasto()).toBe(true);
  const sano = libro();
  const borrada = <T extends { id: string; updatedAt: number }>(rows: T[]) => rows.flatMap((row) => (["para-la-casa", "pg-casa"].includes(row.id) ? [row, { ...row, deletedAt: row.updatedAt + 5, updatedAt: row.updatedAt + 5 }] : [row]));
  const repetido: ProfileDocument = { ...sano, categories: borrada(sano.categories), categoryGroups: borrada(sano.categoryGroups) };

  const fundido = mergeDocuments(repetido, repetido);
  expect(ids(fundido).map((row) => row.deletedAt)).toEqual([undefined, undefined]);
  expect(validateDocumentIntegrity(fundido).ok).toBe(true);

  luego();
  store.adoptRemoteDocument(mine, repetido);
  expect(store.upsertCategory({ name: "Otra" })).toBe(true);
  expect(deshacer()).toBe(true);
  expect(ids(libro()).map((row) => row.deletedAt)).toEqual([undefined, undefined]);
});
