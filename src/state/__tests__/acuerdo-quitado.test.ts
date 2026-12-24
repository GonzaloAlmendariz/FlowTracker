/* Los acuerdos de la casa vivían en una preferencia. Al quitar el último, la
 * lectura volvía a esa preferencia y el acuerdo quitado seguía en los depósitos. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { householdAgreementsOf } from "../../data/selectors";

const casaAntigua = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  const casa = store.createProfile("Casa", "shared", [mine])!.id;
  store.switchProfile(casa);
  const doc = store.getSnapshot().document;
  const viejo = [{ profileId: mine, capMinor: 50_000, contributionDay: 30 }];
  expect(store.adoptRemoteDocument(casa, { ...doc, preferences: { ...doc.preferences, householdSplitRule: viejo } })).toBe(true);
  return { store, mine, viejo, acuerdos: () => householdAgreementsOf(store.getSnapshot().document) };
};

describe("quitar el acuerdo de una casa antigua", () => {
  it("no lo trae de vuelta", () => {
    const { store, mine, viejo, acuerdos } = casaAntigua();
    expect(acuerdos()).toMatchObject(viejo);
    expect(store.setHouseholdAgreement(mine, {})).toBe(true);
    expect(acuerdos()).toEqual([]);
  });

  it("al deshacerlo, el acuerdo vuelve", () => {
    const { store, mine, viejo, acuerdos } = casaAntigua();
    store.setHouseholdAgreement(mine, {});
    store.undo();
    expect(acuerdos()).toMatchObject(viejo);
    store.setHouseholdAgreement(mine, { contributionDay: 28 });
    store.undo();
    expect(acuerdos()).toMatchObject(viejo);
  });
});
