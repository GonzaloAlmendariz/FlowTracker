// La guía: cuándo toca, qué guarda y que restablecer el perfil la vuelve a abrir.
import { expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { STARTER_FIXED, firstStepsStage, houseFixedExpenses, needsFirstStepsGuide } from "../../data/firstSteps";
import { accountBalance } from "../../data/selectors";
import { demoDocument, seedHouseholdDocument } from "../../data/model";
import { isValidDocumentShape } from "../../data/schema";
import { recurringTargetFor } from "../../data/subcategoria";
import { todayISO } from "../../data/dates";
// @ts-expect-error guion sin tipos: los libros inventados de Ana, Rocco y la casa
import { muestra } from "../../../scripts/lib/muestra.mjs";

const doc = (s: FlowStore) => s.getSnapshot().document;
const sueldo = { label: "Sueldo", type: "income", amountMinor: 320_000, dueDay: 31, accountId: "acc-bank" } as const;
const alquiler = { label: "Alquiler", type: "expense", amountMinor: 90_000, accountId: "acc-bank", categoryId: "rent", fixedPayment: true } as const;

it("sólo toca con la pregunta pendiente y sin movimientos", () => {
  const s = new FlowStore(new MemoryAdapter());
  expect(needsFirstStepsGuide(doc(s))).toBe(true);
  expect(needsFirstStepsGuide(seedHouseholdDocument("c", 1, "2026-12-21"))).toBe(false);
  expect(needsFirstStepsGuide(demoDocument("d", 1, "2026-12-21"))).toBe(false);
  s.addMovement({ kind: "expense", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500, date: todayISO() } as never);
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

it("empezar de nuevo la vuelve a ofrecer, y deshacerlo la quita", () => {
  const s = new FlowStore(new MemoryAdapter());
  s.completeFirstSteps({ balances: [{ id: "acc-bank", balanceMinor: 150_000 }], rules: [sueldo, alquiler] });
  s.startOver();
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

it("con casa: empezar de nuevo no la toca, el aporte sigue y sus gastos no se vuelven a pedir", () => {
  const guardado = new MemoryAdapter();
  for (const [clave, valor] of Object.entries(muestra({ perfil: "personal", ciclos: 3, hoy: todayISO() }))) guardado.write(clave, JSON.stringify(valor));
  const s = new FlowStore(guardado);
  const casa = () => JSON.stringify(s.documentOf("casa"));
  const aportes = () => s.householdCashEvents(todayISO(), 45, "PEN");
  const antes = { casa: casa(), aportes: aportes() };
  expect(antes.aportes.length).toBeGreaterThan(0);

  expect(s.startOver()).toBe(true);
  expect(needsFirstStepsGuide(doc(s))).toBe(true);
  expect({ casa: casa(), aportes: aportes() }).toEqual(antes);
  const { labels, covered } = houseFixedExpenses(s.documentOf("casa")!);
  expect(labels).toEqual(["Alquiler", "Internet", "Luz", "Agua"]);
  expect(STARTER_FIXED.filter((fijo) => !covered.has(fijo.id)).map((fijo) => fijo.id)).toEqual(["celular", "suscripciones"]);

  s.completeFirstSteps({ balances: [{ id: "acc-bank", balanceMinor: 150_000 }], rules: [sueldo] });
  expect({ casa: casa(), aportes: aportes() }).toEqual(antes);
  s.undo(); s.undo();
  expect({ casa: casa(), aportes: aportes() }).toEqual(antes);
});

it("un gasto de la casa terminado o borrado no cuenta como pagado por ella", () => {
  const casa = seedHouseholdDocument("c", 1, "2026-12-21");
  const regla = { ...doc(new FlowStore(new MemoryAdapter())).recurringRules[0], id: "r", updatedAt: 1, label: "Recibo de luz", type: "expense" as const, amountMinor: 8_000, cadence: "monthly" as const, dueDay: 5, startDate: "2026-01-01" };
  const con = (extra: object) => [...houseFixedExpenses({ ...casa, recurringRules: [{ ...regla, ...extra }] }, "2026-12-21").covered];
  expect(con({})).toEqual(["luz"]);
  expect(con({ endDate: "2026-11-05" })).toEqual([]);
  expect(con({ deletedAt: 2 })).toEqual([]);
});
