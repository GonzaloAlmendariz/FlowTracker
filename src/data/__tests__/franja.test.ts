/* La franja sobre «Guardar gasto» (INT-14): qué dice y en qué orden. */
import { describe, expect, it } from "vitest";
import { claveDeCompra, comprasDeLaCasa, efectoEnCasa, franjaDelGasto, type GastoEnCurso } from "../franja";
import type { Movement, ProfileDocument } from "../model";
// @ts-expect-error guion de Node, sin tipos
import { muestra } from "../../../scripts/lib/muestra.mjs";

const HOY = "2026-12-22";
const libros = muestra({ ciclos: 8, hoy: HOY }) as unknown as Record<string, ProfileDocument>;
const personal = libros["flowtracker.v3.profile.ana"]!;
/* El mercado de la muestra, como presupuesto que se va gastando: sin día fijo. */
const deMuestra = libros["flowtracker.v3.profile.casa"]!;
const casa: ProfileDocument = {
  ...deMuestra,
  recurringRules: [...deMuestra.recurringRules, { id: "r-mercado", label: "Mercado", type: "expense", amountMinor: 90_000, cadence: "monthly", categoryId: "c-mercado", accountId: "comun", paymentMethod: "debit", behavior: "flexible", startDate: "2026-01-01", updatedAt: 1 }],
  householdPlan: deMuestra.householdPlan!.map((line) => (line.categoryId === "c-mercado" ? { ...line, ruleId: "r-mercado" } : line))
};
const con = (...movements: Partial<Movement>[]): ProfileDocument => ({ ...personal, movements: [...movements as Movement[], ...personal.movements] });
const escrito = (resto: Partial<GastoEnCurso>): GastoEnCurso => ({ amountMinor: 2_500, currency: "PEN", note: "", date: HOY, ...resto });
const gasto = (id: string, resto: Partial<Movement> = {}): Partial<Movement> => ({ kind: "expense", id, amountMinor: 2_500, date: HOY, note: "Tambo", categoryId: "comer", behavior: "flexible", paymentMethod: "debit", accountId: "sueldo", instrumentId: "i-yape", createdAt: 1, updatedAt: 1, ...resto } as Partial<Movement>);

describe("posible repetido", () => {
  it("avisa con el mismo monto y nombre, o el mismo medio, si llegó del iPhone", () => {
    const doc = con(gasto("atajo-c1", { time: "08:12" }));
    expect(franjaDelGasto(doc, escrito({ note: "tambo" }), HOY)).toMatchObject({ tipo: "repetido", id: "atajo-c1", label: "Tambo", paidWith: "Yape", time: "08:12" });
    expect(franjaDelGasto(doc, escrito({ source: { kind: "account", id: "sueldo" } }), HOY)).toMatchObject({ tipo: "repetido" });
  });
  it("no con uno escrito a mano, otro monto, otro día, otra moneda ni uno ya descartado", () => {
    expect(franjaDelGasto(con(gasto("m-1")), escrito({ note: "Tambo" }), HOY)).toBeNull();
    const doc = con(gasto("atajo-c1"));
    expect(franjaDelGasto(doc, escrito({ note: "Tambo", amountMinor: 2_600 }), HOY)).toBeNull();
    expect(franjaDelGasto(doc, escrito({ note: "Tambo", date: "2026-12-19" }), HOY)).toBeNull();
    expect(franjaDelGasto(doc, escrito({ note: "Tambo", currency: "USD" }), HOY)).toBeNull();
    expect(franjaDelGasto(doc, escrito({ note: "Tambo" }), HOY, new Set(["atajo-c1"]))).toBeNull();
  });
});

describe("pago fijo", () => {
  const enero = "2027-01-08";
  it("se propone encendido cuando el nombre empieza por el del fijo y el monto se le parece", () => {
    expect(franjaDelGasto(personal, escrito({ note: "Pago de celular", amountMinor: 9_990, date: enero }), enero)).toMatchObject({ tipo: "fijo", ruleId: "r-celular", previstoMinor: 9_990, dueOn: "2027-01-09", encendido: true });
  });
  it("apagado si el nombre lo menciona de paso, o si sólo coincide la subcategoría", () => {
    expect(franjaDelGasto(personal, escrito({ note: "Funda para celular", amountMinor: 9_000, date: enero }), enero)).toMatchObject({ encendido: false });
    expect(franjaDelGasto(personal, escrito({ note: "Recarga", categoryId: "celular", amountMinor: 9_000, date: enero }), enero)).toMatchObject({ ruleId: "r-celular", encendido: false });
  });
  it("no para una compra de la casa ni para un fijo ya pagado", () => {
    expect(franjaDelGasto(personal, escrito({ note: "Celular", amountMinor: 9_990, date: enero, forHousehold: true }), enero)).toBeNull();
    const pagado = con(gasto("m-1", { note: "Celular", amountMinor: 9_990, date: enero, categoryId: "celular", recurringRuleId: "r-celular" } as Partial<Movement>));
    expect(franjaDelGasto(pagado, escrito({ note: "Celular", amountMinor: 9_990, date: enero }), enero)).toBeNull();
  });
});

