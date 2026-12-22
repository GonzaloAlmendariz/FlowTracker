import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { demoDocument } from "../model";
import { FIGURES, moneyLens } from "../figures";
import { knownCashForecast, liquidBalancesByCurrency, netWorthByCurrency, netWorthCompositionTrend } from "../selectors";
import { financialMonthKeyOf, financialMonthRange } from "../dates";
import { cardViews } from "../../state/views";
import { cardDuesInCycle, dueTotalsByCurrency } from "../../state/cardDues";

/* Fase 1 del plan 2027: una sola verdad para cada cifra. El censo del
 * 2026-12-11 encontró, con la demo, el mismo patrimonio escrito como
 * S/ 4,444.63 y S/ 8,810.63, el mismo saldo como S/ 24,264.90 y S/ 28,630.90,
 * y «A pagar: S/ 0.00» con una Visa vencida. Estas pruebas fijan que las
 * pantallas lean con un mismo lente y que el glosario no se rompa. */

const TODAY = "2026-12-11";
const demo = () => demoDocument("figures-test", Date.parse(`${TODAY}T12:00:00Z`), TODAY);

describe("moneyLens", () => {
  it("con «Todo en PEN» y un tipo declarado suma las monedas y se marca como estimado", () => {
    const lens = moneyLens(demo(), "PEN");
    expect(lens.combined).toBe(true);
    expect(lens.currency).toBe("PEN");
    expect(lens.estimate).toMatch(/^Estimado: todo en PEN, con 1 USD = S\/ /);
    expect(lens.estimateShort).toMatch(/^estimado · 1 USD = S\/ /);
  });

  it("con una sola moneda elegida no convierte nada ni dice estimado", () => {
    const doc = demo();
    const lens = moneyLens({ ...doc, preferences: { ...doc.preferences, combinedCurrencyView: false, preferredCurrency: "USD" } }, "PEN");
    expect(lens.combined).toBe(false);
    expect(lens.currency).toBe("USD");
    expect(lens.estimate).toBeUndefined();
  });
});

describe("las pantallas leen la misma cifra", () => {
  it("«En tus cuentas» de Inicio es el saldo del que parte la proyección del Calendario", () => {
    const lens = moneyLens(demo(), "PEN");
    const inicio = liquidBalancesByCurrency(lens.doc)[lens.currency] ?? 0;
    const calendario = knownCashForecast(lens.doc, TODAY, 30, lens.currency).openingBalanceMinor;
    expect(inicio).toBe(calendario);
  });

  it("el patrimonio de cabecera en Cuentas es el último punto de la lectura de patrimonio", () => {
    const doc = demo();
    const lens = moneyLens(doc, "PEN");
    const cycle = financialMonthKeyOf(TODAY, doc.preferences.startDayOfMonth ?? 1);
    const header = netWorthByCurrency(lens.doc, TODAY)[lens.currency] ?? 0;
    const last = netWorthCompositionTrend(lens.doc, cycle, 6, lens.currency, TODAY).filter((point) => point.observed).at(-1);
    expect(last?.netWorthMinor).toBe(header);
  });
});

