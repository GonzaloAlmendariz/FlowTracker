/* Guardar un formulario abierto cuando otro aparato ya eliminó lo que edita: la app
 * decía que sí y se perdía lo escrito (R-07). Y archivar, deshacer y archivar (R-26). */
import { describe, expect, it } from "vitest";
import { accountBalance } from "../../data/selectors";
import { MemoryAdapter } from "../../data/repository";
import { mergeDocuments } from "../../sync/merge";
import type { ProfileDocument, SyncArrayKey, Versioned } from "../../data/model";
import { FlowStore } from "../store";

const nuevo = () => {
  const s = new FlowStore(new MemoryAdapter());
  const doc = s.getSnapshot().document;
  s.upsertLoan({ id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-11-01" });
  s.upsertGoal({ id: "viaje", name: "Viaje", currency: "PEN", funding: "earmark", targetAmountMinor: 1_000, backingAccountId: doc.accounts[0]!.id });
  s.upsertInstrument({ id: "yape", name: "Yape" });
  s.upsertCategoryGroup({ id: "grupo", name: "Grupo" });
  s.upsertCategory({ id: "peaje", name: "Peaje", groupId: doc.categoryGroups[0]!.id });
  s.upsertIncomeSource({ id: "extra", name: "Extra" });
  s.upsertRecurringRule({ id: "luz", label: "Luz", type: "expense", amountMinor: 5_000, categoryId: doc.categories[0]!.id, accountId: doc.accounts[0]!.id, paymentMethod: "debit", cadence: "monthly", dueDay: 5, startDate: "2026-11-01", behavior: "fixed" });
  return s;
};

describe("lo que otro aparato eliminó no se guarda en silencio", () => {
  it.each<[string, SyncArrayKey, string, (s: FlowStore) => boolean]>([
    ["préstamo", "loans", "auto", (s) => s.upsertLoan({ id: "auto", name: "Otro", currency: "PEN" })],
    ["ahorro", "savingsGoals", "viaje", (s) => s.upsertGoal({ id: "viaje", name: "Otro", currency: "PEN" })],
    ["medio de pago", "paymentInstruments", "yape", (s) => s.upsertInstrument({ id: "yape", name: "Otro" })],
    ["categoría", "categoryGroups", "grupo", (s) => s.upsertCategoryGroup({ id: "grupo", name: "Otro" })],
    ["subcategoría", "categories", "peaje", (s) => s.upsertCategory({ id: "peaje", name: "Otro" })],
    ["categoría de ingreso", "incomeSources", "extra", (s) => s.upsertIncomeSource({ id: "extra", name: "Otro" })],
    ["fijo", "recurringRules", "luz", (s) => s.upsertRecurringRule({ id: "luz", label: "Otro", type: "expense" })]
  ])("%s", (_que, lista, id, guardar) => {
    const s = nuevo();
    const doc = s.getSnapshot().document;
    const t = Date.now() + 5;
    const remoto = { ...doc, meta: { ...doc.meta, updatedAt: t }, [lista]: (doc[lista] as Versioned[]).map((r) => (r.id === id ? { ...r, deletedAt: t, updatedAt: t } : r)) } as ProfileDocument;
    expect(s.adoptRemoteDocument(doc.profileId, remoto)).toBe(true);
    expect(guardar(s)).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/ya se eliminó/);
  });
});

it("archivar, deshacer y archivar de nuevo traslada el saldo una sola vez entre dos aparatos", async () => {
  const espera = () => new Promise((r) => setTimeout(r, 3));
  const tel = nuevo();
  const yo = tel.getSnapshot().document.profileId;
  tel.upsertAccount({ id: "caja", name: "Caja", currency: "PEN", kind: "bank", openingBalanceMinor: 20_000, openingAsOf: "2026-11-01" });
  tel.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 0, openingAsOf: "2026-11-01" });
  const pc = new FlowStore(new MemoryAdapter());
  expect(pc.restoreFile(structuredClone(tel.exportEverything()))).not.toBeNull();
  await espera();
  expect(tel.removeAccount("caja", { transferTo: "sueldo" })).toBe(true);
  await espera();
  expect(pc.removeAccount("caja", { transferTo: "sueldo" })).toBe(true);
  await espera();
  expect(pc.undo()).toBe(true);
  await espera();
  expect(pc.removeAccount("caja", { transferTo: "sueldo" })).toBe(true);
  const junto = mergeDocuments(tel.documentOf(yo)!, pc.documentOf(yo)!);
  expect([accountBalance(junto, "caja"), accountBalance(junto, "sueldo")]).toEqual([0, 20_000]);
});