describe("monto inusual", () => {
  const menus = [1_200, 1_400, 1_500, 1_800, 2_000].map((amountMinor, index) => gasto(`m-${index}`, { note: "Menú del día", amountMinor, date: "2026-12-10" }));
  it("muestra lo usual de ese nombre y propone el punto que faltó", () => {
    expect(franjaDelGasto(con(...menus), escrito({ note: "menu del dia", amountMinor: 150_000 }), HOY)).toEqual({ tipo: "monto", desdeMinor: 1_200, hastaMinor: 2_000, sugeridoMinor: 1_500 });
  });
  it("calla con menos de cinco compras o un monto sólo algo mayor", () => {
    expect(franjaDelGasto(con(...menus.slice(1)), escrito({ note: "Menú del día", amountMinor: 150_000 }), HOY)).toBeNull();
    expect(franjaDelGasto(con(...menus), escrito({ note: "Menú del día", amountMinor: 4_500 }), HOY)).toBeNull();
  });
});

describe("compras de la casa por su nombre", () => {
  const deCasa = (id: string, note: string, date: string): Partial<Movement> => ({ kind: "transfer", id, note, date, amountMinor: 5_000, from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "caja", profileId: "casa" }, forHousehold: { profileId: "casa", categoryLabel: "Mercado" }, createdAt: 1, updatedAt: 1 } as Partial<Movement>);
  const compras = (...movements: Partial<Movement>[]) => comprasDeLaCasa({ ...personal, movements: movements as Movement[] }).get(claveDeCompra("PLAZA vea"));
  it("cuenta las seguidas, y sólo desde tres", () => {
    const tres = ["2026-12-01", "2026-12-08", "2026-12-15"].map((date, index) => deCasa(`c-${index}`, "Plaza Vea", date));
    expect(compras(...tres)).toBe(3);
    expect(compras(...tres.slice(1))).toBeUndefined();
    expect(compras(...tres, gasto("m-1", { note: "Plaza Vea", date: "2026-12-20" }))).toBeUndefined();
    expect(compras(...tres, gasto("m-1", { note: "Plaza Vea", date: "2026-11-20" }))).toBe(3);
  });
});

describe("efecto en la casa", () => {
  const compra = escrito({ amountMinor: 10_000, categoryId: "c-mercado" });
  const partida = (amountMinor: number) => efectoEnCasa(casa, ["ana", "rocco"], { ...compra, amountMinor, forHousehold: true }, HOY)?.partida;
  it("dice cuánto le queda al gasto del plan, y no la cuenta común si se pagó con lo tuyo", () => {
    expect(partida(10_000)).toMatchObject({ name: "Mercado", plannedMinor: 90_000 });
    expect(partida(10_000)!.leftMinor - partida(15_000)!.leftMinor).toBe(5_000);
    expect(efectoEnCasa(casa, ["ana", "rocco"], { ...compra, forHousehold: true }, HOY)?.comun).toBeUndefined();
  });
  it("cuenta la compra aunque se pague con una cuenta o tarjeta que solo existe en el libro personal", () => {
    const con = (source: GastoEnCurso["source"], amountMinor: number) => efectoEnCasa(casa, ["ana", "rocco"], { ...compra, amountMinor, source, forHousehold: true }, HOY)!.partida!.leftMinor;
    for (const source of [{ kind: "account", id: "sueldo" }, { kind: "card", id: "tarjeta-personal" }] as const) {
      expect(con(source, 10_000)).toBe(partida(10_000)!.leftMinor);
      expect(con(source, 10_000) - con(source, 15_000)).toBe(5_000);
    }
  });
  it("desde la cuenta común, también lo que queda en ella", () => {
    const { comun } = efectoEnCasa(casa, ["ana", "rocco"], { ...compra, source: { kind: "account", id: "comun" } }, HOY)!;
    expect(comun!.beforeMinor - comun!.leftMinor).toBe(10_000);
  });
});
