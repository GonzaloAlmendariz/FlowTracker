import { describe, expect, it } from "vitest";
import { householdCyclePlan } from "../selectors";
import type { ProfileDocument } from "../model";

const now = 1;

const casa = (over: Partial<ProfileDocument> = {}, startDay = 1): ProfileDocument => ({
  profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [],
  savingsAllocations: [], incomeSources: [], categoryGroups: [], movements: [],
  recurringRules: [], householdPlan: [],
  categories: [{ id: "h-alq", name: "Alquiler", colorRole: "housing", iconKey: "housing", updatedAt: now }],
  accounts: [{ id: "comun", name: "Común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo"], updatedAt: now }],
  preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 },
  ...over
} as unknown as ProfileDocument);

const regla = (id: string, label: string, amountMinor: number, dueDay?: number) => ({
  id, label, type: "expense" as const, amountMinor, cadence: "monthly" as const, dueDay,
  categoryId: "h-alq", accountId: "comun", paymentMethod: "debit" as const, behavior: "fixed" as const,
  startDate: "2026-01-01", updatedAt: now
});

const linea = (over: Record<string, unknown>) => ({
  id: `pl-${Math.random().toString(36).slice(2, 8)}`, cycle: "2026-09", label: "x",
  plannedMinor: 0, included: true, updatedAt: now, ...over
});

const gasto = (id: string, amountMinor: number, date: string, recurringRuleId?: string) => ({
  kind: "expense" as const, id, amountMinor, date, paymentMethod: "debit" as const, accountId: "comun",
  categoryId: "h-alq", behavior: "fixed" as const, recurringRuleId, createdAt: now, updatedAt: now
});

