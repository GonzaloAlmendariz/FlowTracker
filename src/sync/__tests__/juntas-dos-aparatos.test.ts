/* Una junta cambiada en dos aparatos sin señal. Datos inventados. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { juntaReading } from "../../data/juntas";
import { accountBalance } from "../../data/selectors";
import { contenidoCompartido } from "../merge";

const HOY = "2027-03-10";
const FECHAS = ["2027-01-15", "2027-01-30", "2027-02-15", "2027-02-28", "2027-03-15", "2027-03-30"];
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${HOY}T10:00:00-05:00`)); });
afterEach(() => { vi.useRealTimers(); });

const avanzar = () => vi.setSystemTime(Date.now() + 60_000);
const dosAparatos = (pagadas = 3) => {
  const a = new FlowStore(new MemoryAdapter());
  a.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 200_000, openingAsOf: "2027-01-01" });
  a.upsertJunta({ id: "j", name: "Junta de Rocco", currency: "PEN", quotaMinor: 15_000, dates: FECHAS, turnOn: "2027-02-28" });
  for (const due of FECHAS.slice(0, pagadas)) expect(a.payJunta({ juntaId: "j", due, amountMinor: 15_000, date: due, accountId: "bcp" })).toBe(true);
  avanzar();
  const b = new FlowStore(new MemoryAdapter());
  const doc = (s: FlowStore) => s.getSnapshot().document;
  expect(b.restoreActive({ ...doc(a), profileId: doc(b).profileId })).toBe(true);
  const llevar = (de: FlowStore, a2: FlowStore) => a2.mergeRemote({ ...doc(de), profileId: doc(a2).profileId });
  const juntar = () => { for (let i = 0; i < 2; i += 1) { avanzar(); expect(llevar(a, b)).toBe(true); expect(llevar(b, a)).toBe(true); } };
  juntar();
  avanzar();
  const pagar = (s: FlowStore, due: string, amountMinor = 15_000) => { avanzar(); return s.payJunta({ juntaId: "j", due, amountMinor, date: HOY, accountId: "bcp" }); };
  const pozo = (s: FlowStore, receivedMinor: number) => { avanzar(); return s.receiveJuntaPot({ juntaId: "j", accountId: "bcp", date: HOY, receivedMinor }); };
  const cerrar = (s: FlowStore) => { avanzar(); return s.closeJunta({ juntaId: "j", accountId: "bcp", date: HOY, categoryId: doc(s).categories[0]!.id }); };
  const cambiar = (s: FlowStore, cambios: object) => { avanzar(); return s.upsertJunta({ ...doc(s).juntas[0]!, ...cambios }); };
  const leer = (s: FlowStore) => ({ ...juntaReading(doc(s), "j", HOY)!, cuenta: accountBalance(doc(s), "bcp", HOY) });
  const iguales = () => expect(contenidoCompartido(doc(a))).toBe(contenidoCompartido({ ...doc(b), profileId: doc(a).profileId }));
  return { a, b, doc, juntar, pagar, pozo, cerrar, cambiar, leer, iguales };
};

it("dos entregas distintas del pozo se conservan", () => {
  const { a, b, pozo, juntar, leer, iguales } = dosAparatos();
  expect(pozo(a, 50_000) && pozo(b, 30_000)).toBe(true);
  juntar(); iguales();
  expect(leer(a)).toMatchObject({ receivedMinor: 80_000, balanceMinor: -35_000, cuenta: 235_000 });
});

it("la misma entrega anotada en los dos queda una vez", () => {
  const { a, b, pozo, juntar, leer, iguales } = dosAparatos();
  expect(pozo(a, 90_000) && pozo(b, 90_000)).toBe(true);
  juntar(); iguales();
  expect(leer(b)).toMatchObject({ receivedMinor: 90_000, cuenta: 245_000 });
});

it("dos partes de una cuota se conservan, y la cuota completa queda una vez", () => {
  const { a, b, pagar, juntar, leer, iguales } = dosAparatos();
  expect(pagar(a, FECHAS[3]!, 5_000) && pagar(b, FECHAS[3]!, 10_000)).toBe(true);
  expect(pagar(a, FECHAS[4]!) && pagar(b, FECHAS[4]!)).toBe(true);
  juntar(); iguales();
  expect(leer(a)).toMatchObject({ coveredCount: 5, balanceMinor: 75_000, cuenta: 125_000 });
});

it("cambiar la moneda en uno y pagar en el otro no detiene la sincronización", () => {
  for (const pagaPrimero of [true, false]) {
    const { a, b, pagar, cambiar, juntar, leer, iguales } = dosAparatos(0);
    const actos = [() => pagar(a, FECHAS[0]!), () => cambiar(b, { currency: "USD" })];
    for (const acto of pagaPrimero ? actos : actos.reverse()) expect(acto()).toBe(true);
    juntar(); iguales();
    expect(leer(b)).toMatchObject({ junta: { currency: "PEN" }, balanceMinor: 15_000, cuenta: 185_000 });
  }
});

it("retirar la junta en uno y pagar en el otro la conserva", () => {
  const { a, b, pagar, juntar, leer, iguales } = dosAparatos(0);
  expect(a.removeJunta("j") && pagar(b, FECHAS[0]!)).toBe(true);
  juntar(); iguales();
  expect(leer(a)).toMatchObject({ balanceMinor: 15_000, cuenta: 185_000 });
});

it("cerrar en uno y recibir el pozo o pagar en el otro deja la junta abierta, sin el gasto del cierre", () => {
  const pozoEntero = dosAparatos();
  expect(pozoEntero.cerrar(pozoEntero.a) && pozoEntero.pozo(pozoEntero.b, 90_000)).toBe(true);
  pozoEntero.juntar(); pozoEntero.iguales();
  expect(pozoEntero.leer(pozoEntero.a)).toMatchObject({ status: "recibida", balanceMinor: -45_000, cuenta: 245_000 });
  const pago = dosAparatos();
  expect(pago.pagar(pago.b, FECHAS[3]!) && pago.cerrar(pago.a)).toBe(true);
  pago.juntar(); pago.iguales();
  expect(pago.leer(pago.b)).toMatchObject({ balanceMinor: 60_000, cuenta: 140_000 });
  expect(pago.leer(pago.b).junta.closedOn).toBeUndefined();
});

it("un cierre sin cambios a la vez se conserva", () => {
  const { a, cerrar, juntar, leer, iguales } = dosAparatos();
  expect(cerrar(a)).toBe(true);
  juntar(); iguales();
  expect(leer(a)).toMatchObject({ status: "cerrada", balanceMinor: 0, cuenta: 155_000 });
});
