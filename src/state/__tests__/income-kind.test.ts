/* Todo ingreso nuevo nacía «Sueldo»; «Ingles Luciana ×4» quedó así sin que
 * Gonzalo lo eligiera (2026-10-03). Ahora nace según su fuente: «Sueldo»
 * sólo si es la de un ingreso fijo declarado. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { fuentesDeIngresoFijo, tipoDeIngresoInicial } from "../display";

describe("el tipo con el que nace un ingreso", () => {
  it("es «Sueldo» sólo para la fuente de un ingreso fijo", () => {
    const store = new FlowStore(new MemoryAdapter());
    const doc = () => store.getSnapshot().document;
    expect(store.upsertIncomeSource({ name: "Freelance" })).toBe(true);
    const sueldo = doc().incomeSources.find((s) => s.name !== "Freelance")!.id;
    const freelance = doc().incomeSources.find((s) => s.name === "Freelance")!.id;
    const account = doc().accounts.find((a) => a.deletedAt == null)!.id;

    // Sin ingreso fijo declarado, nada nace «Sueldo».
    expect(tipoDeIngresoInicial(sueldo, fuentesDeIngresoFijo(doc()))).toBe("otro");

    expect(store.upsertRecurringRule({ label: "PULSO PUCP", type: "income", amountMinor: 310_000, cadence: "monthly", dueDay: 25, accountId: account, sourceId: sueldo, startDate: "2026-09-25" } as never)).toBe(true);
    const fijas = fuentesDeIngresoFijo(doc());
    expect(tipoDeIngresoInicial(sueldo, fijas)).toBe("sueldo");
    expect(tipoDeIngresoInicial(freelance, fijas)).toBe("otro");
  });
});