describe("el plan del ciclo", () => {
  it("una partida ya tocada este ciclo lleva el nombre y la subcategoría de su fijo", () => {
    const doc = casa({
      recurringRules: [{ ...regla("r-luz", "Luz del Sur", 12000, 20), categoryId: "h-servicios" }],
      householdPlan: [linea({ ruleId: "r-luz", label: "Luz", categoryId: "h-alq", plannedMinor: 12500 }), linea({ label: "Pintura", categoryId: "h-alq", plannedMinor: 8000 })]
    } as never);
    const lineas = householdCyclePlan(doc, "2026-09").lines;
    expect(lineas.find((line) => line.ruleId === "r-luz")).toMatchObject({ label: "Luz del Sur", categoryId: "h-servicios", plannedMinor: 12500 });
    expect(lineas.find((line) => !line.ruleId)).toMatchObject({ label: "Pintura", categoryId: "h-alq" });
  });

  /* El catálogo de fijos ya existe. Lo que el plan añade es proponerlos sin
     escribir nada: la app propone, la persona confirma. */
  it("propone cada fijo sin haber escrito una sola línea", () => {
    const doc = casa({ recurringRules: [regla("r-alq", "Alquiler", 150000, 4), regla("r-luz", "Luz", 12000, 20)] });
    const plan = householdCyclePlan(doc, "2026-09");

    expect(plan.lines.map((line) => line.label)).toEqual(["Alquiler", "Luz"]);
    expect(plan.lines.every((line) => line.draft)).toBe(true);
    expect(plan.plannedMinor).toBe(162000);
    expect(doc.householdPlan).toEqual([]);
  });

  /* «La comida de Antonia dura mes y medio o dos meses»: lo que se excluyó un
     ciclo sigue excluido al siguiente, o habría que volver a decirlo cada mes. */
  it("hereda del ciclo anterior lo que se decidió, incluido lo excluido", () => {
    const doc = casa({
      recurringRules: [regla("r-ant", "Antonia", 8900)],
      householdPlan: [linea({ cycle: "2026-08", ruleId: "r-ant", label: "Antonia", plannedMinor: 8900, included: false })]
    });
    const plan = householdCyclePlan(doc, "2026-09");

    expect(plan.lines[0]).toMatchObject({ label: "Antonia", included: false, draft: true });
    expect(plan.plannedMinor).toBe(0);
  });

  /* Y el monto ajustado a mano también: el agua nunca llega dos veces igual, y
     volver al monto de la regla borraría ese trabajo cada ciclo. */
  it("hereda el monto ajustado, no el de la regla", () => {
    const doc = casa({
      recurringRules: [regla("r-agua", "Agua", 6000)],
      householdPlan: [linea({ cycle: "2026-08", ruleId: "r-agua", label: "Agua", plannedMinor: 7350, included: true })]
    });
    expect(householdCyclePlan(doc, "2026-09").plannedMinor).toBe(7350);
  });

  it("una línea decidida en ESTE ciclo gana sobre la propuesta", () => {
    const doc = casa({
      recurringRules: [regla("r-alq", "Alquiler", 150000)],
      householdPlan: [linea({ cycle: "2026-09", ruleId: "r-alq", label: "Alquiler", plannedMinor: 155000 })]
    });
    const plan = householdCyclePlan(doc, "2026-09");

    expect(plan.lines).toHaveLength(1);
    expect(plan.lines[0]).toMatchObject({ plannedMinor: 155000, draft: false });
  });

  it("una línea retirada deja de contar", () => {
    const doc = casa({
      householdPlan: [linea({ cycle: "2026-09", label: "Algo", plannedMinor: 5000, deletedAt: 2 })]
    });
    expect(householdCyclePlan(doc, "2026-09")).toMatchObject({ lines: [], plannedMinor: 0 });
  });

  /* Lo real se empareja por la regla, que es lo que `postRecurrence` escribe.
     Lo que nadie reclama es gasto no planeado, y se dice como tal. */
  it("separa lo que una línea reclama de lo que nadie reclama", () => {
    /* Con día de pago: es un recibo. Sin fecha sería un monto ASIGNADO, que
       cuenta todo lo de su categoría (ver «un monto asignado sin fecha…»). */
    const doc = casa({
      recurringRules: [regla("r-alq", "Alquiler", 150000, 4)],
      movements: [gasto("g1", 150000, "2026-09-04", "r-alq"), gasto("g2", 24500, "2026-09-12")]
    });
    const plan = householdCyclePlan(doc, "2026-09");

    expect(plan.lines[0].actualMinor).toBe(150000);
    expect(plan.actualMinor).toBe(174500);
    expect(plan.unplannedMinor).toBe(24500);
    expect(plan.varianceMinor).toBe(24500);
  });

  /* El ciclo del 26: el anterior es el que cierra el 25, no el mes calendario
     de antes. Si esto se equivoca, la herencia lee el ciclo que no es. */
  it("hereda del ciclo anterior REAL cuando el ciclo no empieza el 1", () => {
    const doc = casa({
      recurringRules: [regla("r-ant", "Antonia", 8900)],
      householdPlan: [linea({ cycle: "2026-09", ruleId: "r-ant", label: "Antonia", plannedMinor: 8900, included: false })]
    }, 26);
    const plan = householdCyclePlan(doc, "2026-10");

    expect(plan.range).toEqual({ monthKey: "2026-10", startDate: "2026-09-26", endDate: "2026-10-25" });
    expect(plan.lines[0]).toMatchObject({ included: false, draft: true });
  });
});

/* Que un documento viejo siga entrando es lo que permite NO subir
 * `SCHEMA_VERSION`, y no subirla importa: `mergeDocuments` deja de mergear
 * entre versiones distintas, así que el salto pararía el sync con el teléfono
 * del otro en silencio hasta que ambos actualicen. */
describe("un documento guardado antes del plan sigue entrando", () => {
  it("se importa sin `householdPlan` y se rellena vacío", async () => {
    const { parseBackup } = await import("../schema");
    const { seedDocument } = await import("../model");
    const doc = { ...seedDocument("p", 1, "2026-01-01") } as unknown as Record<string, unknown>;
    delete doc.householdPlan;

    const parsed = parseBackup({ schema: "flowtracker.local-backup", schemaVersion: 3, data: doc });
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.data.householdPlan).toEqual([]);
  });
});

