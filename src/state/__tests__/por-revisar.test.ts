/* Registrar en tres toques y ordenar después (2026-12-12).
 *
 * El formulario corto guarda monto, categoría y lo que la app ya sabía
 * (hoy, la última cuenta). Si le falta un dato cae en Inicio › Por revisar,
 * donde se confirma la categoría, se pasa a la casa o se da por revisado; y ahí
 * mismo se reparte lo «sin registrar» que dejó un punto de partida. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, accountCheckpointViews, cardCheckpointViews, cardDebt, quickCaptureInbox, unrecordedGaps } from "../../data/selectors";
import { buildMovementInput, type MovementForm } from "../display";
import { addDays, todayISO } from "../../data/dates";

const HOY = todayISO();
const nuevo = () => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = store.getSnapshot().document;
  const original = doc.accounts.find((a) => a.deletedAt == null)!;
  const cuenta = original.id;
  // El libro existe desde hace meses: lo de antes del punto de partida cabe en él.
  store.upsertAccount({ ...original, openingAsOf: addDays(HOY, -120) });
  const [cat1, cat2] = doc.categories.filter((c) => c.deletedAt == null).map((c) => c.id);
  return { store, cuenta, cat1: cat1!, cat2: cat2! };
};
/* El mismo libro sin esas subcategorías: sus gastos quedan con un dato pendiente. */
const sin = (store: FlowStore, ...ids: string[]) => {
  const doc = store.getSnapshot().document;
  return { ...doc, categories: doc.categories.filter((category) => !ids.includes(category.id)) };
};
const form = (over: Partial<MovementForm>): MovementForm => ({
  description: "", amount: "12.50", type: "expense", behavior: "flexible", categoryId: "", date: HOY, paymentMethod: "debit", accountId: "", cardId: "", recurrence: "none", ...over
});

describe("el formulario corto", () => {
  it("marca el gasto como registro rápido, y sólo cuando lo es", () => {
    const { store, cuenta, cat1 } = nuevo();
    const doc = store.getSnapshot().document;
    const rapido = buildMovementInput(form({ categoryId: cat1, accountId: cuenta, quickCapture: true }), doc);
    const completo = buildMovementInput(form({ categoryId: cat1, accountId: cuenta }), doc);
    expect(rapido).toMatchObject({ quickCapture: true });
    expect("quickCapture" in completo).toBe(false);
  });

  it("editarlo después no borra la marca ni lo saca de la bandeja", () => {
    const { store, cuenta, cat1, cat2 } = nuevo();
    const doc = store.getSnapshot().document;
    expect(store.addMovement(buildMovementInput(form({ categoryId: cat1, accountId: cuenta, quickCapture: true }), doc) as never)).toBe(true);
    const id = store.getSnapshot().document.movements[0]!.id;
    expect(store.editMovement(id, buildMovementInput(form({ categoryId: cat2, accountId: cuenta, description: "Taxi" }), store.getSnapshot().document) as never)).toBe(true);
    expect(quickCaptureInbox(sin(store, cat1, cat2)).map((m) => m.id)).toEqual([id]);
  });
});

