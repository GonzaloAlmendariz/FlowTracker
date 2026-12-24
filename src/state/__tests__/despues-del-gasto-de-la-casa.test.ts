/* Lo que promete «Disponible» antes de guardar un gasto de la casa es lo que se
 * lee después: el gasto sale de tu cuenta o tarjeta y también cambia tu depósito. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { afterExpense } from "../../data/afterExpense";
import { outlookEvents, paydayOutlook } from "../../data/outlook";
import { personalCycleView } from "../../data/personalCycle";
import type { HouseExpenseDraft } from "../../data/houseCycle";
import type { ProfileDocument } from "../../data/model";
import { FlowStore } from "../store";

const HOY = "2026-12-12";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${HOY}T17:00:00Z`)); });
afterEach(() => { vi.useRealTimers(); });

const setup = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.activeProfileId;
  store.upsertAccount({ name: "Común", kind: "bank", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-12-01", holderProfileIds: [mine, rocco] } as never);
  store.upsertRecurringRule({ label: "Alquiler", type: "expense", amountMinor: 200_000, cadence: "monthly", dueDay: 28, categoryId: store.getSnapshot().document.categories[0].id, behavior: "fixed", startDate: "2026-12-01" } as never);
  for (const profileId of [mine, rocco]) store.setHouseholdAgreement(profileId, { contributionDay: 20 });
  store.switchProfile(mine);
  const cuenta = store.getSnapshot().document.accounts.find((a) => a.id === "acc-bank")!;
  store.upsertAccount({ ...cuenta, openingBalanceMinor: 500_000, openingAsOf: "2026-12-01" } as never);
  store.upsertRecurringRule({ label: "Sueldo", type: "income", amountMinor: 400_000, cadence: "monthly", dueDay: 30, accountId: "acc-bank", sourceId: store.getSnapshot().document.incomeSources[0].id, startDate: "2026-12-01" } as never);
  return { store, mine, casa };
};

const vista = (store: FlowStore, book: ProfileDocument, house?: HouseExpenseDraft) =>
  personalCycleView(book, paydayOutlook(book, HOY, "PEN", outlookEvents(book, HOY, store.householdCashEvents(HOY, 400, "PEN", house), "PEN")));

for (const devuelto of [false, true]) it(`lo disponible que se promete es el que queda${devuelto ? ", también con la devolución recibida" : ""}`, () => {
  const { store, mine, casa } = setup();
  const doc = store.getSnapshot().document;
  const antes = vista(store, doc);
  expect(store.householdCashEvents(HOY, 40, "PEN").length).toBeGreaterThan(0);
  const promesa = afterExpense({ doc, view: antes, limits: [], today: HOY, cycleOf: (book, house) => vista(store, book, house) },
    { amountMinor: 40_000, currency: "PEN", date: HOY, forHousehold: true, source: { kind: "account", id: "acc-bank" }, ...(devuelto ? { returned: { accountId: "acc-bank", amountMinor: 40_000 } } : {}) });

  expect(store.addHouseholdAdvance({
    sharedProfileId: casa, payerProfileId: mine, amountMinor: 40_000, date: HOY, note: "Mercado",
    sharedCategoryId: store.householdCategories(casa)[1].id, behavior: "flexible", instrument: { method: "debit", accountId: "acc-bank" },
    ...(devuelto ? { returnedTo: "acc-bank" } : {})
  } as never)).toBeTruthy();
  const real = vista(store, store.getSnapshot().document);
  expect(promesa.available?.leftMinor).toBe(real.marginMinor);
  // El gasto salió entero, pero el depósito baja: no se resta dos veces.
  if (!devuelto) expect(antes.marginMinor - real.marginMinor).toBeLessThan(40_000);
});
