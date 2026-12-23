// Por cobrar (Gonzalo, 2026-09-26: «¿a quién le voy a cobrar?»): el gasto dice a
// quién, y «Registrar devolución» es una devolución del gasto, no un ingreso.
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, receivables, totals } from "../../data/selectors";

const freshStore = () => new FlowStore(new MemoryAdapter());
const cine = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 4_800, note: "Cine", reimbursable: true, owedBy: "Rocco" } as const;

describe("settleReceivable", () => {
  it("guarda a quién se le cobra y lo lista con su nombre", () => {
    const s = freshStore();
    expect(s.addMovement(cine)).toBe(true);
    expect(receivables(s.getSnapshot().document)[0]).toMatchObject({ owedBy: "Rocco", pendingMinor: 4_800 });
  });

  it("«Registrar devolución» baja lo pendiente, devuelve la plata a la cuenta y no es un ingreso", () => {
    const s = freshStore();
    s.addMovement(cine);
    const id = s.getSnapshot().document.movements[0].id;
    const before = s.getSnapshot().document;
    const balanceBefore = accountBalance(before, "acc-bank");
    const incomeBefore = totals(before, "2026-07").incomeMinor;

    expect(s.settleReceivable(id, { accountId: "acc-bank", amountMinor: 3_000, date: "2026-07-05" })).toBe(true);
    const doc = s.getSnapshot().document;
    expect(receivables(doc)[0]).toMatchObject({ repaidMinor: 3_000, pendingMinor: 1_800 });
    expect(accountBalance(doc, "acc-bank")).toBe(balanceBefore + 3_000);
    expect(totals(doc, "2026-07").incomeMinor).toEqual(incomeBefore);
    expect(doc.movements[0]).toMatchObject({ refundOf: id, note: "Devolución de Rocco" });
  });

  it("rechaza devolver un gasto que no estaba por cobrar", () => {
    const s = freshStore();
    s.addMovement({ ...cine, reimbursable: undefined, owedBy: undefined });
    const id = s.getSnapshot().document.movements[0].id;
    expect(s.settleReceivable(id, { accountId: "acc-bank", amountMinor: 100, date: "2026-07-05" })).toBe(false);
  });
});