describe("A pagar en Deudas", () => {
  it("un estado vencido sin pagar entra al total y se marca vencido", () => {
    const doc = demo();
    const cards = cardViews(doc, TODAY);
    const start = doc.preferences.startDayOfMonth ?? 1;
    const cycle = financialMonthRange(financialMonthKeyOf(TODAY, start), start);
    const overdueCards = cards.filter((card) => card.dueOfCurrent < TODAY && card.currencyLanes.some((lane) => lane.currentMinor > 0));
    expect(overdueCards.length).toBeGreaterThan(0);
    const dues = cardDuesInCycle(cards, cycle, TODAY);
    const pen = dueTotalsByCurrency(dues).get("PEN");
    const owedNow = overdueCards.reduce((sum, card) => sum + (card.currencyLanes.find((lane) => lane.currency === "PEN")?.currentMinor ?? 0), 0);
    expect(pen?.overdueMinor).toBe(owedNow);
    expect(pen?.totalMinor).toBeGreaterThanOrEqual(owedNow);
  });

  it("la cabecera cuenta lo vencido igual que la fila de la tarjeta", () => {
    // 17 dic.: la Visa venció el 5 sin pagarse y su estado vigente ya corrió a
    // enero. La fila decía «venció 5 dic.» y la cabecera «A pagar: S/ 0.00».
    const hoy = "2026-12-17";
    const doc = demo();
    const cards = cardViews(doc, hoy);
    const cycle = { startDate: "2026-12-01", endDate: "2026-12-31" };
    const dues = cardDuesInCycle(cards, cycle, hoy);
    for (const card of cards.filter((candidate) => candidate.overdue && candidate.currencyLanes.some((lane) => lane.currentMinor > 0))) {
      expect(dues.some((due) => due.cardId === card.id && due.overdue && due.date === card.overdueOn)).toBe(true);
    }
  });

  it("sólo lo vencido se marca vencido; lo del estado nuevo conserva su fecha", () => {
    // Un estado viejo impago junto a uno recién cerrado: S/ 100 vencidos el 5 dic.
    // y S/ 200 que vencen el 5 ene. no son S/ 300 vencidos ni de este ciclo.
    const [base] = cardViews(demo(), TODAY);
    const card = { ...base, overdue: true, overdueOn: "2026-12-05", dueOfCurrent: "2027-01-05",
      currencyLanes: [{ ...base.currencyLanes[0], currency: "PEN", currentMinor: 30_000, overdueMinor: 10_000, overdueOn: "2026-12-05", nextMinor: 0 }] };
    const dues = cardDuesInCycle([card], { startDate: "2026-12-01", endDate: "2026-12-31" }, "2026-12-17");
    expect(dues).toEqual([{ cardId: card.id, date: "2026-12-05", currency: "PEN", amountMinor: 10_000, overdue: true }]);
    const enero = cardDuesInCycle([card], { startDate: "2026-12-01", endDate: "2027-01-31" }, "2026-12-17");
    expect(enero.find((due) => !due.overdue)).toEqual({ cardId: card.id, date: "2027-01-05", currency: "PEN", amountMinor: 20_000, overdue: false });
  });

  it("lo que vence después del fin del ciclo no es de este ciclo", () => {
    const doc = demo();
    const cards = cardViews(doc, TODAY);
    const cycle = { startDate: "2026-12-01", endDate: "2026-12-31" };
    for (const due of cardDuesInCycle(cards, cycle, TODAY)) {
      expect(due.overdue || due.date <= cycle.endDate).toBe(true);
    }
  });
});

describe("el glosario", () => {
  it("cada nombre dice una sola cosa", () => {
    const labels = Object.values(FIGURES).map((figure) => figure.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  /* Un nombre del glosario escrito a mano en una pantalla es una cifra que
     puede volver a divergir sin que nadie lo note. Los nombres compuestos o de
     otro contexto (la casa, el Kit, los textos de explicación) no cuentan:
     se buscan como etiqueta suelta entre comillas o entre etiquetas. */
  it("las pantallas toman los nombres de cifras del glosario, no los escriben", () => {
    const root = join(__dirname, "..", "..");
    const files = ["components", "routes"].flatMap((dir) => readdirSync(join(root, dir))
      .filter((name) => name.endsWith(".tsx") && name !== "Gallery.tsx")
      .map((name) => join(root, dir, name)));
    const guarded = [FIGURES.enCuentas.label, FIGURES.cuentasMenosDeudas.label, FIGURES.deudaTotal.label];
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const label of guarded) {
        if (text.includes(`>${label}<`) || text.includes(`label: "${label}"`)) offenders.push(`${file}: ${label}`);
      }
      if (/>Neto<|"Saldo actual/.test(text)) offenders.push(`${file}: Neto/Saldo actual`);
    }
    expect(offenders).toEqual([]);
  });
});
