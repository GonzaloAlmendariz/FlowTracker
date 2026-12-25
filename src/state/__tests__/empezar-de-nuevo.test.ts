/* Empezar de nuevo (Gonzalo, 2026-12-24): se van los movimientos y se conservan cuentas,
 * tarjetas y categorías. Las deudas salen de los movimientos: borrarlos no puede cambiarlas.
 * Y AJU-12 (AJU-30): lo borrado no vuelve al sincronizar, y la casa no se toca. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { retakeRows } from "../retakeView";
import { MemoryAdapter } from "../../data/repository";
import type { ProfileDocument, RecurringRule } from "../../data/model";
import { isValidDocumentShape } from "../../data/schema";
import { accountBalance, agreementReading, cardDebt, futureInstallmentBalance, missedDuesBefore } from "../../data/selectors";
import { upcomingPayments } from "../../data/readings";
import { mergeDocuments } from "../../sync/merge";
import { todayISO } from "../../data/dates";
// @ts-expect-error guion sin tipos: los libros inventados de Ana, Rocco y la casa
import { muestra } from "../../../scripts/lib/muestra.mjs";

const vivos = <T extends { deletedAt?: number }>(filas: T[] | undefined) => (filas ?? []).filter((fila) => fila.deletedAt == null);
const doc = (s: FlowStore) => s.getSnapshot().document;
const abrir = (opciones: object, cambiar: (libro: ProfileDocument) => void = () => {}) => {
  const guardado = new MemoryAdapter();
  for (const [clave, valor] of Object.entries(muestra({ perfil: "personal", hoy: todayISO(), ...opciones }) as Record<string, unknown>)) {
    if (clave.endsWith("profile.ana")) cambiar(valor as ProfileDocument);
    guardado.write(clave, JSON.stringify(valor));
  }
  return new FlowStore(guardado);
};
/** Lo que debe cada tarjeta y préstamo: total, estado cerrado, próximo y vencido. */
const deudas = (libro: ProfileDocument) => {
  const { cards, loans } = retakeRows(libro, null, todayISO());
  return [
    ...cards.map((c) => ({ key: c.key, total: c.appMinor, cerrado: c.statementMinor, proximo: c.nextMinor, vencido: c.lateMinor, desde: c.lateSince, luego: futureInstallmentBalance(libro, c.id, todayISO(), c.currency) })),
    ...loans.map((l) => ({ key: l.key, total: l.appMinor, cerrado: 0, proximo: 0, vencido: l.lateMinor, desde: l.lateSince, luego: 0 }))
  ];
};

beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-12-24T15:00:00-05:00") }); });
afterEach(() => { vi.useRealTimers(); });

