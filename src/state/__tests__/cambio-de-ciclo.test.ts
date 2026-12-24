/* Las fallas que aparecían al cambiar de ciclo (2026-12-23): ciclo desde el 25 y
 * depósito a la casa el 30. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { depositAfterExpense, houseCycle, houseFund, nextDeposits, unrecordedDeposit } from "../../data/houseCycle";
import { discountBefore, freshStartResult, withFreshStart, withoutFreshStart } from "../../data/houseFreshStart";
import { mediosPropios, idDelMedioPropio } from "../mediosPropios";
import { accountBalance, householdCashBoxId, householdCommonAccountId } from "../../data/selectors";
import { paydayOutlook } from "../../data/outlook";
import { personalCycleView } from "../../data/personalCycle";
import { posibleRepetido, type CapturaDelAtajo } from "../../data/captures";
import { reminderItems, reminderMessage } from "../../lib/dueReminder";
import { availableLines, pathDateLabel } from "../../components/PersonalCycle";
import { accountOptions, cambioDeCiclo } from "../display";

const hoy = (fecha: string) => vi.setSystemTime(new Date(`${fecha}T17:00:00Z`));
beforeEach(() => { vi.useFakeTimers(); hoy("2026-12-26"); });
afterEach(() => { vi.useRealTimers(); });

const armar = () => {
  const store = new FlowStore(new MemoryAdapter());
  const ana = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [ana, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  const members = [ana, rocco];
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: members, openingBalanceMinor: 60_000, openingAsOf: "2026-11-01" } as never);
  const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
  store.setPreference("startDayOfMonth", 25);
  store.upsertRecurringRule({ label: "Alquiler", type: "expense", amountMinor: 200_000, cadence: "monthly", dueDay: 4, categoryId: store.householdCategories(casa)[0].id, accountId: comun, paymentMethod: "debit", behavior: "fixed", startDate: "2026-10-04" } as never);
  for (const id of members) store.setHouseholdAgreement(id, { contributionDay: 30 });
  store.switchProfile(ana);
  store.setPreference("startDayOfMonth", 25);
  store.upsertAccount({ name: "Sueldo", currency: "PEN", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" } as never);
  const sueldo = store.getSnapshot().document.accounts.find((a) => a.name === "Sueldo")!.id;
  store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 4, dueDay: 1, openingDebtMinor: 0, openingAsOf: "2026-09-01" } as never);
  const visa = store.getSnapshot().document.creditCards.find((card) => card.name === "Visa")!.id;
  const comprar = (note: string, amountMinor: number, date: string, extra = {}) =>
    expect(store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: ana, amountMinor, date, note, sharedCategoryId: store.householdCategories(casa)[0].id, behavior: "flexible", instrument: { method: "debit", accountId: sueldo }, ...extra } as never)).toBe(true);
  const depositar = (amountMinor: number, date: string) =>
    expect(store.addContribution({ amountMinor, date, fromAccountId: sueldo, toProfileId: casa, toAccountId: comun })).toBe(true);
  const aportes = (date: string) => store.householdCashEvents(date, 20, "PEN").filter((event) => event.kind === "houseContribution");
  const disponible = (date: string) => {
    const doc = store.getSnapshot().document;
    return personalCycleView(doc, paydayOutlook(doc, date, "PEN", store.householdCashEvents(date, 60, "PEN")));
  };
  const ciclo = (key: string, asOf: string) => houseCycle(store.documentOf(casa)!, key, members, asOf);
  return { store, ana, rocco, casa, members, comun, sueldo, visa, comprar, depositar, aportes, disponible, ciclo };
};

describe("el depósito a la casa que no se hizo", () => {
  it("se sigue descontando después de su día, igual que en la casa", () => {
    const { aportes, disponible, ciclo } = armar();
    const antes = disponible("2026-12-29").availableMinor;
    for (const date of ["2026-12-30", "2026-12-31", "2027-01-15", "2027-01-24"]) {
      hoy(date);
      expect(aportes(date)[0].amountMinor).toBe(ciclo("2027-01", date).members[0].pendingMinor);
      expect(disponible(date).availableMinor).toBe(antes);
    }
    expect(aportes("2026-12-30")[0]).not.toHaveProperty("overdue");
    expect(aportes("2027-01-02")[0]).toMatchObject({ date: "2027-01-02", dueOn: "2026-12-30", overdue: true, amountMinor: 100_000 });
  });

  it("al registrarlo se descuenta una sola vez, y gastar de más después no lo vuelve a pedir", () => {
    const { store, casa, comun, depositar, aportes, disponible, ciclo } = armar();
    const antes = disponible("2026-12-29").availableMinor;
    hoy("2027-01-02");
    depositar(100_000, "2027-01-02");
    expect(aportes("2027-01-02")).toEqual([]);
    expect(disponible("2027-01-02").availableMinor).toBe(antes);
    store.switchProfile(casa);
    store.addMovement({ kind: "expense", amountMinor: 50_000, date: "2027-01-02", paymentMethod: "debit", accountId: comun, categoryId: store.householdCategories(casa)[1].id, behavior: "flexible" });
    store.switchProfile(store.getSnapshot().registry.profiles[0].id);
    expect(aportes("2027-01-02")).toEqual([]);
    expect(ciclo("2027-01", "2027-01-02").members[0].pendingMinor).toBe(0);
  });

  it("dice «Pendiente» con su fecha, y el aviso al abrir también", () => {
    const { aportes, disponible } = armar();
    hoy("2027-01-02");
    const view = disponible("2027-01-02");
    expect(availableLines(view).find((line) => line.kind === "house")).toMatchObject({ amountMinor: 100_000, when: expect.stringMatching(/^Pendiente del 30 dic/) });
    expect(pathDateLabel(view.path.find((row) => row.kind === "house")!, "2027-01-02")[0]).toBe("Pendiente");
    const aviso = reminderMessage(reminderItems([], aportes("2027-01-02"), "2027-01-02", 3), "2027-01-02", String, (iso) => iso);
    expect(aviso).toBe("Aporte a Casa quedó sin registrar (vencía el 2026-12-30).");
  });
});

describe("una compra de la casa en cuotas", () => {
  const cama = (visa: string) => ({ instrument: { method: "credit", cardId: visa, cardCurrency: "PEN" }, installments: { count: 5, startMonth: "2027-01" } });
  const cuotas = (casa: ReturnType<typeof armar>, compra: string) => {
    hoy(compra);
    casa.comprar("Cama", 200_000, compra, cama(casa.visa));
    return ["2027-01", "2027-02", "2027-06", "2027-07"].map((key) => casa.ciclo(key, "2027-07-20").members[0].advancedMinor);
  };

  it("hecha después del depósito, cobra las cinco desde el ciclo siguiente", () => {
    expect(cuotas(armar(), "2027-01-02")).toEqual([0, 40_000, 40_000, 0]);
  });

  it("hecha hasta el día del depósito, empieza en ese ciclo", () => {
    expect(cuotas(armar(), "2026-12-30")).toEqual([40_000, 40_000, 0, 0]);
  });
});

describe("las cuentas de la casa", () => {
  it("«Pagado con» no ofrece la caja, salvo en un gasto que ya la tenía", () => {
    const { store, casa, comprar } = armar();
    comprar("Pan", 1_000, "2026-12-26");
    const doc = store.documentOf(casa)!;
    const caja = householdCashBoxId(doc)!;
    expect(accountOptions(doc).map((option) => option.id)).not.toContain(caja);
    expect(accountOptions(doc, { accountId: caja }).map((option) => option.id)).toContain(caja);
  });

  it.each(["con aportes", "sin nada registrado"])("abrir otra no reemplaza a la común, %s", (caso) => {
    const { store, ana, casa, members, comun, depositar } = armar();
    store.switchProfile(casa);
    // Como queda si se abrió antes de que entrara Rocco.
    store.upsertAccount({ id: comun, name: "Cuenta común", currency: "PEN", holderProfileIds: [ana] });
    store.switchProfile(ana);
    if (caso === "con aportes") depositar(30_000, "2026-12-26");
    store.switchProfile(casa);
    for (let i = 0; i < 5; i += 1) store.upsertAccount({ id: `a${i}`, name: `Ahorro ${i}`, currency: "PEN", holderProfileIds: members, openingBalanceMinor: 0, openingAsOf: "2026-12-26" });
    const doc = store.getSnapshot().document;
    expect(householdCommonAccountId(doc, members)).toBe(comun);
    expect(accountBalance(doc, comun)).toBe(caso === "con aportes" ? 90_000 : 60_000);
    // Archivada, pasa a otra.
    const archivada = { ...doc, accounts: doc.accounts.map((a) => (a.id === comun ? { ...a, archived: true } : a)) };
    expect(householdCommonAccountId(archivada, members)).toBe("a0");
  });
});

describe("«Por anotar» y una compra de la casa ya registrada", () => {
  const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c1", monto: "88.80", comercio: "Tambo Larco", fecha: "2026-12-26", receivedAt: Date.parse("2026-12-26T17:00:00Z"), ...over } as CapturaDelAtajo);

  it("avisa si se pagó desde una cuenta, por la cuenta o por el comercio", () => {
    const { store, comprar, sueldo } = armar();
    comprar("Tambo Larco", 8_880, "2026-12-26");
    const doc = store.getSnapshot().document;
    expect(posibleRepetido(doc, captura({ comercio: "Otro" }), { pagoKey: `acc:${sueldo}` })).toBeDefined();
    expect(posibleRepetido(doc, captura(), { pagoKey: "acc:acc-bank" })).toBeDefined();
    expect(posibleRepetido(doc, captura({ monto: "88.90" }), { pagoKey: `acc:${sueldo}` })).toBeUndefined();
  });

  it("no confunde el aporte a la casa con una compra", () => {
    const { store, depositar, sueldo } = armar();
    depositar(8_880, "2026-12-26");
    expect(posibleRepetido(store.getSnapshot().document, captura(), { pagoKey: `acc:${sueldo}` })).toBeUndefined();
  });
});

describe("la app abierta cuando empieza un ciclo", () => {
  it("pasa al nuevo si se miraba el que estaba en curso", () => {
    expect(cambioDeCiclo("2026-12", "2026-12-24", "2026-12-25", 25)).toEqual({ nuevo: "2027-01", anterior: "2026-12" });
    expect(cambioDeCiclo("2026-10", "2026-12-24", "2026-12-25", 25)).toBeNull();
    expect(cambioDeCiclo("2026-12", "2026-12-23", "2026-12-24", 25)).toBeNull();
  });
});

describe("el próximo depósito, con una sola cifra", () => {
  const de = (casa: ReturnType<typeof armar>, asOf: string) => nextDeposits(casa.store.documentOf(casa.casa)!, casa.members, asOf).find((entry) => entry.row.profileId === casa.ana)!;

  it("es el de este ciclo mientras esté pendiente y, hecho, el siguiente", () => {
    const casa = armar();
    expect(de(casa, "2026-12-26")).toMatchObject({ cycle: "2027-01", amountMinor: 100_000, row: { dueOn: "2026-12-30" } });
    casa.depositar(100_000, "2026-12-26");
    expect(de(casa, "2026-12-26")).toMatchObject({ cycle: "2027-02", amountMinor: 100_000, row: { dueOn: "2027-01-30" } });
  });

  it.each([
    ["antes del día de depósito", "2026-12-26", 30_000, 1],
    ["después del día de depósito", "2027-01-05", 30_000, 1],
    ["más grande que lo que tocaba", "2026-12-26", 250_000, 1],
    ["en cuotas", "2026-12-26", 60_000, 3],
    ["en cuotas, después del depósito", "2027-01-05", 60_000, 3]
  ])("un gasto pagado con lo propio cambia el depósito que se anunció: %s", (_, fecha, amountMinor, count) => {
    const casa = armar();
    hoy(fecha);
    if (fecha > "2026-12-30") casa.depositar(100_000, "2026-12-30");
    const antes = casa.store.documentOf(casa.casa)!;
    const cambio = depositAfterExpense(antes, casa.ana, casa.members, { amountMinor, date: fecha, installmentCount: count }, fecha)!;
    casa.comprar("Mercado", amountMinor, fecha, count > 1 ? { instrument: { method: "credit", cardId: casa.visa, cardCurrency: "PEN" }, installments: { count, startMonth: "2027-01" } } : {});
    const ciclo = cambio.dueOn === "2026-12-30" ? "2027-01" : "2027-02";
    expect(cambio.beforeMinor).toBe(100_000);
    expect(casa.ciclo(ciclo, fecha).members[0].pendingMinor).toBe(cambio.afterMinor);
    expect(cambio.afterMinor).toBeLessThan(cambio.beforeMinor);
  });

  it("con reparto por montos en cuotas anuncia lo mismo que guarda", () => {
    const { store, casa, ana, rocco, members, visa, comprar, ciclo } = armar();
    const split = { mode: "custom" as const, shares: { [rocco]: 30_000 } };
    const cambio = depositAfterExpense(store.documentOf(casa)!, ana, members, { amountMinor: 30_000, date: "2026-12-26", split, installmentCount: 3 }, "2026-12-26");
    comprar("Cama", 30_000, "2026-12-26", { split, instrument: { method: "credit", cardId: visa, cardCurrency: "PEN" }, installments: { count: 3, startMonth: "2027-01" } });
    expect(ciclo("2027-01", "2026-12-26").members[0].pendingMinor).toBe(cambio?.afterMinor ?? 100_000);
    // Sin el reparto, la vista anunciaba una rebaja que no ocurre.
    expect(depositAfterExpense(store.documentOf(casa)!, ana, members, { amountMinor: 30_000, date: "2026-12-26", installmentCount: 3 }, "2026-12-26")?.afterMinor).toBeLessThan(100_000);
  });

  it("un ciclo cerrado sin depósito se pregunta una vez, y «No se hizo» lo cierra y se deshace", () => {
    const { store, casa, ana, rocco, members } = armar();
    hoy("2027-01-26");
    const falta = (id: string) => unrecordedDeposit(store.documentOf(casa)!, id, members, "2027-01-26");
    expect(falta(ana)).toEqual({ cycle: "2027-01", dueOn: "2026-12-30", amountMinor: 100_000 });
    store.switchProfile(casa);
    expect(store.skipHouseDeposit(ana, "2027-01")).toBe(true);
    expect(falta(ana)).toBeUndefined();
    expect(falta(rocco)).toBeDefined();
    expect(store.getSnapshot().document.householdAgreements!.find((row) => row.profileId === ana)).toMatchObject({ contributionDay: 30 });
    store.undo();
    expect(falta(ana)).toBeDefined();
  });

  it("si se registró, no se pregunta", () => {
    const { store, casa, ana, members, depositar } = armar();
    depositar(100_000, "2026-12-30");
    expect(unrecordedDeposit(store.documentOf(casa)!, ana, members, "2027-01-26")).toBeUndefined();
  });
});

describe("el saldo de ciclos anteriores", () => {
  it("no baja con los meses por gastos que cada depósito ya descontó", () => {
    const { store, casa, members, comun, sueldo, comprar, ciclo } = armar();
    store.switchProfile(casa);
    // Con el mercado de 300 que pone Ana, el ciclo gasta los 2,000 previstos y el saldo inicial queda.
    const alquiler = (date: string) => expect(store.addMovement({ kind: "expense", amountMinor: 170_000, date, paymentMethod: "debit", accountId: comun, categoryId: store.householdCategories(casa)[0].id, behavior: "fixed" })).toBe(true);
    const saldos: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const mes = new Date(Date.UTC(2026, 11 + i, 26)).toISOString().slice(0, 10);
      const pago = `${new Date(Date.UTC(2026, 12 + i, 4)).toISOString().slice(0, 10)}`;
      hoy(mes);
      store.switchProfile(members[0]);
      comprar("Mercado", 30_000, mes);
      const key = new Date(Date.UTC(2026, 12 + i, 1)).toISOString().slice(0, 7);
      store.switchProfile(casa);
      for (const row of ciclo(key, mes).members) {
        const origen = row.profileId === members[0] ? sueldo : store.documentOf(row.profileId)!.accounts[0]?.id;
        expect(store.recordHouseholdContribution({ fromProfileId: row.profileId, amountMinor: row.pendingMinor, date: mes, fromAccountId: origen })).toBe(true);
      }
      hoy(pago);
      store.switchProfile(casa);
      alquiler(pago);
      saldos.push(houseFund(store.documentOf(casa)!, members, pago));
    }
    expect(saldos).toEqual(Array(8).fill(60_000));
  });
});

describe("«Empezar de cero» en la casa, con su resultado", () => {
  it("lo que anuncia es lo que queda al guardarlo", () => {
    const { store, casa, ana, members, comun, comprar } = armar();
    comprar("Mercado", 30_000, "2026-12-25");
    store.switchProfile(casa);
    const doc = store.getSnapshot().document;
    expect(discountBefore(doc, members, { date: "2026-12-26" }, "2026-12-26")).toBe(30_000);
    // También pasado el día del depósito, si todavía no se hizo.
    expect(discountBefore(doc, members, { date: "2026-12-26" }, "2027-01-02")).toBe(30_000);
    for (const forgive of [false, true]) {
      const visto = freshStartResult(doc, withFreshStart(doc, { date: "2026-12-26", forgive, balance: { accountId: comun, minor: 45_000 } }, Date.now(), "cp"), members, "2026-12-26");
      expect(store.setHouseholdFreshStart({ date: "2026-12-26", commonAccountId: comun, commonBalanceMinor: 45_000, forgive })).toBe(true);
      const queda = store.getSnapshot().document;
      expect(visto.find((row) => row.key === "comun")).toMatchObject({ beforeMinor: 60_000, afterMinor: accountBalance(queda, comun, "2026-12-26") });
      expect(visto.find((row) => row.profileId === ana)).toMatchObject({ beforeMinor: 70_000, afterMinor: forgive ? 100_000 : 70_000 });
      expect(nextDeposits(queda, members, "2026-12-26").find((entry) => entry.row.profileId === ana)!.amountMinor).toBe(forgive ? 100_000 : 70_000);
      store.undo();
    }
  });

  it("un depósito cubierto con compras vuelve a estar pendiente si no se cuentan", () => {
    const { store, casa, ana, members, comprar } = armar();
    comprar("Refrigeradora", 100_000, "2026-12-25");
    store.switchProfile(casa);
    const doc = store.getSnapshot().document;
    expect(discountBefore(doc, members, { date: "2026-12-26" }, "2026-12-26")).toBe(100_000);
    const visto = freshStartResult(doc, withFreshStart(doc, { date: "2026-12-26", forgive: true }, Date.now(), "cp"), members, "2026-12-26");
    expect(visto.find((row) => row.profileId === ana)).toMatchObject({ beforeMinor: 0, afterMinor: 100_000 });
  });

  it("el día en que abre la cuenta, lo ya registrado se suma al saldo escrito", () => {
    const { store, casa, comun } = armar();
    store.switchProfile(casa);
    const abre = store.getSnapshot().document.accounts.find((cuenta) => cuenta.id === comun)!.openingAsOf;
    hoy(abre);
    expect(store.addMovement({ kind: "expense", amountMinor: 10_000, date: abre, paymentMethod: "debit", accountId: comun, categoryId: store.householdCategories(casa)[0].id, behavior: "flexible" })).toBe(true);
    const corte = (minor: number) => expect(store.setHouseholdFreshStart({ date: abre, commonAccountId: comun, commonBalanceMinor: minor })).toBe(true);
    corte(45_000);
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(35_000);
    corte(50_000);
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(40_000);
    store.setHouseholdFreshStart({});
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(50_000);
  });

  it("quitarlo, deshacer y quitarlo otra vez también devuelve el saldo", async () => {
    const { store, casa, comun } = armar();
    store.switchProfile(casa);
    store.setHouseholdFreshStart({ date: "2026-12-26", commonAccountId: comun, commonBalanceMinor: 45_000 });
    vi.advanceTimersByTime(1_000);
    store.setHouseholdFreshStart({});
    vi.advanceTimersByTime(1_000);
    expect(store.undo()).toBe(true);
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(45_000);
    vi.advanceTimersByTime(1_000);
    store.setHouseholdFreshStart({});
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(60_000);
  });

  it("quitarlo devuelve el saldo que se escribió con él", () => {
    const { store, casa, members, comun } = armar();
    store.switchProfile(casa);
    store.setHouseholdFreshStart({ date: "2026-12-26", commonAccountId: comun, commonBalanceMinor: 45_000, forgive: true });
    expect(accountBalance(store.getSnapshot().document, comun)).toBe(45_000);
    const visto = withoutFreshStart(store.getSnapshot().document, Date.now());
    expect(store.setHouseholdFreshStart({})).toBe(true);
    const doc = store.getSnapshot().document;
    expect(accountBalance(doc, comun)).toBe(60_000);
    expect(accountBalance(visto, comun)).toBe(60_000);
    expect(doc.preferences.householdFreshStartForgive).toBeUndefined();
    expect(nextDeposits(doc, members, "2026-12-26")[0].amountMinor).toBe(100_000);
  });
});

describe("un gasto de la casa con lo propio, sin salir de ella", () => {
  it("ofrece los medios de quien registra con su dueño, y se guarda en los dos libros", () => {
    const { store, ana, casa, visa } = armar();
    const medios = mediosPropios(store.documentOf(ana)!, "Ana", "PEN", "2026-08-01");
    const tarjeta = medios.cards.find((card) => card.name.startsWith("Visa"))!;
    expect(tarjeta).toMatchObject({ id: `mio:${visa}`, name: "Visa · De Ana, crédito" });
    store.switchProfile(casa);
    expect(store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: ana, amountMinor: 8_640, date: "2026-12-26", sharedCategoryId: store.householdCategories(casa)[0].id, behavior: "flexible", instrument: { method: "credit", cardId: idDelMedioPropio(tarjeta.id), cardCurrency: "PEN" } })).toBe(true);
    expect(store.getSnapshot().registry.activeProfileId).toBe(casa);
    const enTuLibro = () => store.documentOf(ana)!.movements.filter((m) => m.deletedAt == null && m.kind === "expense" && m.cardId === visa).length;
    expect(enTuLibro()).toBe(1);
    // El libro de la casa nunca guarda el id de la tarjeta.
    expect(JSON.stringify(store.documentOf(casa)!.movements)).not.toContain(visa);
    store.undo();
    expect(enTuLibro()).toBe(0);
  });
});