describe("Por revisar", () => {
  it("un gasto con todos sus datos no entra, aunque no lleve descripción", () => {
    const { store, cuenta, cat1 } = nuevo();
    expect(store.addMovement({ kind: "expense", amountMinor: 1_000, date: HOY, paymentMethod: "debit", accountId: cuenta, categoryId: cat1, behavior: "flexible", quickCapture: true } as never)).toBe(true);
    expect(quickCaptureInbox(store.getSnapshot().document)).toHaveLength(0);
    expect(quickCaptureInbox(sin(store, cat1))).toHaveLength(1);
  });

  it("lista sólo lo rápido sin revisar; lo de antes no inunda la bandeja", () => {
    const { store, cuenta, cat1 } = nuevo();
    const base = { kind: "expense", amountMinor: 1_000, date: HOY, paymentMethod: "debit", accountId: cuenta, categoryId: cat1, behavior: "flexible" } as const;
    store.addMovement(base);
    store.addMovement({ ...base, quickCapture: true } as never);
    store.addMovement({ ...base, quickCapture: true, date: addDays(HOY, -1) } as never);
    const bandeja = quickCaptureInbox(sin(store, cat1));
    expect(bandeja).toHaveLength(2);
    expect(bandeja[0]!.date).toBe(HOY);
    expect(store.markReviewed([bandeja[0]!.id])).toBe(true);
    expect(quickCaptureInbox(sin(store, cat1))).toHaveLength(1);
  });

  it("cambiar la categoría en otra parte la conserva en la bandeja", () => {
    const { store, cuenta, cat1, cat2 } = nuevo();
    store.addMovement({ kind: "expense", amountMinor: 1_000, date: HOY, paymentMethod: "debit", accountId: cuenta, categoryId: cat1, behavior: "flexible", quickCapture: true } as never);
    const id = store.getSnapshot().document.movements[0]!.id;
    expect(store.recategorizeMovement(id, cat2)).toBe(true);
    const m = store.getSnapshot().document.movements.find((x) => x.id === id && x.deletedAt == null)!;
    expect(m).toMatchObject({ categoryId: cat2, quickCapture: true });
    expect(quickCaptureInbox(sin(store, cat1, cat2))).toHaveLength(1);
  });

  it("elegir la categoría desde la bandeja la confirma, en un solo deshacer", () => {
    const { store, cuenta, cat1, cat2 } = nuevo();
    store.addMovement({ kind: "expense", amountMinor: 1_000, date: HOY, paymentMethod: "debit", accountId: cuenta, categoryId: cat1, behavior: "flexible", quickCapture: true } as never);
    const id = store.getSnapshot().document.movements[0]!.id;
    expect(store.recategorizeMovement(id, cat2, { review: true })).toBe(true);
    expect(quickCaptureInbox(sin(store, cat1))).toHaveLength(0);
    expect(store.undo()).toBe(true);
    expect(quickCaptureInbox(sin(store, cat1))[0]).toMatchObject({ id, categoryId: cat1 });
  });
});

