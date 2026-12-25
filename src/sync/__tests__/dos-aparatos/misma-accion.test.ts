/* La misma acción hecha en dos aparatos sin señal es una sola. Cada una escribía
 * un registro nuevo por aparato y, al sincronizar, el monto contaba dos veces. */
import { afterEach, expect, it, vi } from "vitest";
import { accountBalance, unrecordedGaps } from "../../../data/selectors";
import type { ProfileDocument } from "../../../data/model";
import type { FlowStore } from "../../../state/store";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const HOY = "2026-12-05";
type Accion = (s: FlowStore, doc: ProfileDocument) => unknown;

async function montar() {
  const banco = await montarBanco();
  const { g, a, casa } = await montarCasa(banco);
  const hacer = (x: Aparato, libro: string, accion: Accion) => {
    banco.reloj.avanzar(60_000);
    return banco.en(x, () => {
      x.store.switchProfile(libro);
      expect(accion(x.store, x.store.getSnapshot().document), x.store.getSnapshot().notice?.message).toBeTruthy();
    });
  };
  const doc = (x: Aparato, id: string) => banco.leer(x, () => x.store.documentOf(id)!);
  const categoria = (id: string) => vivos(doc(g, id).categories)[0]!.id;
  const comun = doc(g, casa).accounts.find((c) => c.name === "Cuenta común")!.id;
  await hacer(g, g.yo, (s) => s.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" }));
  /** `preparar`, y después `accion` a la vez en el teléfono de él y en `otro`. */
  const aLaVez = async (libro: string, preparar: Accion, accion: Accion, conElla = false, laDeElla = accion) => {
    await hacer(g, libro, preparar);
    await banco.sincronizar(g, a);
    const otro = conElla ? a : await banco.otroAparatoDe(g);
    await banco.sincronizar(otro);
    g.sinSenal = otro.sinSenal = true;
    await hacer(g, libro, accion);
    await hacer(otro, libro, laDeElla);
    g.sinSenal = otro.sinSenal = false;
    await banco.sincronizar(g, otro, g);
    expect(vivos(doc(otro, libro).movements).map((m) => m.id).sort()).toEqual(vivos(doc(g, libro).movements).map((m) => m.id).sort());
  };
  return { g, a, casa, comun, doc, categoria, aLaVez };
}

it.each([false, true])("un ingreso de la casa declarado como aporte (dos personas: %s)", async (conElla) => {
  const { g, a, casa, comun, doc, aLaVez } = await montar();
  const ingreso: Accion = (s) => s.upsertIncomeSource({ id: "otros", name: "Otros" }) && s.addMovement({ kind: "income", amountMinor: 80_000, date: HOY, accountId: comun, sourceId: "otros" });
  const aporta = (de: string): Accion => (s, d) => s.reclassifyHouseIncomeAsContribution({ movementId: vivos(d.movements).find((m) => m.kind === "income")!.id, fromProfileId: de });
  await aLaVez(casa, ingreso, aporta(g.yo), conElla, aporta(conElla ? a.yo : g.yo));
  expect(accountBalance(doc(g, casa), comun)).toBe(180_000);
});

it("la cuenta de origen de un aporte", async () => {
  const { g, casa, comun, doc, aLaVez } = await montar();
  await aLaVez(casa, (s) => s.recordHouseholdContribution({ fromProfileId: g.yo, amountMinor: 80_000, date: HOY, note: "depósito" }),
    (s, d) => s.editHouseholdContribution({ movementId: d.movements.find((m) => m.note === "depósito")!.id, fromAccountId: "sueldo", amountMinor: 80_000, date: HOY, note: "depósito" }));
  expect(accountBalance(doc(g, casa), comun)).toBe(180_000);
  expect(accountBalance(doc(g, g.yo), "sueldo")).toBe(420_000);
});

it("una compra en cuotas que pasa a la casa", async () => {
  const { g, casa, doc, categoria, aLaVez } = await montar();
  await aLaVez(g.yo, (s) => s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 15, dueDay: 5, openingDebtMinor: 0, openingAsOf: "2026-11-01", openingInstallments: [{ id: "lavadora", label: "Lavadora", currency: "PEN", amountMinor: 10_000, count: 3, startMonth: "2027-01" }] }),
    (s) => s.declareOpeningInstallmentsForHousehold({ cardId: "visa", planId: "lavadora", sharedProfileId: casa, payerProfileId: g.yo, sharedCategoryId: categoria(casa), behavior: "flexible" }));
  expect(vivos(doc(g, casa).movements).filter((m) => m.kind === "expense").map((m) => m.amountMinor)).toEqual([30_000]);
});

it("un monto sin registrar que se reparte; repartirlo dos veces a propósito son dos gastos", async () => {
  const { g, doc, categoria, aLaVez } = await montar();
  const reparte: Accion = (s, d) => s.distributeUnrecorded(unrecordedGaps(d)[0]!.id, [{ categoryId: categoria(g.yo), amountMinor: 10_000 }]);
  await aLaVez(g.yo, (s, d) => s.retakeFrom({ date: HOY, accounts: [{ id: "sueldo", balanceMinor: 460_000 }], cards: [] }) && d, reparte);
  expect(unrecordedGaps(doc(g, g.yo))[0]!.amountMinor).toBe(30_000);
  g.store.switchProfile(g.yo);
  expect(reparte(g.store, g.store.getSnapshot().document)).toBe(true);
  expect(unrecordedGaps(g.store.getSnapshot().document)[0]!.amountMinor).toBe(20_000);
});
