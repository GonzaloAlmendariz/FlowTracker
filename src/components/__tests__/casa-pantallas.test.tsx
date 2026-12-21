/* Lo que dicen las pantallas de la casa que cambiaron el 2026-12-21, sin navegador. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProfilesPanel } from "../ProfilesPanel";
import { HouseDuplicates } from "../HouseDuplicates";
import type { ExpenseMovement, ProfileDocument } from "../../data/model";

// La hoja se dibuja en `document.body`, que aquí no existe.
vi.mock("../TaskPrimitives", async (original) => ({ ...await original<object>(), DetailSheet: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) => (open ? <section aria-label={title}>{children}</section> : null) }));

const nada = () => true;
const lista = (detachedAt?: number) => renderToStaticMarkup(
  <ProfilesPanel
    profiles={[{ id: "g", name: "Gonzalo", kind: "personal" }, { id: "casa", name: "Casita", kind: "shared", linkedProfileIds: ["g", "r"], ...(detachedAt ? { detachedAt } : {}) }]}
    people={[{ id: "g", name: "Gonzalo" }, { id: "r", name: "Rocco", remote: true }]}
    activeProfileId="g" ownerId="g" housemates={new Set(["r"])}
    onCreate={nada} onSwitch={nada} onRename={nada} onSetAvatar={nada} onSetOwner={nada} onForgetHouse={nada} onKeepHouse={nada} />
);

describe("perfiles", () => {
  it("una casa de la que ya no formas parte lo dice en la lista", () => {
    expect(lista()).toContain("Gonzalo y Rocco");
    expect(lista(5)).toContain("Casa de la que ya no formas parte");
  });
});

describe("gastos que parecen repetidos", () => {
  const gasto = (id: string, paidBy: string) => ({ id, kind: "expense", amountMinor: 8_450, date: "2026-12-05", categoryId: "mercado", note: "Wong", paidBy, accountId: "caja", paymentMethod: "debit", behavior: "flexible", createdAt: 1, updatedAt: 1 }) as ExpenseMovement;
  const doc = { categories: [{ id: "mercado", name: "Mercado" }], accounts: [{ id: "caja", currency: "PEN" }], creditCards: [], movements: [] } as unknown as ProfileDocument;

  it("sin pares no ocupa sitio, y con uno pregunta sin afirmar", () => {
    expect(renderToStaticMarkup(<HouseDuplicates doc={doc} pares={[]} members={[]} />)).toBe("");
    const html = renderToStaticMarkup(<HouseDuplicates doc={doc} pares={[{ primero: gasto("a", "g"), segundo: gasto("b", "r") }]} members={[]} />);
    expect(html).toContain("¿Es el mismo gasto?");
    expect(html).toContain("Wong");
    expect(html).toMatch(/S\/\s?84\.50/);
  });
});