/* Un gasto de la casa que se paga en cuotas pesa en el ciclo lo que su CUOTA.
 *
 * Textual, 2026-09-22: «claro que se lleva las cuotas, eso es lo que también
 * forma parte del presupuesto inicial del ciclo en perfil compartido». Medido
 * antes de repararlo con la lavadora de S/ 1,800 en doce: el ciclo decía que
 * se había pasado en S/ 2,014 cuando la caja que hace falta ese ciclo por ella
 * es S/ 150 — desviado en S/ 1,650.
 *
 * El reparto es un hecho de la CASA, no el plan de una tarjeta: el libro
 * compartido no puede leer el libro privado de nadie. */
describe("un gasto repartido pesa su cuota, no su total", () => {
  const lavadora = {
    kind: "expense" as const, id: "lav", amountMinor: 180000, date: "2026-09-22",
    paymentMethod: "debit" as const, accountId: "comun", categoryId: "h-alq",
    behavior: "flexible" as const, householdSpread: { count: 12, startCycle: "2026-09" },
    createdAt: now, updatedAt: now
  };

  it("el ciclo de la compra cuenta una cuota, no los S/ 1,800", () => {
    const doc = casa({ movements: [lavadora] });
    expect(householdCyclePlan(doc, "2026-09").actualMinor).toBe(15000);
  });

  it("los ciclos siguientes también cuentan su cuota, aunque el gasto no esté en su rango", () => {
    const doc = casa({ movements: [lavadora] });
    expect(householdCyclePlan(doc, "2026-10").actualMinor).toBe(15000);
    expect(householdCyclePlan(doc, "2027-08").actualMinor).toBe(15000);
  });

  it("antes de la compra y pasada la última cuota no pesa nada", () => {
    const doc = casa({ movements: [lavadora] });
    expect(householdCyclePlan(doc, "2026-08").actualMinor).toBe(0);
    expect(householdCyclePlan(doc, "2027-09").actualMinor).toBe(0);
  });

  it("las doce cuotas suman exactamente la lavadora, sin perder un céntimo", () => {
    const desparejo = { ...lavadora, amountMinor: 100_001 };
    const doc = casa({ movements: [desparejo] });
    const suma = Array.from({ length: 12 }, (_, index) =>
      householdCyclePlan(doc, index < 4 ? `2026-${String(9 + index).padStart(2, "0")}` : `2027-${String(index - 3).padStart(2, "0")}`).actualMinor);
    expect(suma.reduce((total, x) => total + x, 0)).toBe(100_001);
  });

  it("un gasto sin reparto sigue pesando entero en su ciclo y nada en el siguiente", () => {
    const doc = casa({ movements: [{ ...lavadora, householdSpread: undefined }] });
    expect(householdCyclePlan(doc, "2026-09").actualMinor).toBe(180000);
    expect(householdCyclePlan(doc, "2026-10").actualMinor).toBe(0);
  });
});

/* Lo que pasó sin estar previsto se nombra, y cuadra con su total.
 *
 * «Algunos son gastos variados que no se tienen previstos y que pasan en el
 * mes y se registran como gastos que no estaban previstos en el abono
 * inicial» (2026-09-22). El total suelto no dejaba hacer nada con ellos. */
