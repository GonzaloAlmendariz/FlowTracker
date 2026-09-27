/* Editar un movimiento desde el formulario reescribía el movimiento con lo
 * que el formulario emite (`{ ...input }`): todo campo que el formulario no
 * conoce se perdía. Corregir la nota de una lavadora comprada en 12 cuotas
 * para la casa borraba las cuotas y el medio de pago; editar un sueldo
 * confirmado con «Llegó» lo desconfirmaba; la marca de revisado se esfumaba.
 * Lo que el formulario SÍ controla (etiquetas, nota, cuotas de tarjeta…) debe
 * poder vaciarse igual que antes. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import type { MovementInput } from "../../data/validate";

const fresh = () => new FlowStore(new MemoryAdapter());
const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;
/** Lo que emite el formulario para un gasto con débito: estas claves siempre
 *  están, aunque valgan `undefined` (ver `buildMovementInput`). */
const delFormulario = (extra: Partial<Record<string, unknown>> = {}) => ({
  ...gasto, time: undefined, note: "corregida", paymentMedium: undefined, instrumentId: undefined, splits: undefined,
  reimbursable: undefined, owedBy: undefined, refundOf: undefined, recurringRuleId: undefined, paidBy: undefined, split: undefined, tags: undefined, ...extra
}) as unknown as MovementInput;

describe("editar sin perder lo que el formulario no conoce", () => {
  it("la marca de revisado sobrevive a corregir la nota", () => {
    const s = fresh();
    s.addMovement(gasto);
    const id = s.getSnapshot().document.movements[0].id;
    s.markReviewed([id]);

    expect(s.editMovement(id, delFormulario())).toBe(true);

    const m = s.getSnapshot().document.movements[0];
    expect(m.note).toBe("corregida");
    expect(m.reviewedAt).toBeTypeOf("number");
  });

  it("un ingreso confirmado con «Llegó» sigue confirmado, con su bruto y su retención", () => {
    const s = fresh();
    const doc = s.getSnapshot().document;
    const sourceId = doc.incomeSources[0].id;
    s.addMovement({ kind: "income", amountMinor: 276_000, date: "2026-07-01", accountId: "acc-bank", sourceId, recurringRuleId: "regla-sueldo", grossAmountMinor: 300_000, withholdingMinor: 24_000 } as MovementInput);
    const id = s.getSnapshot().document.movements[0].id;

    const delForm = { kind: "income", amountMinor: 276_000, date: "2026-07-01", time: undefined, note: "sueldo julio", accountId: "acc-bank", sourceId, paymentMedium: undefined, instrumentId: undefined, incomeKind: undefined, extraordinary: undefined, tags: undefined } as unknown as MovementInput;
    expect(s.editMovement(id, delForm)).toBe(true);

    expect(s.getSnapshot().document.movements[0]).toMatchObject({ note: "sueldo julio", recurringRuleId: "regla-sueldo", grossAmountMinor: 300_000, withholdingMinor: 24_000 });
  });

  it("el gasto de la casa en cuotas conserva el reparto en ciclos y el medio", () => {
    const s = fresh();
    const mine = s.getSnapshot().registry.activeProfileId;
    s.createProfile("Rocco", "personal");
    const rocco = s.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
    s.createProfile("Casa", "shared", [mine, rocco]);
    const casa = s.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    s.switchProfile(mine);
    const cat = s.householdCategories(casa)[0].id;
    expect(s.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: mine, amountMinor: 120_000, date: "2026-09-10", sharedCategoryId: cat, behavior: "flexible",
      shareMedium: true, installments: { count: 12, startMonth: "2026-09" }, instrument: { method: "debit", accountId: "acc-bank" } } as never)).toBe(true);
    s.switchProfile(casa);
    const antes = s.getSnapshot().document.movements.find((m) => m.kind === "expense") as Extract<ReturnType<typeof s.getSnapshot>["document"]["movements"][number], { kind: "expense" }>;
    expect(antes.householdSpread).toBeTruthy();
    const { id: _i, createdAt: _c, updatedAt: _u, deletedAt: _d, householdSpread: _h, paidWith: _p, linkId: _l, reviewedAt: _r, ...visibles } = antes as never as Record<string, unknown>;

    expect(s.editMovement(antes.id, { ...visibles, note: "Lavadora (nota corregida)" } as MovementInput)).toBe(true);

    const despues = s.getSnapshot().document.movements.find((m) => m.id === antes.id) as typeof antes;
    expect(despues.note).toBe("Lavadora (nota corregida)");
    expect(despues.householdSpread).toEqual(antes.householdSpread);
    expect(despues.paidWith).toEqual(antes.paidWith);
  });

  it("lo que el formulario controla se sigue pudiendo vaciar", () => {
    const s = fresh();
    s.addMovement({ ...gasto, tags: ["viaje"], note: "Taxi" });
    const id = s.getSnapshot().document.movements[0].id;

    expect(s.editMovement(id, delFormulario({ note: undefined }))).toBe(true);

    const m = s.getSnapshot().document.movements[0];
    expect(m.tags).toBeUndefined();
    expect(m.note).toBeUndefined();
  });

  it("pasar un gasto de tarjeta a débito no arrastra la tarjeta ni sus cuotas", () => {
    const s = fresh();
    expect(s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", closingDay: 15, dueDay: 5 })).toBe(true);
    s.addMovement({ kind: "expense", date: "2026-07-03", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "food", behavior: "flexible", amountMinor: 1_500, installments: { count: 3, startMonth: "2026-07" } } as MovementInput);
    const id = s.getSnapshot().document.movements[0].id;

    expect(s.editMovement(id, delFormulario())).toBe(true);

    const m = s.getSnapshot().document.movements[0] as unknown as Record<string, unknown>;
    expect(m.paymentMethod).toBe("debit");
    expect(m.cardId).toBeUndefined();
    expect(m.installments).toBeUndefined();
  });
});
