/* U1 · Editar un movimiento de una cuenta ARCHIVADA (o de una tarjeta
 * retirada) lo cambiaba de cuenta: las opciones del diálogo sólo traían las
 * activas, el diálogo no encontraba la del movimiento y caía a la primera.
 * Guardar sin tocar nada movía el gasto a otra cuenta. */
import { describe, expect, it } from "vitest";
import { accountOptions, cardOptions } from "../display";
import { emptyDoc, account } from "../../data/__tests__/helpers";
import type { CreditCard, ProfileDocument } from "../../data/model";

const tarjeta = (id: string, archived = false) => ({ id, name: `Visa ${id}`, currency: "PEN", closingDay: 20, dueDay: 5, updatedAt: 1, ...(archived ? { archived: true } : {}) }) as unknown as CreditCard;
const doc = (): ProfileDocument => emptyDoc({
  accounts: [account("activa"), { ...account("vieja"), archived: true }],
  creditCards: [tarjeta("nueva"), tarjeta("retirada", true)]
} as Partial<ProfileDocument>);

describe("las opciones al editar incluyen la cuenta del movimiento aunque esté archivada", () => {
  it("para un movimiento nuevo, sólo las activas", () => {
    expect(accountOptions(doc()).map((o) => o.id)).toEqual(["activa"]);
    expect(cardOptions(doc()).map((o) => o.id)).toEqual(["nueva"]);
  });

  it("al editar, la archivada del movimiento aparece, marcada", () => {
    const cuentas = accountOptions(doc(), { accountId: "vieja" });
    expect(cuentas.map((o) => o.id)).toEqual(["activa", "vieja"]);
    expect(cuentas[1]).toMatchObject({ archived: true });
    expect(cuentas[1].name).toMatch(/archivada/);

    const tarjetas = cardOptions(doc(), { cardId: "retirada" });
    expect(tarjetas.map((o) => o.id)).toEqual(["nueva", "retirada"]);
    expect(tarjetas[1]).toMatchObject({ archived: true });
    expect(tarjetas[1].name).toMatch(/retirada/);
  });
});

describe("guardar la edición conservando la cuenta archivada", () => {
  it("el store la acepta: cambiar el monto no obliga a mover el gasto", async () => {
    const { FlowStore } = await import("../store");
    const { MemoryAdapter } = await import("../../data/repository");
    const s = new FlowStore(new MemoryAdapter());
    expect(s.addMovement({ kind: "expense", amountMinor: 1_000, date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible" })).toBe(true);
    const id = s.getSnapshot().document.movements[0].id;
    s.removeAccount("acc-bank", { emptied: true }); // con movimientos, se archiva en vez de borrarse
    expect(s.getSnapshot().document.accounts.find((a) => a.id === "acc-bank")?.archived).toBe(true);
    expect(s.editMovement(id, { kind: "expense", amountMinor: 2_000, date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible" })).toBe(true);
    expect(s.getSnapshot().document.movements.find((m) => m.id === id)).toMatchObject({ accountId: "acc-bank", amountMinor: 2_000 });
  });
});

describe("la excepción es sólo para lo que el movimiento ya usaba", () => {
  it("cambiar a OTRA cuenta archivada sigue rechazado", async () => {
    const { FlowStore } = await import("../store");
    const { MemoryAdapter } = await import("../../data/repository");
    const s = new FlowStore(new MemoryAdapter());
    const cuentas = s.getSnapshot().document.accounts.map((a) => a.id);
    const otra = cuentas.find((id) => id !== "acc-bank")!;
    s.addMovement({ kind: "expense", amountMinor: 500, date: "2026-07-02", paymentMethod: "debit", accountId: otra, categoryId: "food", behavior: "flexible" });
    s.removeAccount(otra, { emptied: true }); // tiene un movimiento: queda archivada
    s.addMovement({ kind: "expense", amountMinor: 1_000, date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible" });
    const id = s.getSnapshot().document.movements.find((m) => m.amountMinor === 1_000)!.id;
    expect(s.editMovement(id, { kind: "expense", amountMinor: 1_000, date: "2026-07-03", paymentMethod: "debit", accountId: otra, categoryId: "food", behavior: "flexible" })).toBe(false);
  });
});
