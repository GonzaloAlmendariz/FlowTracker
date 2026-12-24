/* Dos cambios válidos por separado que juntos dejaban el libro sin pasar la
 * revisión: esos aparatos no volvían a sincronizar. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, goalReserved, loanBalance } from "../../data/selectors";
import { contenidoCompartido } from "../merge";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-25T14:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });
const libro = (store: FlowStore) => store.getSnapshot().document;
const HOY = "2026-12-25";
const cuenta = { kind: "account", id: "acc-bank" } as const;

const dos = (preparar: (store: FlowStore) => void) => {
  const a = new FlowStore(new MemoryAdapter());
  a.upsertAccount({ ...libro(a).accounts.find((one) => one.id === "acc-bank")!, openingBalanceMinor: 100_000, openingAsOf: "2026-06-01" });
  preparar(a);
  const doc = libro(a);
  const b = new FlowStore(new MemoryAdapter());
  b.adoptRegistry(a.getSnapshot().registry);
  b.adoptRemoteDocument(doc.profileId, doc, a.getSnapshot().registry);
  b.switchProfile(doc.profileId);
  /** Cada uno hace lo suyo sin señal, y luego se juntan en los dos sentidos. */
  return (enA: (store: FlowStore) => boolean, enB: (store: FlowStore) => boolean) => {
    vi.advanceTimersByTime(60_000); expect(enA(a)).toBe(true);
    vi.advanceTimersByTime(60_000); expect(enB(b)).toBe(true);
    const [deA, deB] = [libro(a), libro(b)];
    expect([a.mergeRemote(deB), b.mergeRemote(deA)]).toEqual([true, true]);
    expect(contenidoCompartido(libro(a))).toBe(contenidoCompartido(libro(b)));
    return libro(a);
  };
};

it("los dos retiran todo lo apartado: queda un retiro", () => {
  const juntar = dos((s) => { s.upsertGoal({ id: "viaje", name: "Viaje", currency: "PEN", funding: "earmark", backingAccountId: "acc-bank" }); s.allocateSavings("viaje", 10_000, "2026-12-10"); });
  const retirar = (s: FlowStore) => s.allocateSavings("viaje", -10_000, HOY);
  expect(goalReserved(juntar(retirar, retirar), "viaje")).toBe(0);
});

it("los dos retiran un ahorro que salió de la cuenta: el dinero vuelve una vez", () => {
  const ahorro = { kind: "savings", id: "viaje" } as const;
  const juntar = dos((s) => {
    s.upsertGoal({ id: "viaje", name: "Viaje", currency: "PEN", funding: "backed", backingAccountId: "acc-bank" });
    expect(s.addMovement({ kind: "transfer", amountMinor: 10_000, date: "2026-12-10", from: cuenta, to: ahorro, goalId: "viaje" })).toBe(true);
  });
  const retirar = (s: FlowStore) => s.addMovement({ kind: "transfer", amountMinor: 10_000, date: HOY, from: ahorro, to: cuenta, goalId: "viaje" });
  const junto = juntar(retirar, retirar);
  expect([goalReserved(junto, "viaje"), accountBalance(junto, "acc-bank")]).toEqual([0, 100_000]);
});

it("uno retrasa el inicio de un fijo y el otro adelanta su fin: vale lo último", () => {
  const fijo = (s: FlowStore) => { s.upsertRecurringRule({ id: "gym", label: "Gimnasio", type: "expense", amountMinor: 9_000, dueDay: 5, startDate: "2026-06-05", categoryId: libro(s).categories[0]!.id, paymentMethod: "debit", accountId: "acc-bank", behavior: "fixed" }); };
  const inicio = (s: FlowStore) => s.upsertRecurringRule({ ...libro(s).recurringRules.find((r) => r.id === "gym")!, startDate: "2027-03-05" });
  const fin = (s: FlowStore) => s.upsertRecurringRule({ ...libro(s).recurringRules.find((r) => r.id === "gym")!, endDate: "2027-01-31" });
  expect(dos(fijo)(fin, inicio).recurringRules.find((r) => r.id === "gym")).toMatchObject({ startDate: "2027-03-05", endDate: undefined });
  expect(dos(fijo)(inicio, fin).recurringRules.find((r) => r.id === "gym")).toMatchObject({ startDate: "2027-01-31", endDate: "2027-01-31" });
});

it("uno cambia la moneda de un préstamo sin pagos y el otro registra el primero: queda la del pago", () => {
  const juntar = dos((s) => { s.upsertLoan({ id: "auto", name: "Auto", currency: "PEN", openingBalanceMinor: 60_000, installmentMinor: 10_000, dueDay: 10 }); });
  const junto = juntar(
    (s) => s.payLoan({ kind: "transfer", amountMinor: 10_000, date: HOY, from: cuenta, to: { kind: "loan", id: "auto" } }),
    (s) => s.upsertLoan({ ...libro(s).loans!.find((l) => l.id === "auto")!, currency: "USD" })
  );
  expect(junto.loans!.find((l) => l.id === "auto")!.currency).toBe("PEN");
  expect(loanBalance(junto, "auto")).toBe(50_000);
});