describe("los gastos fuera del plan se nombran uno por uno", () => {
  const conRegla = regla("r-alq", "Alquiler", 150000, 4);

  it("los renglones suman exactamente el total fuera de plan", () => {
    const doc = casa({
      recurringRules: [conRegla],
      householdPlan: [linea({ ruleId: "r-alq", label: "Alquiler", plannedMinor: 150000 })],
      movements: [
        gasto("g-alq", 150000, "2026-09-04", "r-alq"),
        gasto("g-mercado", 24500, "2026-09-12"),
        gasto("g-antonia", 8900, "2026-09-08")
      ]
    });
    const plan = householdCyclePlan(doc, "2026-09");
    expect(plan.unplanned.map((row) => row.amountMinor).reduce((total, x) => total + x, 0)).toBe(plan.unplannedMinor);
    expect(plan.unplanned).toHaveLength(2);
  });

  it("lo que una regla reclama no aparece fuera del plan", () => {
    const doc = casa({
      recurringRules: [conRegla],
      movements: [gasto("g-alq", 150000, "2026-09-04", "r-alq")]
    });
    expect(householdCyclePlan(doc, "2026-09").unplanned).toEqual([]);
  });

  /* Revamp F10: una cuota ya no es «fuera del plan». La lavadora comprada en
     cuotas a nombre de uno pero para la casa sale de la cuenta común como un
     gasto FIJO mientras dure: es una partida del ciclo, no una sorpresa. */
  it("un gasto repartido es una partida fija del ciclo, por su cuota y diciendo de cuántas es", () => {
    const doc = casa({
      movements: [{
        kind: "expense" as const, id: "lav", amountMinor: 180000, date: "2026-09-22",
        paymentMethod: "debit" as const, accountId: "comun", categoryId: "h-alq",
        behavior: "flexible" as const, note: "Lavadora", paidBy: "yo",
        householdSpread: { count: 12, startCycle: "2026-09" }, createdAt: now, updatedAt: now
      }]
    });
    const plan = householdCyclePlan(doc, "2026-10");
    expect(plan.unplanned).toEqual([]);
    expect(plan.lines).toContainEqual(expect.objectContaining({ label: "Lavadora", kind: "cuota", plannedMinor: 15000, actualMinor: 15000, included: true, spread: { index: 2, count: 12 }, payerProfileId: "yo" }));
    expect(plan.plannedMinor).toBe(15000);
    expect(plan.varianceMinor).toBe(0);
  });

  it("un monto asignado sin fecha cuenta todo lo gastado en su categoría", () => {
    const comida = { ...regla("r-com", "Alimentación", 30000, 4), dueDay: undefined, categoryId: "h-mer" };
    const doc = casa({
      recurringRules: [comida],
      movements: [
        { ...gasto("g-1", 12000, "2026-09-05"), categoryId: "h-mer" },
        { ...gasto("g-2", 9500, "2026-09-18"), categoryId: "h-mer" }
      ]
    });
    const plan = householdCyclePlan(doc, "2026-09");
    const linea = plan.lines.find((line) => line.ruleId === "r-com");
    expect(linea).toMatchObject({ kind: "asignado", plannedMinor: 30000, actualMinor: 21500 });
    expect(plan.unplanned).toEqual([]);
  });
});

/* Decidir si una partida entra no puede moverla de sitio ni borrarle su fecha.
 *
 * Salió al capturar la pantalla para enseñársela: al apagar «Luz», la fila
 * SALTABA encima de «Alquiler» —justo bajo el dedo que acababa de tocarla— y
 * su renglón pasaba de «Se paga el 20 set.» a «Sin fecha declarada». Las dos
 * cosas por lo mismo: tocar una partida la GUARDA, y una partida guardada
 * salía por otra rama, sin fecha y en otro grupo. */
describe("tocar una partida no la mueve ni le borra la fecha", () => {
  const conDosReglas = (over: Partial<ProfileDocument> = {}) => casa({
    recurringRules: [regla("r-alq", "Alquiler", 150000, 4), regla("r-luz", "Luz", 12000, 20)],
    ...over
  });

  it("el orden no depende de si la partida ya se decidió", () => {
    const antes = householdCyclePlan(conDosReglas(), "2026-09").lines.map((l) => l.label);
    const despues = householdCyclePlan(conDosReglas({
      householdPlan: [linea({ ruleId: "r-luz", label: "Luz", plannedMinor: 12000, included: false })]
    }), "2026-09").lines.map((l) => l.label);

    expect(antes).toEqual(["Alquiler", "Luz"]);
    expect(despues).toEqual(antes);
  });

  it("una partida decidida conserva la fecha de su regla", () => {
    const plan = householdCyclePlan(conDosReglas({
      householdPlan: [linea({ ruleId: "r-luz", label: "Luz", plannedMinor: 12000, included: false })]
    }), "2026-09");
    const luz = plan.lines.find((l) => l.label === "Luz")!;

    expect(luz.draft).toBe(false);
    expect(luz.included).toBe(false);
    expect(luz.dueOn).toBe("2026-09-20");
  });

  it("y una regla sin día sigue sin fecha, decidida o no", () => {
    const sinDia = casa({
      recurringRules: [regla("r-agua", "Agua", 9000)],
      householdPlan: [linea({ ruleId: "r-agua", label: "Agua", plannedMinor: 9000 })]
    });
    expect(householdCyclePlan(sinDia, "2026-09").lines[0].dueOn).toBeUndefined();
  });
});

