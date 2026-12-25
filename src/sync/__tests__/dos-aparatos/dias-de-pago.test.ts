/* Los días de pago de un préstamo, cambiados a la vez en dos aparatos. Montos inventados. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarBanco, vivos, type Aparato } from "./banco";
import { loanSchedule } from "../../../data/selectors";
import type { Loan } from "../../../data/model";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const HOY = "2026-12-05";
const abierto = (date: string) => ({ date, open: true as const });

const montar = async () => {
  const banco = await montarBanco();
  const tel = await banco.aparato("Ana", "a@ejemplo.pe");
  await banco.en(tel, () => {
    tel.store.upsertAccount({ id: "s", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" });
    tel.store.upsertLoan({ id: "l", name: "Préstamo de Rocco", lenderName: "Rocco", lenderKind: "person", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-11-01", schedule: [abierto("2026-12-20"), abierto("2027-01-20"), { date: "2027-02-20", amountMinor: 20_000 }], scheduleBaseMinor: 100_000 });
    tel.store.upsertLoan({ id: "v", name: "Variable", currency: "PEN", openingBalanceMinor: 300_000, openingAsOf: "2026-11-20", installmentMinor: 30_000, dueDay: 28, variable: true });
  });
  const pc = await banco.otroAparatoDe(tel);
  await banco.en(pc, () => { pc.store.switchProfile(tel.yo); });
  await banco.sincronizar(pc, tel, pc);
  const libro = (x: Aparato) => banco.leer(x, () => x.store.documentOf(tel.yo)!);
  const prestamo = (x: Aparato, id = "l") => libro(x).loans.find((l: Loan) => l.id === id)!;
  const paga = (x: Aparato, amountMinor: number, date: string, id = "l") => banco.en(x, () => { expect(x.store.payLoan({ kind: "transfer", amountMinor, date: HOY, from: { kind: "account", id: "s" }, to: { kind: "loan", id } }, { settles: { date, amountMinor } })).toBe(true); });
  const dias = (x: Aparato, schedule: Loan["schedule"]) => banco.en(x, () => { expect(x.store.upsertLoan({ id: "l", name: "Préstamo de Rocco", currency: "PEN", schedule, scheduleBaseMinor: 100_000 })).toBe(true); });
  const juntar = async () => { for (const x of [tel, pc]) x.sinSenal = false; await banco.sincronizar(tel, pc, tel, pc); };
  const lee = (x: Aparato) => loanSchedule(libro(x), prestamo(x), HOY).map((d) => `${d.date} ${d.open ? "por definir" : d.pendingMinor}`);
  return { banco, tel, pc, libro, prestamo, paga, dias, juntar, lee };
};

describe.each([["el pago", "antes"], ["el pago", "después"]])("%s %s de cambiar los días en el otro aparato", (_, cuando) => {
  it("conserva el día agregado y el monto pagado", async () => {
    const m = await montar();
    m.tel.sinSenal = m.pc.sinSenal = true;
    const actos = [() => m.paga(m.tel, 10_000, "2026-12-20"), () => m.dias(m.pc, [...m.prestamo(m.pc).schedule!, abierto("2027-03-20")])];
    for (const acto of cuando === "antes" ? actos : actos.reverse()) { m.banco.reloj.avanzar(60_000); await acto(); }
    await m.juntar();
    for (const x of [m.tel, m.pc]) expect(m.lee(x)).toEqual(["2026-12-20 0", "2027-01-20 por definir", "2027-02-20 20000", "2027-03-20 por definir"]);
  });
  it("un día que se quitó no vuelve", async () => {
    const m = await montar();
    m.tel.sinSenal = m.pc.sinSenal = true;
    const actos = [() => m.paga(m.tel, 10_000, "2026-12-20"), () => m.dias(m.pc, m.prestamo(m.pc).schedule!.filter((d) => d.date !== "2027-01-20"))];
    for (const acto of cuando === "antes" ? actos : actos.reverse()) { m.banco.reloj.avanzar(60_000); await acto(); }
    await m.juntar();
    for (const x of [m.tel, m.pc]) expect(m.lee(x)).toEqual(["2026-12-20 0", "2027-02-20 20000"]);
  });
});

it("cambiar a cuota mensual en un aparato no se mezcla con los días del otro", async () => {
  const m = await montar();
  m.tel.sinSenal = m.pc.sinSenal = true;
  await m.paga(m.tel, 10_000, "2026-12-20");
  m.banco.reloj.avanzar(60_000);
  await m.banco.en(m.pc, () => { m.pc.store.upsertLoan({ ...m.prestamo(m.pc), schedule: undefined, scheduleBaseMinor: undefined, installmentMinor: 20_000, dueDay: 15 }); });
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.prestamo(x)).toMatchObject({ installmentMinor: 20_000, dueDay: 15 });
  for (const x of [m.tel, m.pc]) expect(m.prestamo(x).schedule).toBeUndefined();
});

it("dos cuotas variables definidas a la vez quedan las dos", async () => {
  const m = await montar();
  m.tel.sinSenal = m.pc.sinSenal = true;
  await m.paga(m.tel, 35_000, "2026-12-28", "v");
  m.banco.reloj.avanzar(60_000);
  await m.paga(m.pc, 28_000, "2027-01-28", "v");
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.prestamo(x, "v").installmentsOn!.map((d) => [d.month, d.amountMinor])).toEqual([["2026-12", 35_000], ["2027-01", 28_000]]);
});

it("eliminar el pago en un aparato y corregirlo después en el otro deja el día por definir", async () => {
  const m = await montar();
  await m.paga(m.tel, 10_000, "2026-12-20");
  await m.juntar();
  const pago = vivos(m.libro(m.tel).movements)[0]!;
  m.tel.sinSenal = m.pc.sinSenal = true;
  await m.banco.en(m.tel, () => { expect(m.tel.store.removeMovement(pago.id)).toBe(true); });
  m.banco.reloj.avanzar(60_000);
  await m.banco.en(m.pc, () => { expect(m.pc.store.editMovement(pago.id, { ...pago, amountMinor: 12_000 } as never)).toBe(true); });
  await m.juntar();
  expect(m.lee(m.tel)).toEqual(m.lee(m.pc));
  expect(vivos(m.libro(m.tel).movements)).toEqual([]);
  expect(m.lee(m.tel)[0]).toBe("2026-12-20 por definir");
});

it.each(["el pago", "los días"])("lo pagado antes de volver a programar no cubre los días nuevos (%s al final)", async (ultimo) => {
  const m = await montar();
  await m.paga(m.tel, 10_000, "2026-12-20");
  await m.juntar();
  m.tel.sinSenal = m.pc.sinSenal = true;
  // Como los guarda la hoja «Días de pago»: sin los ya pagados y sobre el saldo de hoy.
  const programar = () => m.banco.en(m.pc, () => { expect(m.pc.store.upsertLoan({ id: "l", name: "Préstamo de Rocco", currency: "PEN", schedule: [abierto("2027-01-20"), { date: "2027-02-20", amountMinor: 20_000 }, abierto("2027-03-20")], scheduleBaseMinor: 90_000 })).toBe(true); });
  const actos = [programar, () => m.paga(m.tel, 5_000, "2027-01-20")];
  for (const acto of ultimo === "el pago" ? actos : actos.reverse()) { m.banco.reloj.avanzar(60_000); await acto(); }
  await m.juntar();
  for (const x of [m.tel, m.pc]) expect(m.lee(x)).toEqual(["2027-01-20 0", "2027-02-20 20000", "2027-03-20 por definir"]);
});
