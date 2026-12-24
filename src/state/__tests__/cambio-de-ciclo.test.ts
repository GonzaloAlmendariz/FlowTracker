/* Las fallas que aparecían al cambiar de ciclo (2026-12-23): ciclo desde el 25 y
 * depósito a la casa el 30. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { houseCycle } from "../../data/houseCycle";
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
  const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c1", monto: "88.80", comercio: "Tambo Larco", fecha: "2026-12-26", recibidaEn: Date.parse("2026-12-26T17:00:00Z"), ...over } as CapturaDelAtajo);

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