describe("repartir lo sin registrar", () => {
  const conPausa = () => {
    const ctx = nuevo();
    const { store, cuenta, cat1 } = ctx;
    store.addMovement({ kind: "income", amountMinor: 200_000, date: addDays(HOY, -60), accountId: cuenta, sourceId: store.getSnapshot().document.incomeSources[0]!.id } as never);
    store.addMovement({ kind: "expense", amountMinor: 10_000, date: addDays(HOY, -59), paymentMethod: "debit", accountId: cuenta, categoryId: cat1, behavior: "flexible" });
    // La app cree que quedan 1 900; el banco dice 1 500: 400 salieron sin registrar.
    expect(store.retakeFrom({ accounts: [{ id: cuenta, balanceMinor: 150_000 }] })).toBe(true);
    return ctx;
  };

  it("la bandeja ve lo que salió de la cuenta sin registrar", () => {
    const { store, cuenta } = conPausa();
    const [gap] = unrecordedGaps(store.getSnapshot().document);
    expect(gap).toMatchObject({ kind: "account", entityId: cuenta, amountMinor: 40_000, date: HOY, spendDate: addDays(HOY, -1) });
  });

  it("un gasto repartido achica la diferencia y no mueve el saldo de hoy", () => {
    const { store, cuenta, cat2 } = conPausa();
    const gap = unrecordedGaps(store.getSnapshot().document)[0]!;
    expect(store.distributeUnrecorded(gap.id, [{ categoryId: cat2, amountMinor: 25_000, note: "Mercado" }])).toBe(true);
    const doc = store.getSnapshot().document;
    expect(accountBalance(doc, cuenta)).toBe(150_000);
    expect(accountCheckpointViews(doc, cuenta)[0]!.gapMinor).toBe(-15_000);
    expect(unrecordedGaps(doc)[0]!.amountMinor).toBe(15_000);
    const nuevoGasto = doc.movements[0]!;
    expect(nuevoGasto).toMatchObject({ date: addDays(HOY, -1), categoryId: cat2, note: "Mercado" });
    expect(nuevoGasto.reviewedAt).toBeTypeOf("number");
    // Un deshacer lo devuelve.
    expect(store.undo()).toBe(true);
    expect(unrecordedGaps(store.getSnapshot().document)[0]!.amountMinor).toBe(40_000);
  });

  it("no reparte más de lo que falta, y repartirlo entero lo saca de la bandeja", () => {
    const { store, cat2 } = conPausa();
    const gap = unrecordedGaps(store.getSnapshot().document)[0]!;
    expect(store.distributeUnrecorded(gap.id, [{ categoryId: cat2, amountMinor: 40_001 }])).toBe(false);
    expect(store.distributeUnrecorded(gap.id, [{ categoryId: cat2, amountMinor: 30_000 }, { categoryId: cat2, amountMinor: 10_000 }])).toBe(true);
    expect(unrecordedGaps(store.getSnapshot().document)).toHaveLength(0);
  });

  it("«dejarlo así» lo saca de la bandeja sin tocar la diferencia", () => {
    const { store, cuenta } = conPausa();
    const gap = unrecordedGaps(store.getSnapshot().document)[0]!;
    expect(store.settleUnrecorded(gap.checkpointId)).toBe(true);
    const doc = store.getSnapshot().document;
    expect(unrecordedGaps(doc)).toHaveLength(0);
    expect(accountCheckpointViews(doc, cuenta)[0]!.gapMinor).toBe(-40_000);
  });

  it("en una tarjeta, la deuda que subió sin registrar se reparte en consumos", () => {
    const { store, cat2 } = nuevo();
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 4, dueDay: 1, openingAsOf: addDays(HOY, -120) })).toBe(true);
    const tarjeta = store.getSnapshot().document.creditCards[0]!.id;
    expect(store.retakeFrom({ cards: [{ id: tarjeta, debtMinorByCurrency: { PEN: 30_000 } }] })).toBe(true);
    const gap = unrecordedGaps(store.getSnapshot().document)[0]!;
    expect(gap).toMatchObject({ kind: "card", amountMinor: 30_000, currency: "PEN" });
    expect(store.distributeUnrecorded(gap.id, [{ categoryId: cat2, amountMinor: 12_000 }])).toBe(true);
    const doc = store.getSnapshot().document;
    expect(cardDebt(doc, tarjeta)).toBe(30_000);
    expect(cardCheckpointViews(doc, tarjeta)[0]!.gapMinor).toBe(18_000);
  });

  it("en una tarjeta de dos monedas, cada diferencia se reparte en la suya", () => {
    const { store, cat2 } = nuevo();
    expect(store.upsertCard({ name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 500_000, closingDay: 4, dueDay: 1, openingAsOf: addDays(HOY, -120) })).toBe(true);
    const tarjeta = store.getSnapshot().document.creditCards[0]!.id;
    expect(store.retakeFrom({ cards: [{ id: tarjeta, debtMinorByCurrency: { PEN: 30_000, USD: 5_000 } }] })).toBe(true);
    const gaps = unrecordedGaps(store.getSnapshot().document);
    expect(gaps.map((g) => g.currency).sort()).toEqual(["PEN", "USD"]);
    expect(new Set(gaps.map((g) => g.id)).size).toBe(2);
    const usd = gaps.find((g) => g.currency === "USD")!;
    expect(store.distributeUnrecorded(usd.id, [{ categoryId: cat2, amountMinor: 5_000 }])).toBe(true);
    const doc = store.getSnapshot().document;
    expect(doc.movements[0]).toMatchObject({ cardCurrency: "USD", amountMinor: 5_000 });
    expect(unrecordedGaps(doc).map((g) => g.currency)).toEqual(["PEN"]);
  });

  it("un punto de partida del mismo día de apertura no tiene víspera donde repartir", () => {
    const { store, cat1 } = nuevo();
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 4, dueDay: 1, openingAsOf: HOY })).toBe(true);
    const tarjeta = store.getSnapshot().document.creditCards[0]!.id;
    expect(store.retakeFrom({ cards: [{ id: tarjeta, debtMinorByCurrency: { PEN: 30_000 } }] })).toBe(true);
    expect(unrecordedGaps(store.getSnapshot().document)).toHaveLength(0);
    void cat1;
  });

  it("una plata que entró sin registrar no se ofrece como gasto", () => {
    const { store, cuenta } = nuevo();
    expect(store.retakeFrom({ accounts: [{ id: cuenta, balanceMinor: 50_000 }] })).toBe(true);
    expect(unrecordedGaps(store.getSnapshot().document)).toHaveLength(0);
  });
});

