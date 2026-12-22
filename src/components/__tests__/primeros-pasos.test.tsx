import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FirstSteps } from "../FirstSteps";
import { HomeSummary } from "../HomeSummary";
import { isUntouched } from "../../data/firstSteps";
import { account } from "../../account/controller";
import { seedDocument, type ProfileDocument } from "../../data/model";
import { todayISO } from "../../data/dates";

const nuevo = (firstSteps?: "pending" | "later" | "done"): ProfileDocument => {
  const base = seedDocument("p", 1, "2026-12-21");
  return { ...base, preferences: { ...base.preferences, firstSteps } };
};
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const inicio = (doc: ProfileDocument) => renderToStaticMarkup(createElement(HomeSummary, { doc, monthKey: todayISO().slice(0, 7), categories: [], onNavigate: () => {}, onAdd: () => {}, outlookEvents: [] }));

describe("Inicio de una cuenta nueva", () => {
  it("espera a que la cuenta se ponga al día antes de preguntar", () => {
    expect(texto(inicio(nuevo("pending")))).not.toContain("¿De cuánto dinero dispones hoy?");
    vi.spyOn(account, "getSnapshot").mockReturnValue({ phase: "ready" });
    expect(texto(inicio(nuevo("pending")))).toContain("¿De cuánto dinero dispones hoy?");
    expect(texto(inicio(nuevo("done")))).not.toContain("¿De cuánto dinero dispones hoy?");
    expect(texto(inicio(nuevo()))).not.toContain("¿De cuánto dinero dispones hoy?");
    vi.restoreAllMocks();
  });

  it("pide lo del banco, el efectivo y Yape o Plin con los controles del kit", () => {
    const html = renderToStaticMarkup(createElement(FirstSteps, { doc: nuevo("pending"), stage: "ask", today: todayISO() }));
    for (const palabra of ["En el banco", "En efectivo", "Yape", "Plin", "Guardar", "Ahora no"]) expect(texto(html)).toContain(palabra);
    expect(html).not.toContain("checkbox");
    expect((html.match(/role="switch"/g) ?? []).length).toBe(2);
    const botones = [...html.matchAll(/<button[^>]*class="([^"]*)"/g)].map((m) => m[1].trim());
    expect(botones).toEqual(["toggle", "toggle", "button-primary", "button-secondary"]);
  });

  it("sin nada registrado ofrece por dónde empezar, y con el primer gasto vuelve Inicio", () => {
    const tablero = (doc: ProfileDocument, outlookEvents: [] | undefined = []) => texto(renderToStaticMarkup(createElement(HomeSummary, {
      doc, monthKey: todayISO().slice(0, 7), categories: [], onNavigate: () => {}, onAdd: () => {}, outlookEvents, renderTask: () => "TABLERO"
    })));
    for (const marca of ["pending", "later", "done"] as const) {
      const dicho = tablero(nuevo(marca));
      expect(dicho).toContain("Para empezar");
      expect(dicho).not.toContain("TABLERO");
    }
    const conGasto: ProfileDocument = { ...nuevo("later"), movements: [{ id: "m", kind: "expense", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500, date: todayISO(), createdAt: 1, updatedAt: 1 }] };
    expect(isUntouched(nuevo("later"))).toBe(true);
    expect(isUntouched(conGasto)).toBe(false);
    // Lo borrado no cuenta: deshacer el primer gasto devuelve el arranque.
    expect(isUntouched({ ...conGasto, movements: conGasto.movements.map((movement) => ({ ...movement, deletedAt: 2 })) })).toBe(true);
    // Quien ya usaba la app no tiene la marca: su Inicio no cambia aunque esté vacío.
    expect(tablero(nuevo())).not.toContain("Para empezar");
    expect(tablero(nuevo())).toContain("TABLERO");
  });

  it("con \"Ahora no\" dice lo gastado hoy, nunca un saldo en rojo", () => {
    const base = nuevo("later");
    const today = todayISO();
    const doc: ProfileDocument = { ...base, movements: [{ id: "m", kind: "expense", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500, date: today, createdAt: 1, updatedAt: 1 }] };
    vi.spyOn(account, "getSnapshot").mockReturnValue({ phase: "ready" });
    const dicho = texto(inicio(doc));
    expect(dicho).toContain("Gastado hoy");
    expect(dicho).toMatch(/S\/\s?15\s?\.00/);
    expect(dicho).not.toMatch(/[-−]\s?S\/|S\/\s?[-−]/);
    vi.restoreAllMocks();
  });

  it("la hoja nueva está en el índice de estilos", () => {
    expect(readFileSync(resolve(__dirname, "..", "..", "styles.css"), "utf8")).toContain("23-primeros-pasos.css");
  });
});
