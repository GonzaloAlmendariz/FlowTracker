/* Inicio, segunda pasada (2026-12-23). Datos inventados. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProfileDocument, RecurringRule } from "../../data/model";
import { outlookEvents, paydayOutlook } from "../../data/outlook";
import { personalCycleView } from "../../data/personalCycle";
import { account, card, emptyDoc } from "../../data/__tests__/helpers";
import { PaymentCapacityPanel } from "../PaymentCapacity";
import { PersonalCycleTop } from "../PersonalCycle";
import { PendientesAviso, PorResolver } from "../PorResolver";

const TODAY = "2026-12-22";
const regla = (over: Partial<RecurringRule> & { id: string }): RecurringRule => ({ label: over.id, type: "expense", amountMinor: 10_000, cadence: "monthly", dueDay: 10, accountId: "acc", categoryId: "varios", paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-01", updatedAt: 0, ...over } as RecurringRule);
const sueldo = regla({ id: "sueldo", type: "income", amountMinor: 300_000, dueDay: 28, sourceId: "empresa", startDate: "2026-12-28" });
const libro = (rules: RecurringRule[] = [sueldo]): ProfileDocument => emptyDoc({
  accounts: [account("acc", "PEN", 50_000)],
  creditCards: [card("norte", { name: "Tarjeta Norte", closingDay: 4, dueDay: 1 })],
  recurringRules: rules
});
const vista = (doc: ProfileDocument) => personalCycleView(doc, paydayOutlook(doc, TODAY, "PEN", outlookEvents(doc, TODAY, [])));
const texto = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s/g, " ");

describe("Inicio, segunda pasada", () => {
  it("«Disponible» lleva título y fecha como «Capacidad de pago»", () => {
    const doc = libro();
    const html = renderToStaticMarkup(createElement(PersonalCycleTop, { view: vista(doc), doc }));
    expect(html).toContain("<h2>Disponible</h2>");
    expect(html).toContain("<h2>Capacidad de pago</h2>");
    expect(texto(html)).toContain("Hasta el 27 dic.");
  });

  it("después del sueldo la línea sube: el ciclo termina con el sueldo dentro", () => {
    const doc = libro();
    const html = texto(renderToStaticMarkup(createElement(PersonalCycleTop, { view: vista(doc), doc })));
    expect(html).toContain("S/ 500.00 → S/ 3,500.00");
  });

  it("las flechas del día están sin haber tocado el gráfico", () => {
    const doc = libro();
    const html = renderToStaticMarkup(createElement(PersonalCycleTop, { view: vista(doc), doc }));
    expect(html).toContain('aria-label="Día anterior"');
    expect(html).toContain('aria-label="Día siguiente"');
  });

  it("cada tarjeta dice sus compras y su pago en una fila", () => {
    const doc = libro();
    const html = texto(renderToStaticMarkup(createElement(PaymentCapacityPanel, { capacity: vista(doc).capacity!, doc })));
    expect(html).toContain("Tarjeta Norte, compras hasta 4 ene., pago 1 feb.");
    expect(html).toContain("Tarjeta Norte, compras desde 5 ene., pago 1 mar.");
  });

  it("el aviso cuenta lo mismo que la lista y no está sin pendientes", () => {
    const vencidos = ["gimnasio", "internet", "telefono", "agua"].map((id, index) => regla({ id, dueDay: 10 + index }));
    const doc = libro([sueldo, ...vencidos]);
    expect(texto(renderToStaticMarkup(createElement(PendientesAviso, { doc, today: TODAY })))).toContain("4 pendientes por resolver");
    expect(renderToStaticMarkup(createElement(PendientesAviso, { doc: libro(), today: TODAY }))).toBe("");
  });

  it("los fijos que no se ven se abren ahí mismo", () => {
    const vencidos = ["gimnasio", "internet", "telefono", "agua"].map((id) => regla({ id, dueDay: 1, startDate: "2026-01-01" }));
    const html = renderToStaticMarkup(createElement(PorResolver, { doc: libro([sueldo, ...vencidos]), canRetake: false, onNavigate: () => {} }));
    expect(html).toContain("Ver los 4 fijos");
    expect(html).not.toContain("más en Plan");
  });
});
