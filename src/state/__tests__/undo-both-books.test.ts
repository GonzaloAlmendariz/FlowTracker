/* ⌘Z sobre un acto de la casa tiene que deshacer los DOS libros. Gasto de la
 * casa, aporte y devolución escriben el libro de la casa y el personal; el
 * deshacer sólo reponía el libro abierto, y la casa seguía acreditando al
 * pagador por plata que ya no había salido de su cuenta — justo la identidad
 * de ADR-0009 (Σ posiciones = cuenta común + caja). Sólo borrar lo hacía bien. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

const casaDeDos = () => {
  const repo = new MemoryAdapter();
  const store = new FlowStore(repo);
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco], openingBalanceMinor: 400_000 } as never);
  const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
  store.switchProfile(mine);
  const vivos = (id: string) => (store.documentOf(id)?.movements ?? []).filter((m) => m.deletedAt == null).length;
  return { store, mine, casa, comun, vivos };
};

describe("deshacer un acto de la casa repone los dos libros", () => {
  it("un gasto de la casa adelantado", () => {
    const { store, mine, casa, vivos } = casaDeDos();
    const antes = [vivos(mine), vivos(casa)];
    const cat = store.householdCategories(casa)[0].id;
    expect(store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: mine, amountMinor: 12_000, date: "2026-09-10", sharedCategoryId: cat, behavior: "flexible", instrument: { method: "debit", accountId: "acc-bank" } } as never)).toBe(true);
    expect([vivos(mine), vivos(casa)]).not.toEqual(antes);

    expect(store.undo()).toBe(true);

    expect([vivos(mine), vivos(casa)]).toEqual(antes);
  });

  it("un aporte a la cuenta común", () => {
    const { store, mine, casa, comun, vivos } = casaDeDos();
    const antes = [vivos(mine), vivos(casa)];
    expect(store.addContribution({ amountMinor: 50_000, date: "2026-09-30", fromAccountId: "acc-bank", toProfileId: casa, toAccountId: comun })).toBe(true);

    expect(store.undo()).toBe(true);

    expect([vivos(mine), vivos(casa)]).toEqual(antes);
  });

  it("una devolución de la casa a quien adelantó", () => {
    const { store, mine, casa, comun, vivos } = casaDeDos();
    const antes = [vivos(mine), vivos(casa)];
    expect(store.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: mine, amountMinor: 30_000, date: "2026-10-05", fromAccountId: comun, target: { kind: "account", id: "acc-bank" } } as never)).toBe(true);

    expect(store.undo()).toBe(true);

    expect([vivos(mine), vivos(casa)]).toEqual(antes);
  });
});

it("un aporte desde una cuenta en dólares no entra como soles en la cuenta común", () => {
  const { store, mine, casa, comun, vivos } = casaDeDos();
  store.upsertAccount({ id: "ahorro-usd", name: "Ahorro en dólares", currency: "USD", openingBalanceMinor: 100_000 } as never);
  const antes = [vivos(mine), vivos(casa)];
  expect(store.addContribution({ amountMinor: 50_000, date: "2026-09-30", fromAccountId: "ahorro-usd", toProfileId: casa, toAccountId: comun })).toBe(false);
  expect([vivos(mine), vivos(casa)]).toEqual(antes);
});
