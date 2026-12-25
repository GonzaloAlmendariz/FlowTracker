/* Sin día de depósito el Inicio personal callaba lo que faltaba depositar, y
 * «Definir día de depósito» llevaba al presupuesto, donde no se define. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { householdAgreementsOf } from "../../data/selectors";

const HOY = "2026-12-25";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${HOY}T17:00:00Z`)); });
afterEach(() => { vi.useRealTimers(); });
const casaDeDos = () => {
  const store = new FlowStore(new MemoryAdapter());
  const ana = store.getSnapshot().registry.activeProfileId;
  const rocco = store.createProfile("Rocco", "personal")!.id;
  const casa = store.createProfile("Casa", "shared", [ana, rocco])!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [ana, rocco], openingBalanceMinor: 0, openingAsOf: "2026-12-01" } as never);
  const comun = store.getSnapshot().document.accounts.find((row) => row.name === "Cuenta común")!.id;
  store.upsertRecurringRule({ label: "Alquiler", type: "expense", amountMinor: 30_000, cadence: "monthly", dueDay: 28, categoryId: store.householdCategories(casa)[0].id, accountId: comun, paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-01" } as never);
  const pendiente = (id: string) => { store.switchProfile(id); const minor = store.undatedHouseDeposit(HOY); store.switchProfile(casa); return minor; };
  return { store, ana, rocco, casa, pendiente, acuerdos: () => householdAgreementsOf(store.getSnapshot().document) };
};

describe("el día de depósito", () => {
  it("sin día, el depósito pendiente se dice aparte y no entra con fecha", () => {
    const { store, ana, rocco, casa, pendiente } = casaDeDos();
    expect(pendiente(ana)).toBe(15_000);
    expect(pendiente(rocco)).toBe(15_000);
    store.switchProfile(rocco);
    expect(store.householdCashEvents(HOY, 45, "PEN")).toEqual([]);
    store.switchProfile(casa);
    expect(store.setDepositDays({ [rocco]: 30 })).toBe(true);
    expect(pendiente(rocco)).toBe(0);
    expect(pendiente(ana)).toBe(15_000);
    store.switchProfile(rocco);
    expect(store.householdCashEvents(HOY, 45, "PEN")[0]).toMatchObject({ date: "2026-12-30", amountMinor: 15_000 });
  });

  it("se guarda sin tocar la parte ni el tope, y se deshace en un acto", () => {
    const { store, ana, rocco, acuerdos } = casaDeDos();
    store.setHouseholdAgreement(ana, { sharePercent: 60, capMinor: 90_000 });
    expect(store.setDepositDays({ [ana]: 1, [rocco]: 15 })).toBe(true);
    expect(acuerdos().find((row) => row.profileId === ana)).toMatchObject({ sharePercent: 60, capMinor: 90_000, contributionDay: 1 });
    expect(acuerdos().find((row) => row.profileId === rocco)).toMatchObject({ contributionDay: 15 });
    store.undo();
    expect(acuerdos().every((row) => row.contributionDay == null)).toBe(true);
    expect(acuerdos().find((row) => row.profileId === ana)).toMatchObject({ sharePercent: 60, capMinor: 90_000 });
  });

  it("no admite un día fuera del mes ni un perfil personal", () => {
    const { store, ana } = casaDeDos();
    expect(store.setDepositDays({ [ana]: 32 })).toBe(false);
    store.switchProfile(ana);
    expect(store.setDepositDays({ [ana]: 5 })).toBe(false);
  });
});