/* «La luz o el agua pasan todos los meses, tienen una fecha específica de pago
 * pero no todos los meses vienen igual» (Gonzalo, 2026-09-22). */
describe("un recibo con fecha y monto variable", () => {
  it("lo reclama el gasto de su categoría más parecido, aunque el monto no coincida", () => {
    const luz = { ...regla("r-luz", "Luz", 22000, 28), categoryId: "h-luz" };
    const doc = casa({
      recurringRules: [luz],
      movements: [{ ...gasto("g-luz", 21400, "2026-09-12"), categoryId: "h-luz" }]
    });
    const plan = householdCyclePlan(doc, "2026-09");
    expect(plan.lines.find((line) => line.ruleId === "r-luz")?.actualMinor).toBe(21400);
    expect(plan.unplanned).toEqual([]);
  });

  it("reclama uno solo: un segundo gasto de la categoría queda fuera del plan", () => {
    const luz = { ...regla("r-luz", "Luz", 22000, 28), categoryId: "h-luz" };
    const doc = casa({
      recurringRules: [luz],
      movements: [{ ...gasto("g-1", 21400, "2026-09-12"), categoryId: "h-luz" }, { ...gasto("g-2", 5000, "2026-09-15"), categoryId: "h-luz" }]
    });
    const plan = householdCyclePlan(doc, "2026-09");
    expect(plan.lines.find((line) => line.ruleId === "r-luz")?.actualMinor).toBe(21400);
    expect(plan.unplanned.map((row) => row.movementId)).toEqual(["g-2"]);
  });

  /* Encendida o no, un recibo no se queda con otro gasto de su categoría que
     no se le parece: el gas (S/ 60) no es el internet (S/ 89). */
  it("no toma como recibo un gasto de su categoría que ni se llama así ni se le parece", () => {
    const doc = casa({
      recurringRules: [{ ...regla("r-net", "Internet", 8900, 20), amountVaries: true }],
      movements: [{ ...gasto("gas", 6000, "2026-09-25"), note: "Balón de gas" }, { ...gasto("net", 9100, "2026-09-20"), note: "Pago internet" }]
    } as Partial<ProfileDocument>);
    const plan = householdCyclePlan(doc, "2026-09");
    expect(plan.lines.find((line) => line.ruleId === "r-net")?.actualMinor ?? 0).toBe(9100);
    expect(plan.unplanned.map((row) => row.movementId)).toEqual(["gas"]);
  });

  /* Una partida apagada no se queda con un gasto de su categoría (2026-09-26):
     «Internet» no entraba en el ciclo y aun así reclamaba el balón de gas, que
     desaparecía del total. Ahora el gas es un gasto fuera del plan. */
  it("una partida apagada no reclama el gasto de su categoría", () => {
    const doc = casa({
      recurringRules: [{ ...regla("r-net", "Internet", 8900, 20), amountVaries: true }],
      householdPlan: [linea({ ruleId: "r-net", label: "Internet", plannedMinor: 8900, included: false })],
      movements: [gasto("gas", 6000, "2026-09-25")]
    } as Partial<ProfileDocument>);
    const plan = householdCyclePlan(doc, "2026-09");
    expect(plan.lines.find((line) => line.ruleId === "r-net")?.actualMinor).toBe(0);
    expect(plan.unplanned.map((row) => row.movementId)).toEqual(["gas"]);
    expect(plan.unplannedMinor).toBe(6000);
  });
});