describe("empezar de nuevo", () => {
  it.each([["2026-12-03", 1], ["2026-12-05", 3], ["2026-12-15", 6], ["2026-12-16", 8], ["2026-12-24", 3], ["2026-12-31", 8], ["2027-02-28", 4]])("al %s con %i ciclos, cada deuda queda como estaba", (dia, ciclos) => {
    vi.setSystemTime(new Date(`${dia}T15:00:00-05:00`));
    const s = abrir({ ciclos });
    const antes = deudas(doc(s));
    const pagosAntes = upcomingPayments(doc(s), todayISO(), 45).filter((p) => p.kind === "tarjeta").map((p) => [p.date, p.amountMinor]);
    vi.advanceTimersByTime(1_000);
    expect(s.startOver()).toBe(true);
    const d = doc(s);
    expect(isValidDocumentShape(d)).toBe(true);
    expect(vivos(d.movements)).toEqual([]);
    const despues = deudas(d);
    expect(despues.map(({ key, total, cerrado, vencido, desde }) => ({ key, total, cerrado, vencido, desde }))).toEqual(antes.map(({ key, total, cerrado, vencido, desde }) => ({ key, total, cerrado, vencido, desde })));
    // Una compra en cuotas no siempre se divide exacta: el céntimo pasa al estado abierto.
    despues.forEach((fila, i) => {
      expect(Math.abs(fila.proximo - antes[i]!.proximo)).toBeLessThanOrEqual(12);
      expect(Math.abs(fila.luego - antes[i]!.luego)).toBeLessThanOrEqual(12);
    });
    expect(upcomingPayments(d, todayISO(), 45).filter((p) => p.kind === "tarjeta").map((p) => p.date)).toEqual(pagosAntes.map(([date]) => date));
  });

  it("conserva cuentas, tarjetas, categorías, ahorro, fijos y el inicio del ciclo", () => {
    const s = abrir({ ciclos: 3, metas: 4 }, (libro) => { libro.preferences.startDayOfMonth = 25; });
    const antes = doc(s);
    s.startOver();
    const d = doc(s);
    for (const lista of ["accounts", "creditCards", "loans", "categories", "categoryGroups", "paymentInstruments", "savingsGoals", "savingsAllocations", "incomeSources", "recurringRules"] as const) {
      expect(vivos<{ id: string; deletedAt?: number }>(d[lista]).map((fila) => fila.id), lista).toEqual(vivos<{ id: string; deletedAt?: number }>(antes[lista]).map((fila) => fila.id));
    }
    expect(d.preferences.startDayOfMonth).toBe(25);
    expect(d.accounts.map((cuenta) => accountBalance(d, cuenta.id))).toEqual([0, 0, 0]);
  });

  it("ningún fijo anterior queda vencido y lo pagado por adelantado no se vuelve a pedir", () => {
    const semanal: RecurringRule = { id: "r-semanal", updatedAt: 1, label: "Clases", type: "expense", amountMinor: 5_000, cadence: "weekly", startDate: "2026-10-05", accountId: "sueldo", categoryId: "salud", paymentMethod: "debit", behavior: "fixed" };
    const s = abrir({ ciclos: 3 }, (libro) => { libro.recurringRules.push(semanal); });
    s.addMovement({ kind: "income", amountMinor: 460_000, accountId: "sueldo", sourceId: "s-sueldo", incomeKind: "sueldo", recurringRuleId: "r-sueldo", date: todayISO() } as never);
    s.startOver();
    const d = doc(s);
    expect(missedDuesBefore(d, todayISO())).toEqual([]);
    const regla = (id: string) => d.recurringRules.find((fila) => fila.id === id)!;
    expect(regla("r-sueldo").skippedDates).toEqual(["2026-12-28"]);
    expect(regla("r-celular").skippedDates).toEqual([]);
    expect(regla("r-semanal").startDate).toBe("2026-12-28"); // sigue siendo lunes
  });

  it("un pago de tarjeta anotado con fecha futura no baja la deuda de hoy", () => {
    const s = abrir({ ciclos: 3 });
    const antes = cardDebt(doc(s), "visa");
    s.addMovement({ kind: "transfer", amountMinor: 20_000, date: "2026-12-30", from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "visa" } } as never);
    s.startOver();
    expect(cardDebt(doc(s), "visa")).toBe(antes);
  });

  it("un acuerdo a medio pagar conserva lo pendiente; uno completo no vuelve como deuda", () => {
    const acuerdo = (id: string, pagadas: number) => (libro: ProfileDocument) => {
      libro.loans.push({ ...libro.loans[0]!, id, name: id, installmentMinor: 10_000, openingBalanceMinor: 30_000, agreement: { stages: [{ id: "e", at: 1, on: "2026-10-01", form: "cuotas", owedMinor: 40_000, dues: ["2026-10-20", "2026-11-20", "2027-01-20"].map((date) => ({ date, amountMinor: 10_000 })) }] } });
      for (let i = 0; i < pagadas; i += 1) libro.movements.push({ id: `${id}-${i}`, kind: "transfer", amountMinor: 10_000, date: `2026-1${Math.min(i, 2)}-05`, createdAt: 2, updatedAt: 2, from: { kind: "account", id: "sueldo" }, to: { kind: "loan", id } });
    };
    const s = abrir({ ciclos: 3 }, (libro) => { acuerdo("medio", 2)(libro); acuerdo("completo", 3)(libro); });
    const antes = agreementReading(doc(s), "medio")!;
    expect(antes.balanceMinor).toBe(10_000);
    s.startOver();
    const lectura = agreementReading(doc(s), "medio")!;
    expect([lectura.balanceMinor, lectura.dues.map((due) => [due.date, due.pendingMinor])]).toEqual([10_000, [["2027-01-20", 10_000]]]);
    expect(vivos(doc(s).loans).map((loan) => loan.id)).toEqual(["auto", "medio"]);
    expect(isValidDocumentShape(doc(s))).toBe(true);
  });

  it("las cuotas de una compra de la casa siguen siendo de la casa", () => {
    const s = abrir({ ciclos: 1 }, (libro) => {
      const monitor = libro.movements.find((m) => m.note === "Monitor")!;
      Object.assign(monitor, { linkId: "lnk-cama", forHousehold: { profileId: "casa", categoryLabel: "Hogar" } });
    });
    s.startOver();
    expect(doc(s).creditCards[0]!.openingInstallments).toMatchObject([{ label: "Monitor", amountMinor: 21_000, forHousehold: { profileId: "casa", linkId: "lnk-cama" } }]);
  });

  it("lo corregido en la guía manda: saldos, deudas y fijos en un solo acto", () => {
    const s = abrir({ ciclos: 3 });
    s.startOver();
    vi.advanceTimersByTime(60_000);
    const comienzo = doc(s);
    expect(s.completeFirstSteps({
      balances: [{ id: "sueldo", balanceMinor: 250_000 }], rules: [],
      changedRules: [{ id: "r-sueldo", amountMinor: 500_000, dueDay: 30 }], removedRuleIds: ["r-gimnasio"],
      debts: { cards: [{ id: "visa", debtMinorByCurrency: { PEN: 30_000 } }], loans: [{ id: "auto", balanceMinor: 900_000 }] }
    })).toBe(true);
    const d = doc(s);
    expect(isValidDocumentShape(d)).toBe(true);
    expect([accountBalance(d, "sueldo"), cardDebt(d, "visa")]).toEqual([250_000, 30_000]);
    const visa = deudas(d)[0]!;
    expect(visa.cerrado + visa.proximo + visa.luego).toBe(30_000);
    expect(deudas(d).find((fila) => fila.key === "l:auto")!.total).toBe(900_000);
    expect(vivos(d.recurringRules).map((regla) => [regla.id, regla.amountMinor, regla.dueDay])).toEqual([["r-sueldo", 500_000, 30], ["r-celular", 9_990, 9], ["r-streaming", 4_790, 18]]);
    s.undo();
    expect(deudas(doc(s))).toEqual(deudas(comienzo));
  });

  it("lo borrado no vuelve al unirse con la copia de la cuenta, y Deshacer lo repone entero", () => {
    const s = abrir({ ciclos: 3 });
    const enLaCuenta = doc(s);
    const antes = deudas(enLaCuenta);
    vi.advanceTimersByTime(5);
    expect(s.startOver()).toBe(true);
    const nuevo = doc(s);
    for (const fundido of [nuevo, mergeDocuments(enLaCuenta, nuevo), mergeDocuments(nuevo, enLaCuenta)]) {
      expect(vivos(fundido.movements)).toEqual([]);
      expect(deudas(fundido)).toEqual(deudas(nuevo));
      expect(fundido.preferences.firstSteps).toBe("pending");
    }
    vi.advanceTimersByTime(5);
    expect(s.undo()).toBe(true);
    for (const fundido of [doc(s), mergeDocuments(nuevo, doc(s)), mergeDocuments(doc(s), nuevo)]) {
      expect(vivos(fundido.movements)).toHaveLength(vivos(enLaCuenta.movements).length);
      expect(deudas(fundido)).toEqual(antes);
    }
  });

  it("en la casa se niega y no toca nada", () => {
    const s = new FlowStore(new MemoryAdapter());
    const casa = s.createProfile("Casa", "shared", [doc(s).profileId])!.id;
    s.switchProfile(casa);
    const antes = JSON.stringify(doc(s));
    expect(s.startOver()).toBe(false);
    expect(JSON.stringify(doc(s))).toBe(antes);
  });

  it("ya sincronizado, deshacer devuelve también saldos, puntos de partida y estados", () => {
    const s = abrir({ ciclos: 3 }, (libro) => {
      const visa = libro.creditCards.find((card) => card.id === "visa")!;
      visa.statements = [{ id: "st-1", at: 1, closeOn: "2026-11-15", totalMinorByCurrency: { PEN: 1_000 } }];
    });
    const nube = structuredClone(doc(s));
    const foto = (libro: ProfileDocument) => ({
      cuentas: libro.accounts.map((a) => [a.id, a.openingBalanceMinor, a.openingAsOf, a.checkpoints ?? [], accountBalance(libro, a.id)]),
      tarjetas: libro.creditCards.map((c) => [c.id, c.openingDebtMinor, c.checkpoints ?? [], c.statements ?? [], c.openingInstallments ?? [], cardDebt(libro, c.id)]),
      vivos: vivos(libro.movements).length
    });
    const antes = foto(doc(s));
    const sincronizar = (arriba: ProfileDocument) => {
      const junto = mergeDocuments(arriba, doc(s));
      expect(s.adoptRemoteDocument(junto.profileId, junto)).toBe(true);
      return structuredClone(junto);
    };
    vi.advanceTimersByTime(1_000);
    s.startOver();
    vi.advanceTimersByTime(1_000);
    let arriba = sincronizar(nube);
    vi.advanceTimersByTime(1_000);
    s.completeFirstSteps({ balances: [{ id: "sueldo", balanceMinor: 240_000 }], rules: [] });
    vi.advanceTimersByTime(1_000);
    arriba = sincronizar(arriba);
    vi.advanceTimersByTime(1_000);
    expect(s.undo()).toBe(true);
    expect(s.undo()).toBe(true);
    expect(foto(doc(s))).toEqual(antes);
    expect(foto(mergeDocuments(arriba, doc(s)))).toEqual(antes);
  });

  it("deshacer «Quitar» del único punto de partida lo devuelve, ya sincronizado", () => {
    const s = abrir({ ciclos: 1 });
    vi.advanceTimersByTime(1_000);
    s.retakeFrom({ accounts: [{ id: "sueldo", balanceMinor: 50_000 }] });
    const nube = structuredClone(doc(s));
    vi.advanceTimersByTime(1_000);
    expect(s.removeCheckpoint(doc(s).accounts.find((a) => a.id === "sueldo")!.checkpoints![0]!.id)).toBe(true);
    s.adoptRemoteDocument(nube.profileId, mergeDocuments(nube, doc(s)));
    vi.advanceTimersByTime(1_000);
    s.undo();
    expect(accountBalance(doc(s), "sueldo")).toBe(50_000);
  });
});
