/* Lo que dicen las pantallas de la casa que cambiaron el 2026-12-21, sin navegador. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProfilesPanel } from "../ProfilesPanel";
import { HouseDuplicates } from "../HouseDuplicates";
import { HouseCycleHome } from "../HouseCycle";
import { RuleForm } from "../Recurrences";
import { houseCycle } from "../../data/houseCycle";
import { houseDepositTransactions } from "../../state/display";
import { type ExpenseMovement, type ProfileDocument } from "../../data/model";

// La hoja se dibuja en `document.body`, que aquí no existe.
vi.mock("../TaskPrimitives", async (original) => ({ ...await original<object>(), DetailSheet: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) => (open ? <section aria-label={title}>{children}</section> : null) }));

const nada = () => true;
const lista = (detachedAt?: number) => renderToStaticMarkup(
  <ProfilesPanel
    profiles={[{ id: "g", name: "Gonzalo", kind: "personal" }, { id: "casa", name: "Casita", kind: "shared", linkedProfileIds: ["g", "r"], ...(detachedAt ? { detachedAt } : {}) }]}
    people={[{ id: "g", name: "Gonzalo" }, { id: "r", name: "Rocco", remote: true }]}
    activeProfileId="g" ownerId="g" housemates={new Set(["r"])}
    onCreate={() => "nuevo"} onSwitch={nada} onRename={nada} onSetAvatar={nada} onSetOwner={nada} onForgetHouse={nada} onKeepHouse={nada} />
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
  const members = [{ id: "g", name: "Gonzalo", you: true, tone: 0 }, { id: "r", name: "Rocco", tone: 1 }];

  it("ofrece invitar solo en una casa sin presupuesto donde vive una persona", () => {
    const pantalla = (libro: ProfileDocument, ids: string[], onInvite?: () => void) => renderToStaticMarkup(
      <HouseCycleHome doc={libro} view={houseCycle(libro, "2026-12", ids, "2026-12-22", "PEN")} members={members.filter((member) => ids.includes(member.id))}
        onOpenBudget={nada} onOpenAportes={nada} onAdd={nada} onRegister={nada} onInvite={onInvite} />);
    const vacia = { ...doc, movements: [], householdPlan: [] } as unknown as ProfileDocument;
    expect(pantalla(vacia, ["g"], nada)).toContain("Invitar a alguien");
    expect(pantalla(vacia, ["g"])).not.toContain("Invitar a alguien");
    expect(pantalla(vacia, ["g", "r"], nada)).not.toContain("Invitar a alguien");
    expect(pantalla(doc, ["g"], nada)).not.toContain("Invitar a alguien");
  });

  it("un gasto sin partida se cuenta una sola vez", () => {
    const view = houseCycle(doc, "2026-12", ["g", "r"], "2026-12-22", "PEN");
    const html = renderToStaticMarkup(<HouseCycleHome doc={doc} view={view} members={members} onOpenBudget={nada} onOpenAportes={nada} onAdd={nada} onRegister={nada} />).replace(/\u00a0/g, " ");
    // «de» es el presupuesto, el mismo total de la pantalla Presupuesto: un gasto sin partida no lo agranda.
    expect(html).toContain("Gasto de la casa: S/ 45.00 de S/ 400.00 en diciembre");
    expect(html).not.toContain("S/ 90.00");
  });

  it("pasado el día del depósito no se dice que alguien esté vencido", () => {
    const conDia = { ...doc, householdAgreements: [{ id: "a", profileId: "g", contributionDay: 1, updatedAt: 1 }] } as unknown as ProfileDocument;
    const html = renderToStaticMarkup(<HouseCycleHome doc={conDia} view={houseCycle(conDia, "2026-12", ["g", "r"], "2026-12-22", "PEN")} members={members} onOpenBudget={nada} onOpenAportes={nada} onAdd={nada} onRegister={nada} />);
    expect(html).toContain("Depósito, 1 dic");
    expect(html).not.toMatch(/Vencid/);
  });

  it("los depósitos de cada quien entran en Movimientos; los adelantos, que caen en la caja, no", () => {
    const pierna = (id: string, to: string, extra = {}) => ({ id, kind: "transfer", amountMinor: 80_000, date: "2026-12-01", from: { kind: "account", id: "r", profileId: "r" }, to: { kind: "account", id: to }, createdAt: 1, updatedAt: 1, ...extra });
    const libro = { ...doc, accounts: [...doc.accounts, { ...doc.accounts[0], id: "caja", liquidity: "caja" }], movements: [pierna("d1", "comun", { tags: ["mudanza"] }), pierna("d2", "caja"), pierna("d3", "comun", { deletedAt: 2 }), gas] } as unknown as ProfileDocument;
    expect(houseDepositTransactions(libro, members)).toMatchObject([{ id: "d1", type: "income", amount: 800, description: "Depósito de Rocco", paidBy: "r", tags: ["mudanza"] }]);
  });
});

describe("la partida nueva es del tipo del botón que se tocó", () => {
  const doc = {
    profileId: "casa", creditCards: [], incomeSources: [], recurringRules: [], movements: [], savingsGoals: [], savingsAllocations: [], preferences: {},
    categories: [{ id: "mercado", name: "Mercado" }],
    accounts: [
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-12-01", updatedAt: 1 },
      { id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-12-01", updatedAt: 1 }
    ]
  } as unknown as ProfileDocument;
  const hoja = (kind?: "bolsa" | "fecha", initialLabel = "") => renderToStaticMarkup(<RuleForm doc={doc} type="expense" initialLabel={initialLabel} onDone={nada} house={{ kind, taken: new Map([["mercado", "S/ 800.00"]]) }} />);

  it("desde Presupuesto es una partida, y desde Gastos fijos, un pago con su día", () => {
    expect(hoja("bolsa")).toContain("Crear partida");
    expect(hoja("bolsa")).not.toContain("Día de pago");
    expect(hoja("fecha")).toContain("Crear gasto fijo");
    expect(hoja("fecha")).toContain("Día de pago");
  });
  it("sin tipo elegido no pide día ni frecuencia", () => {
    expect(hoja()).toContain("Varias compras en el ciclo");
    expect(hoja()).not.toMatch(/Día de pago|Frecuencia|aria-checked="true" class="scope-chip is-on">(Varias|Un solo)/);
  });
  it("no escoge la caja como medio de pago", () => {
    expect(hoja("fecha")).toContain('data-valor="account:comun"');
  });
  it("avisa que la subcategoría ya tiene una partida", () => {
    expect(hoja("bolsa", "Mercado")).toContain("Mercado ya tiene una partida de S/ 800.00.");
  });
});
