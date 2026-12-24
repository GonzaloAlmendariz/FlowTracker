/* 2026-12-13 · Gonzalo registró un préstamo de Yape por S/ 400 y la app no le
 * preguntó dónde entró el dinero: la cuota aparecía en la proyección, pero los
 * S/ 350 no subían a ninguna cuenta. El préstamo ahora guarda, junto con él,
 * la transferencia que lo trae a una cuenta, y se puede corregir al editarlo. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, loanBalance, loanDisbursement, netWorthByCurrency } from "../../data/selectors";
import { validateDocumentIntegrity } from "../../data/validate";
import { mergeDocuments } from "../../sync/merge";

const HOY = "2026-12-13";
const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 50_000, openingAsOf: "2026-12-01" } as never);
  s.upsertAccount({ id: "ibk", name: "Interbank", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-12-01" } as never);
  return s;
};
const prestamo = { id: "yape", name: "Préstamo yape", currency: "PEN", openingBalanceMinor: 35_000, openingAsOf: HOY, installmentMinor: 35_000, dueDay: 20 };
const doc = (s: FlowStore) => s.getSnapshot().document;

describe("el dinero de un préstamo entra a la cuenta elegida", () => {
  it("al crearlo, sube la cuenta y el patrimonio no cambia", () => {
    const s = preparado();
    const antes = netWorthByCurrency(doc(s), HOY).PEN ?? 0;
    expect(s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 35_000 })).toBe(true);
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(85_000);
    expect(loanBalance(doc(s), "yape", HOY)).toBe(35_000);
    expect(netWorthByCurrency(doc(s), HOY).PEN ?? 0).toBe(antes);
    expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
  });

  it("un préstamo guardado sin cuenta se corrige al editarlo, sin duplicar", () => {
    const s = preparado();
    expect(s.upsertLoan(prestamo, null)).toBe(true);
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(50_000);
    expect(s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 35_000 })).toBe(true);
    expect(s.upsertLoan(prestamo, { accountId: "ibk", amountMinor: 30_000 })).toBe(true);
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(50_000);
    expect(accountBalance(doc(s), "ibk", HOY)).toBe(30_000);
    expect(doc(s).movements.filter((m) => m.deletedAt == null)).toHaveLength(1);
  });

  it("«no entró a ninguna cuenta» quita el desembolso", () => {
    const s = preparado();
    s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 35_000 });
    expect(s.upsertLoan(prestamo, null)).toBe(true);
    expect(loanDisbursement(doc(s), "yape")).toBeUndefined();
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(50_000);
  });

  it("no se recibe más de lo que se debe, y entonces no se guarda nada", () => {
    const s = preparado();
    expect(s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 40_000 })).toBe(false);
    expect(doc(s).loans ?? []).toEqual([]);
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(50_000);
  });

  it("un solo «Deshacer» quita préstamo y desembolso juntos", () => {
    const s = preparado();
    s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 35_000 });
    s.undo();
    expect((doc(s).loans ?? []).filter((l) => l.deletedAt == null)).toEqual([]);
    expect(accountBalance(doc(s), "bcp", HOY)).toBe(50_000);
  });

  /* Revisión del PR #37: una cuenta archivada después no traba editar el
     préstamo, y dos aparatos que le ponen cuenta no dejan dos desembolsos. */
  it("editar el préstamo no exige mover un desembolso hecho a una cuenta archivada", () => {
    const s = preparado();
    s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 35_000 });
    s.removeAccount("bcp", { emptied: true });
    expect(doc(s).accounts.find((a) => a.id === "bcp")?.archived).toBe(true);
    expect(s.upsertLoan({ ...prestamo, name: "Yape" }, { accountId: "bcp", amountMinor: 35_000 })).toBe(true);
    expect(s.upsertLoan({ ...prestamo, name: "Yape de nuevo" })).toBe(true);
    expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
  });

  it("dos aparatos que le ponen cuenta al mismo préstamo terminan con un solo desembolso", () => {
    const uno = preparado(); uno.upsertLoan(prestamo, null); uno.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 35_000 });
    const dos = preparado(); dos.upsertLoan(prestamo, null); dos.upsertLoan(prestamo, { accountId: "ibk", amountMinor: 30_000 });
    const fundido = mergeDocuments(doc(uno), doc(dos));
    expect(fundido.movements.filter((m) => m.deletedAt == null && m.kind === "transfer")).toHaveLength(1);
    expect(validateDocumentIntegrity(fundido).errors).toEqual([]);
  });
});
