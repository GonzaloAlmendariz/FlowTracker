import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { readAppStyles } from "../../lib/appStyles.node";
import { accountBalance, overdueInstallments } from "../selectors";
import type { Loan, ProfileDocument } from "../model";
// @ts-expect-error guion sin tipos
import { muestra } from "../../../scripts/lib/muestra.mjs";

/* Tres cosas que volvían lenta la app y que no se ven leyendo el código. */
const css = readAppStyles(resolve(__dirname, "../../styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");

/** Parte un selector por esos signos, sin entrar en paréntesis ni corchetes. */
const split = (selector: string, marks: string) => {
  const parts = [""];
  let depth = 0;
  for (const char of selector) {
    if ("([".includes(char)) depth += 1;
    if (")]".includes(char)) depth -= 1;
    if (depth === 0 && marks.includes(char)) parts.push(""); else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
};
const isUniversal = (subject: string) => {
  const plain = subject.replace(/:(?:not|nth-child|nth-last-child)\((?:[^()]|\([^()]*\))*\)/g, "").replace(/::?[\w-]+$/, "").replace(/:(?:first|last)-child/g, "");
  return plain === "" || plain === "*";
};

describe("reglas de estilo que recalculan de más", () => {
  it("ninguna regla con :has() termina en un destino cualquiera", () => {
    /* `X:has(…) > *` hace que Chromium recalcule toda la página con cada nodo que entra. */
    const culpables = [...css.matchAll(/([^{}]+)\{/g)].flatMap(([, selector]) => split(selector!, ","))
      .filter((selector) => !selector.startsWith("@"))
      .filter((selector) => {
        const parts = split(selector, " >+~\n");
        return parts.slice(0, -1).some((part) => part.includes(":has(")) && isUniversal(parts.at(-1)!);
      });
    expect(culpables).toEqual([]);
  });

  it("sin movimiento, las transiciones duran cero", () => {
    /* Con 1 ms, cada elemento pasa a tener una transición y la app responde más lento. */
    expect(css).not.toMatch(/transition-duration:\s*1ms/);
  });
});

describe("lecturas guardadas por versión del libro", () => {
  const book = () => muestra({ perfil: "personal", ciclos: 5, hoy: "2026-12-22", metas: 1 })["flowtracker.v3.profile.ana"] as ProfileDocument;

  it("un movimiento nuevo cambia el saldo ya leído", () => {
    const doc = book();
    const account = doc.accounts[0]!;
    const before = accountBalance(doc, account.id, "2026-12-22");
    const paid = { ...doc, movements: [...doc.movements, { id: "nuevo", kind: "expense", paymentMethod: "debit", accountId: account.id, categoryId: doc.categories[0]!.id, amountMinor: 700, date: "2026-12-22", createdAt: 9e12, updatedAt: 9e12 }] } as ProfileDocument;
    expect(accountBalance(paid, account.id, "2026-12-22")).toBe(before - 700);
    expect(accountBalance(doc, account.id, "2026-12-22")).toBe(before);
  });

  it("pagar una cuota cambia lo vencido ya leído", () => {
    const base = book();
    const loan = { ...base.loans[0]!, installmentMinor: 10_000, openingAsOf: "2026-08-01", dueDay: 10 } as Loan;
    delete loan.firstDueOn;
    const doc = { ...base, loans: [loan], movements: base.movements.filter((m) => !(m.kind === "transfer" && m.to.kind === "loan")) } as ProfileDocument;
    const before = overdueInstallments(doc, loan.id, "2026-12-22")!;
    const paid = { ...doc, movements: [...doc.movements, { id: "cuota", kind: "transfer", amountMinor: 10_000, date: "2026-12-20", from: { kind: "account", id: doc.accounts[0]!.id }, to: { kind: "loan", id: loan.id }, createdAt: 9e12, updatedAt: 9e12 }] } as ProfileDocument;
    expect(overdueInstallments(paid, loan.id, "2026-12-22")!.amountMinor).toBe(before.amountMinor - 10_000);
    expect(overdueInstallments(doc, loan.id, "2026-12-22")).toEqual(before);
  });
});
