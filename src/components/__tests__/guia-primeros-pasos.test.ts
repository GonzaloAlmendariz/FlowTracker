// La guía: cuándo toca, qué guarda y que restablecer el perfil la vuelve a abrir.
import { expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { STARTER_FIXED, firstStepsStage, needsFirstStepsGuide } from "../../data/firstSteps";
import { accountBalance } from "../../data/selectors";
import { demoDocument, seedHouseholdDocument } from "../../data/model";
import { isValidDocumentShape } from "../../data/schema";
import { recurringTargetFor } from "../../data/subcategoria";
import { todayISO } from "../../data/dates";

const doc = (s: FlowStore) => s.getSnapshot().document;
const sueldo = { label: "Sueldo", type: "income", amountMinor: 320_000, dueDay: 31, accountId: "acc-bank" } as const;
const alquiler = { label: "Alquiler", type: "expense", amountMinor: 90_000, accountId: "acc-bank", categoryId: "rent", fixedPayment: true } as const;

it("sólo toca en un perfil en blanco que estrena la app", () => {
  const s = new FlowStore(new MemoryAdapter());
  expect(needsFirstStepsGuide(doc(s))).toBe(true);
  expect(needsFirstStepsGuide(seedHouseholdDocument("c", 1, "2026-12-21"))).toBe(false);
  expect(needsFirstStepsGuide(demoDocument("d", 1, "2026-12-21"))).toBe(false);
  s.upsertRecurringRule(sueldo);
  expect(needsFirstStepsGuide(doc(s))).toBe(false);
});

it("guarda saldos, medios, sueldo y fijos en un acto que un Deshacer quita entero", () => {
  const s = new FlowStore(new MemoryAdapter());
  const yape = doc(s).paymentInstruments!.find((medio) => medio.legacyMedium === "yape")!.id;
  expect(s.completeFirstSteps({ balances: [{ id: "acc-bank", balanceMinor: 150_000 }], wallets: { instrumentIds: [yape], accountId: "acc-bank" }, rules: [sueldo, alquiler] })).toBe(true);
  expect(isValidDocumentShape(doc(s))).toBe(true);
  expect(accountBalance(doc(s), "acc-bank")).toBe(150_000);
  expect(doc(s).recurringRules.map((regla) => regla.label)).toEqual(["Sueldo", "Alquiler"]);
  expect(doc(s).movements).toEqual([]);
  expect(needsFirstStepsGuide(doc(s))).toBe(false);
  s.undo();
  expect(doc(s).recurringRules.filter((regla) => regla.deletedAt == null)).toEqual([]);
  expect(accountBalance(doc(s), "acc-bank")).toBe(0);
});

it("todo omitido no afirma un saldo de cero ni vuelve a preguntar", () => {
  const s = new FlowStore(new MemoryAdapter());
  expect(s.completeFirstSteps({ balances: [], rules: [] })).toBe(true);
  expect(needsFirstStepsGuide(doc(s))).toBe(false);
  expect(firstStepsStage(doc(s))).toBe("spent");
});

it("restablecer el perfil la vuelve a ofrecer, y deshacerlo la quita", () => {
  const s = new FlowStore(new MemoryAdapter());
  s.completeFirstSteps({ balances: [{ id: "acc-bank", balanceMinor: 150_000 }], rules: [sueldo, alquiler] });
  s.resetActiveToSeed();
  expect(needsFirstStepsGuide(doc(s))).toBe(true);
  s.undo();
  expect(needsFirstStepsGuide(doc(s))).toBe(false);
  expect(accountBalance(doc(s), "acc-bank")).toBe(150_000);
});

it("cada gasto fijo que ofrece la guía tiene su subcategoría", () => {
  const d = doc(new FlowStore(new MemoryAdapter()));
  for (const { label, subcategory } of STARTER_FIXED) {
    const id = recurringTargetFor(d, subcategory, "expense", todayISO());
    expect(d.categories.find((sub) => sub.id === id)?.name, label).toBe(subcategory);
  }
  expect(recurringTargetFor(d, "Sueldo", "income", todayISO())).not.toBe("");
});
