import { describe, expect, it } from "vitest";
import { refreshHouseholdLabels } from "../householdLabels";
import type { ProfileDocument } from "../model";

/* Renombrar una categoría de la casa pone al día la etiqueta que guarda la
   pierna del libro personal (2026-09-26: el gas seguía en «Luz, agua e
   internet» cuando la casa ya decía «Servicios de la casa»). */
const base = (profileId: string, over: Partial<ProfileDocument>): ProfileDocument => ({
  profileId, loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], creditCards: [], incomeSources: [],
  categoryGroups: [], categories: [], accounts: [], recurringRules: [], householdPlan: [], householdAgreements: [], movements: [],
  preferences: { motion: true, compact: false, updatedAt: 1 }, meta: { updatedAt: 1, schemaVersion: 3 }, ...over
} as unknown as ProfileDocument);

const house = base("casa", {
  categories: [{ id: "h-servicios", name: "Servicios de la casa", emoji: "🧾", updatedAt: 1 }] as ProfileDocument["categories"],
  movements: [{ kind: "expense", id: "h1", amountMinor: 6000, date: "2026-09-25", paymentMethod: "debit", accountId: "caja", categoryId: "h-servicios", behavior: "flexible", linkId: "lnk-gas", createdAt: 1, updatedAt: 1 }] as unknown as ProfileDocument["movements"]
});
const personal = (label: string) => base("yo", {
  movements: [{ kind: "transfer", id: "p1", amountMinor: 6000, date: "2026-09-25", note: "Balón de gas", from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "caja", profileId: "casa" },
    forHousehold: { profileId: "casa", categoryLabel: label, categoryEmoji: "🧾" }, linkId: "lnk-gas", createdAt: 1, updatedAt: 1 }] as unknown as ProfileDocument["movements"]
});

describe("las etiquetas de la casa en el libro personal", () => {
  it("toman el nombre que la categoría tiene hoy en la casa", () => {
    const fresh = refreshHouseholdLabels(personal("Luz, agua e internet"), house, 99);
    const leg = fresh?.movements[0] as { forHousehold?: { categoryLabel: string }; updatedAt: number } | undefined;
    expect(leg?.forHousehold?.categoryLabel).toBe("Servicios de la casa");
    expect(leg?.updatedAt).toBe(99);
  });

  it("y no escriben nada si ya estaban al día", () => {
    expect(refreshHouseholdLabels(personal("Servicios de la casa"), house, 99)).toBeNull();
  });
});
