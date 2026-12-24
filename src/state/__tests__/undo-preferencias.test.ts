/* Cambiar el tema o el día de inicio no se deshace, pero deshacer un gasto
 * registrado antes los devolvía a como estaban: la foto del libro los traía. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { mergeDocuments } from "../../sync/merge";
import { FlowStore } from "../store";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-10T15:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

it("deshacer un gasto respeta la preferencia que se cambió después", () => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = () => store.getSnapshot().document;
  const nube = structuredClone(doc());
  const vivos = doc().movements.filter((m) => m.deletedAt == null).length;
  vi.advanceTimersByTime(1000);
  expect(store.addMovement({ kind: "expense", amountMinor: 1000, date: "2026-12-10", paymentMethod: "debit", accountId: "acc-bank", categoryId: doc().categories[0].id, behavior: "flexible" })).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(store.setPreference("startDayOfMonth", 25)).toBe(true);
  vi.advanceTimersByTime(1000);

  expect(store.undo()).toBe(true);

  expect(doc().movements.filter((m) => m.deletedAt == null)).toHaveLength(vivos);
  expect(doc().preferences.startDayOfMonth).toBe(25);
  // Y si todavía no había subido, la copia de la nube no lo devuelve al anterior.
  expect(mergeDocuments(nube, doc()).preferences.startDayOfMonth).toBe(25);
  expect(mergeDocuments(doc(), nube).preferences.startDayOfMonth).toBe(25);
});
