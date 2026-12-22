/* Lo que dicen las pantallas de la casa que cambiaron el 2026-12-21, sin navegador. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProfilesPanel } from "../ProfilesPanel";
import { HouseDuplicates } from "../HouseDuplicates";
import { HouseCycleHome } from "../HouseCycle";
import { houseCycle } from "../../data/houseCycle";
import { type ExpenseMovement, type ProfileDocument } from "../../data/model";

// La hoja se dibuja en `document.body`, que aquí no existe.
vi.mock("../TaskPrimitives", async (original) => ({ ...await original<object>(), DetailSheet: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) => (open ? <section aria-label={title}>{children}</section> : null) }));

const nada = () => true;
const lista = (detachedAt?: number) => renderToStaticMarkup(
  <ProfilesPanel
    profiles={[{ id: "g", name: "Gonzalo", kind: "personal" }, { id: "casa", name: "Casita", kind: "shared", linkedProfileIds: ["g", "r"], ...(detachedAt ? { detachedAt } : {}) }]}
    people={[{ id: "g", name: "Gonzalo" }, { id: "r", name: "Renzo", remote: true }]}
    activeProfileId="g" ownerId="g" housemates={new Set(["r"])}
    onCreate={nada} onSwitch={nada} onRename={nada} onSetAvatar={nada} onSetOwner={nada} onForgetHouse={nada} onKeepHouse={nada} />
);

describe("perfiles", () => {
  it("una casa de la que ya no formas parte lo dice en la lista", () => {
    expect(lista()).toContain("Gonzalo y Renzo");
    expect(lista(5)).toContain("Casa de la que ya no formas parte");
  });
});

describe("gastos que parecen repetidos", () => {
  const gasto = (id: string, paidBy: string) => ({ id, kind: "expense", amountMinor: 8_450, date: "2026-12-05", categoryId: "mercado", note: "Wong", paidBy, accountId: "caja", paymentMethod: "debit", behavior: "flexible", createdAt: 1, updatedAt: 1 }) as ExpenseMovement;
  const doc = { categories: [{ id: "mercado", name: "Mercado" }], accounts: [{ id: "caja", currency: "PEN" }], creditCards: [], movements: [] } as unknown as ProfileDocument;

  it("sin pares no ocupa sitio, y con uno pregunta sin afirmar", () => {
    expect(renderToStaticMarkup(<HouseDuplicates doc={doc} pares={[]} members={[]} />)).toBe("");
    const html = renderToStaticMarkup(<HouseDuplicates doc={doc} pares={[{ primero: gasto("a", "g"), segundo: gasto("b", "r") }]} members={[]} />);
    expect(html).toContain("Posible gasto duplicado");
    expect(html).toContain("Wong");
    expect(html).toMatch(/S\/\s?84\.50/);
  });
});

describe("el gasto del ciclo", () => {
  const base = {
    profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [],
    categories: [], categoryGroups: [], recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: 1 }, meta: { updatedAt: 1, schemaVersion: 3 }
  };
  const gas = { id: "gas", kind: "expense", amountMinor: 4_500, date: "2026-12-14", categoryId: "gas", note: "Gas", accountId: "comun", paymentMethod: "debit", behavior: "flexible", createdAt: 1, updatedAt: 1 } as ExpenseMovement;
  const doc = {
    ...base,
    accounts: [{ id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-12-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["g", "r"], updatedAt: 1 }],
    movements: [gas], householdPlan: [{ id: "p", cycle: "2026-12", label: "Mercado", plannedMinor: 40_000, included: true, updatedAt: 1 }]
  } as unknown as ProfileDocument;
  const members = [{ id: "g", name: "Gonzalo", you: true, tone: 0 }, { id: "r", name: "Renzo", tone: 1 }];

  it("un gasto sin partida se cuenta una sola vez", () => {
    const view = houseCycle(doc, "2026-12", ["g", "r"], "2026-12-22", "PEN");
    const html = renderToStaticMarkup(<HouseCycleHome doc={doc} view={view} members={members} onOpenBudget={nada} onOpenAportes={nada} onAdd={nada} />).replace(/\u00a0/g, " ");
    expect(html).toContain("Gasto de la casa: S/ 45.00 de S/ 445.00 en diciembre");
    expect(html).not.toContain("S/ 90.00");
  });
});