describe("era de la casa", () => {
  const conCasa = () => {
    const store = new FlowStore(new MemoryAdapter());
    const mine = store.getSnapshot().registry.activeProfileId;
    store.createProfile("Casa", "shared", [mine]);
    const casaId = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    store.switchProfile(casaId);
    store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine] });
    const catCasa = store.householdCategories(casaId)[0]!.id;
    store.switchProfile(mine);
    const doc = store.getSnapshot().document;
    const cuenta = doc.accounts.find((a) => a.deletedAt == null)!.id;
    const cat = doc.categories.find((c) => c.deletedAt == null)!.id;
    store.addMovement({ kind: "income", amountMinor: 100_000, date: addDays(HOY, -2), accountId: cuenta, sourceId: doc.incomeSources[0]!.id } as never);
    expect(store.addMovement({ kind: "expense", amountMinor: 4_500, date: HOY, time: "13:05", paymentMethod: "debit", accountId: cuenta, categoryId: cat, behavior: "flexible", quickCapture: true } as never)).toBe(true);
    const id = store.getSnapshot().document.movements[0]!.id;
    return { store, mine, casaId, catCasa, cuenta, id };
  };

  it("pasa a la casa con sus piernas, sale de la bandeja, y la cuenta sigue bajando lo mismo", () => {
    const { store, casaId, catCasa, cuenta, id } = conCasa();
    const antes = accountBalance(store.getSnapshot().document, cuenta);
    expect(store.moveExpenseToHousehold(id, { sharedProfileId: casaId, sharedCategoryId: catCasa })).toBe(true);
    const doc = store.getSnapshot().document;
    expect(doc.movements.find((m) => m.id === id)!.deletedAt).toBeTypeOf("number");
    expect(quickCaptureInbox(doc)).toHaveLength(0);
    expect(accountBalance(doc, cuenta)).toBe(antes);
    const casa = store.documentOf(casaId)!;
    expect(casa.movements.some((m) => m.kind === "expense" && m.amountMinor === 4_500 && m.categoryId === catCasa && m.deletedAt == null)).toBe(true);
  });

  it("un solo deshacer devuelve los dos libros", () => {
    const { store, casaId, catCasa, cuenta, id } = conCasa();
    const antes = accountBalance(store.getSnapshot().document, cuenta);
    expect(store.moveExpenseToHousehold(id, { sharedProfileId: casaId, sharedCategoryId: catCasa })).toBe(true);
    expect(store.undo()).toBe(true);
    const doc = store.getSnapshot().document;
    expect(doc.movements.find((m) => m.id === id)!.deletedAt).toBeUndefined();
    expect(doc.movements.filter((m) => m.linkId && m.deletedAt == null)).toHaveLength(0);
    expect(store.documentOf(casaId)!.movements.filter((m) => m.linkId && m.deletedAt == null)).toHaveLength(0);
    expect(accountBalance(doc, cuenta)).toBe(antes);
  });

  it("si un punto de partida ya lo resumía, pasarlo a la casa no mueve el saldo", () => {
    const { store, casaId, catCasa, cuenta, id } = conCasa();
    expect(store.retakeFrom({ accounts: [{ id: cuenta, balanceMinor: 77_700 }] })).toBe(true);
    expect(store.moveExpenseToHousehold(id, { sharedProfileId: casaId, sharedCategoryId: catCasa })).toBe(true);
    expect(accountBalance(store.getSnapshot().document, cuenta)).toBe(77_700);
  });

  it("no pasa dos veces ni toca un gasto repartido", () => {
    const { store, casaId, catCasa, id } = conCasa();
    expect(store.moveExpenseToHousehold(id, { sharedProfileId: casaId, sharedCategoryId: catCasa })).toBe(true);
    expect(store.moveExpenseToHousehold(id, { sharedProfileId: casaId, sharedCategoryId: catCasa })).toBe(false);
  });
});
