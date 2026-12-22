/* Un fijo pagado en partes (2026-12-21). Pagar S/ 750 de un alquiler de
 * S/ 1,500 lo daba por pagado: la otra mitad salía de lo pendiente y lo
 * disponible subía S/ 750 que ya tenían dueño. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import type { ProfileDocument } from "../../data/model";
import { mergeDocuments } from "../../sync/merge";
import { knownCashForecast, ruleState, upcomingDues } from "../../data/selectors";

const HOY = "2026-11-08";
const abrir = () => {
  const store = new FlowStore(new MemoryAdapter());
  store.upsertRecurringRule({ type: "expense", label: "Alquiler", amountMinor: 150_000, cadence: "monthly", dueDay: 5, startDate: "2026-10-05", categoryId: "food", paymentMethod: "debit", accountId: "acc-bank" });
  const rule = () => store.getSnapshot().document.recurringRules.find((r) => r.label === "Alquiler")!;
  store.postRecurrence({ ruleId: rule().id, date: "2026-10-05" });
  const doc = () => store.getSnapshot().document;
  const pagar = (amountMinor: number | undefined, partial?: boolean) => store.postRecurrence({ ruleId: rule().id, date: "2026-11-05", amountMinor, partial });
  const vence = () => upcomingDues(doc(), HOY, 7).map((due) => [due.dueOn, due.amountMinor, due.paidMinor]);
  const proyectado = () => knownCashForecast(doc(), HOY, 7).events.filter((event) => event.label === "Alquiler").map((event) => event.amountMinor);
  return { store, rule, doc, pagar, vence, proyectado };
};

describe("un fijo pagado en partes", () => {
  it("lo que falta sigue pendiente, y descontado de lo disponible", () => {
    const { pagar, vence, proyectado, doc, rule } = abrir();
    expect(pagar(75_000, true)).toBe(true);
    expect(vence()).toEqual([["2026-11-05", 75_000, 75_000]]);
    expect(proyectado()).toEqual([75_000]);
    expect(ruleState(doc(), rule(), HOY)).toEqual({ kind: "atrasado", date: "2026-11-05", leftMinor: 75_000 });
  });

  it("registrar el resto la cierra; sin escribir monto, propone justo lo que falta", () => {
    const { pagar, vence, proyectado, doc, rule } = abrir();
    pagar(50_000, true);
    pagar(40_000, true);
    expect(vence()).toEqual([["2026-11-05", 60_000, 90_000]]);
    expect(pagar(undefined)).toBe(true);
    expect(doc().movements[0].amountMinor).toBe(60_000);
    expect([vence(), proyectado()]).toEqual([[], []]);
    expect(ruleState(doc(), rule(), HOY).kind).toBe("pagado");
  });

  it("si dice que ya está completo con menos, se cierra y no toca el mes siguiente", () => {
    const { pagar, vence, doc } = abrir();
    pagar(75_000, true);
    pagar(70_000);
    expect(vence()).toEqual([]);
    expect(upcomingDues(doc(), "2026-12-04", 7).map((due) => [due.dueOn, due.amountMinor])).toEqual([["2026-12-05", 150_000]]);
  });

  /* Cada uno en su teléfono, sin haberse visto: el mismo libro, abierto dos veces. */
  const enDosTelefonos = (uno: number | undefined, otro: number | undefined, partial?: boolean) => {
    const a = abrir();
    const base = structuredClone(a.doc());
    const b = new FlowStore(new MemoryAdapter());
    expect(b.replaceActive(base)).toBe(true);
    const pagarEn = (store: FlowStore, amountMinor?: number) => store.postRecurrence({ ruleId: a.rule().id, date: "2026-11-05", amountMinor, partial });
    expect([pagarEn(a.store, uno), pagarEn(b, otro)]).toEqual([true, true]);
    const suyo = { ...b.getSnapshot().document, profileId: a.doc().profileId };
    const [ida, vuelta] = [mergeDocuments(a.doc(), suyo), mergeDocuments(suyo, a.doc())];
    const pagos = (d: ProfileDocument) => d.movements.filter((m) => m.deletedAt == null && m.date === "2026-11-05").map((m) => m.amountMinor).sort();
    expect(pagos(ida)).toEqual(pagos(vuelta));
    return { pagos: pagos(ida), vence: upcomingDues(ida, HOY, 7).map((due) => due.amountMinor) };
  };

  it("dos partes pagadas a la vez en dos teléfonos se suman, no se pisan", () => {
    expect(enDosTelefonos(75_000, 50_000, true)).toEqual({ pagos: [50_000, 75_000], vence: [25_000] });
    expect(enDosTelefonos(75_000, 75_000, true)).toEqual({ pagos: [75_000, 75_000], vence: [] });
  });

  it("el pago completo confirmado en los dos teléfonos cuenta una vez", () => {
    expect(enDosTelefonos(undefined, undefined)).toEqual({ pagos: [150_000], vence: [] });
  });

  it("un solo Deshacer devuelve el pago y la fecha", () => {
    const { store, pagar, vence, rule } = abrir();
    pagar(75_000, true);
    expect(store.undo()).toBe(true);
    expect(vence()).toEqual([["2026-11-05", 150_000, undefined]]);
    expect(rule().partialDates ?? []).toEqual([]);
  });

  it("borrar una de las partes vuelve a pedir su monto", () => {
    const { store, pagar, vence, doc } = abrir();
    pagar(75_000, true);
    pagar(undefined);
    expect(vence()).toEqual([]);
    store.removeMovement(doc().movements[0].id);
    expect(vence()).toEqual([["2026-11-05", 75_000, 75_000]]);
  });

  it("subir el alquiler después no reabre lo que se pagó en partes", () => {
    const { store, pagar, vence, rule } = abrir();
    pagar(75_000, true);
    pagar(undefined);
    const { id, label, type } = rule();
    store.upsertRecurringRule({ id, label, type, amountMinor: 160_000 });
    expect(vence()).toEqual([]);
  });

  it("menos del monto sin decir que es una parte se cierra, como siempre", () => {
    const { pagar, vence } = abrir();
    pagar(145_000);
    expect(vence()).toEqual([]);
  });
});
