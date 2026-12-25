// Primeros pasos: saldo de hoy, sin presupuesto inventado, Yape y Plin.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { bootstrap } from "../../data/migrate";
import { balanceDeclared, firstStepsForm, firstStepsStage, pendingSteps, spentToday, startingSteps } from "../../data/firstSteps";
import { MemoryAdapter, Repository } from "../../data/repository";
import { demoDocument, seedDocument, seedHouseholdDocument, type ProfileDocument } from "../../data/model";
import { accountBalance } from "../../data/selectors";
import { isValidDocumentShape } from "../../data/schema";
import { mergeDocuments, mergeRegistries } from "../../sync/merge";
import { addDays, todayISO } from "../../data/dates";

const freshStore = () => new FlowStore(new MemoryAdapter());
const doc = (s: FlowStore) => s.getSnapshot().document;
const gastoDeHoy = { kind: "expense", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;

afterEach(() => { vi.useRealTimers(); });

describe("un perfil nuevo", () => {
  it("nace sin presupuesto en ninguna categoría", () => {
    expect(doc(freshStore()).categories.filter((c) => c.budgetMinor != null)).toEqual([]);
  });

  it("pregunta cuánta plata hay, y sólo el primero del aparato", () => {
    const s = freshStore();
    expect(firstStepsStage(doc(s))).toBe("ask");
    s.createProfile("Negocio", "personal");
    s.switchProfile(s.getSnapshot().registry.profiles.find((p) => p.name === "Negocio")!.id);
    expect(firstStepsStage(doc(s))).toBeNull();
  });

  it("la casa y la demo no lo preguntan", () => {
    expect(firstStepsStage(seedHouseholdDocument("c", 1, "2026-12-21"))).toBeNull();
    expect(firstStepsStage(demoDocument("d", 1, "2026-12-21"))).toBeNull();
  });
});

describe("decir cuánta plata hay", () => {
  it("el saldo de hoy es el escrito aunque ya hubiera un gasto, y lo siguiente se descuenta", () => {
    vi.useFakeTimers({ now: new Date("2026-12-21T15:00:00-05:00") });
    const s = freshStore();
    s.addMovement({ ...gastoDeHoy, date: todayISO() });
    expect(accountBalance(doc(s), "acc-bank", todayISO())).toBe(-1_500);
    vi.advanceTimersByTime(1_000);
    expect(s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 80_000 }, { id: "acc-cash", balanceMinor: 5_000 }] })).toBe(true);
    expect(accountBalance(doc(s), "acc-bank", todayISO())).toBe(80_000);
    expect(accountBalance(doc(s), "acc-cash", todayISO())).toBe(5_000);
    vi.advanceTimersByTime(1_000);
    s.addMovement({ ...gastoDeHoy, date: todayISO() });
    expect(accountBalance(doc(s), "acc-bank", todayISO())).toBe(78_500);
    // El gasto anterior sigue registrado: sólo cambia de dónde parte el saldo.
    expect(spentToday(doc(s), "PEN", todayISO())).toBe(3_000);
    expect(isValidDocumentShape(doc(s))).toBe(true);
  });

  it("enlaza sólo los medios elegidos, y un Deshacer devuelve todo", () => {
    const s = freshStore();
    const wallets = firstStepsForm(doc(s)).wallets.map((w) => w.id);
    expect(wallets).toEqual(["inst-yape", "inst-plin"]);
    s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 100 }], wallets: { instrumentIds: ["inst-yape"], accountId: "acc-bank" } });
    const by = (id: string) => doc(s).paymentInstruments.find((i) => i.id === id)?.accountId;
    expect([by("inst-yape"), by("inst-plin")]).toEqual(["acc-bank", undefined]);
    expect(firstStepsStage(doc(s))).toBeNull();
    expect(s.undo()).toBe(true);
    expect(by("inst-yape")).toBeUndefined();
    expect(accountBalance(doc(s), "acc-bank", todayISO())).toBe(0);
    expect(firstStepsStage(doc(s))).toBe("ask");
  });

  it("cero es una respuesta: no se vuelve a preguntar", () => {
    const s = freshStore();
    s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 0 }] });
    expect(firstStepsStage(doc(s))).toBeNull();
  });

  it("rechaza montos negativos, cuentas ajenas y el perfil de la casa", () => {
    const s = freshStore();
    expect(s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: -1 }] })).toBe(false);
    expect(s.declareFirstBalances({ balances: [{ id: "nope", balanceMinor: 1 }] })).toBe(false);
    expect(s.declareFirstBalances({ balances: [] })).toBe(false);
    s.createProfile("Casa", "shared", [s.getSnapshot().registry.activeProfileId]);
    s.switchProfile(s.getSnapshot().registry.profiles.find((p) => p.kind === "shared")!.id);
    expect(s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 1 }] })).toBe(false);
  });
});

describe("\"Ahora no\"", () => {
  it("deja lo gastado hoy hasta que haya un saldo o un ingreso", () => {
    const s = freshStore();
    s.setPreference("firstSteps", "later");
    expect(firstStepsStage(doc(s))).toBe("spent");
    // El sueldo del mes que viene todavía no es plata en la cuenta.
    s.addMovement({ kind: "income", amountMinor: 100_000, date: addDays(todayISO(), 10), accountId: "acc-bank", sourceId: "src-salary" });
    expect(firstStepsStage(doc(s))).toBe("spent");
    s.addMovement({ kind: "income", amountMinor: 100_000, date: todayISO(), accountId: "acc-bank", sourceId: "src-salary" });
    expect(firstStepsStage(doc(s))).toBeNull();
  });

  it("poner el saldo desde Cuentas también lo cierra", () => {
    const s = freshStore();
    s.setPreference("firstSteps", "later");
    s.retakeFrom({ accounts: [{ id: "acc-bank", balanceMinor: 20_000 }] });
    expect(balanceDeclared(doc(s))).toBe(true);
    expect(firstStepsStage(doc(s))).toBeNull();
  });
});

describe("quien ya usaba la app", () => {
  /** Un libro como los de antes: sin la marca, con su presupuesto. */
  const deAntes = (profileId: string): ProfileDocument => {
    const base = seedDocument(profileId, 1_000, "2026-09-20");
    return { ...base, categories: base.categories.map((c) => ({ ...c, budgetMinor: 38_000 })) };
  };

  it("conserva su presupuesto y no ve los primeros pasos, aun con saldo cero", () => {
    const repo = new Repository(new MemoryAdapter());
    const antes = deAntes("p-viejo");
    repo.saveRegistry({ schemaVersion: 3, activeProfileId: "p-viejo", profiles: [{ id: "p-viejo", name: "Personal", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1 }] });
    repo.saveProfile(antes);
    const abierto = bootstrap(repo, 2_000_000, "2026-12-21").document;
    expect(abierto.categories.map((c) => c.budgetMinor)).toEqual(antes.categories.map((c) => c.budgetMinor));
    expect(abierto.preferences.firstSteps).toBeUndefined();
    expect(firstStepsStage(abierto)).toBeNull();
  });

  it("al entrar en un aparato nuevo, el perfil sembrado se va con su pregunta", () => {
    const nuevo = freshStore().getSnapshot().registry;
    const suya = { schemaVersion: 3 as const, activeProfileId: "p-viejo", profiles: [{ id: "p-viejo", name: "Personal", kind: "personal" as const, currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1 }] };
    expect(mergeRegistries(nuevo, suya).profiles.map((p) => p.id)).toEqual(["p-viejo"]);
  });

  it("borrar todo para empezar de cero vuelve a preguntar", () => {
    const s = freshStore();
    s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 100 }] });
    s.startOver();
    expect(firstStepsStage(doc(s))).toBe("ask");
  });
});

it("lo respondido en un aparato vale en el otro, se funda en el orden que sea", () => {
  vi.useFakeTimers({ now: new Date("2026-12-21T15:00:00-05:00") });
  const s = freshStore();
  const pendiente = doc(s);
  vi.advanceTimersByTime(1_000);
  s.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 45_000 }] });
  const respondido = doc(s);
  for (const fundido of [mergeDocuments(pendiente, respondido), mergeDocuments(respondido, pendiente)]) {
    expect(fundido.preferences.firstSteps).toBe("done");
    expect(accountBalance(fundido, "acc-bank", todayISO())).toBe(45_000);
  }
});

describe("los pasos que faltan", () => {
  it("un préstamo llena el tablero, pero no da por hecho el primer gasto", () => {
    const s = freshStore();
    expect(startingSteps(doc(s))).not.toBeNull();
    s.upsertLoan({ name: "Préstamo de Rocco", currency: "PEN", openingBalanceMinor: 60_000 }, { accountId: "acc-bank", amountMinor: 60_000 });
    expect(startingSteps(doc(s))).toBeNull();
    expect(pendingSteps(doc(s))).toEqual({ expense: false, salary: false, fixed: false });
    expect(s.addMovement({ ...gastoDeHoy, date: todayISO() })).toBe(true);
    expect(pendingSteps(doc(s))?.expense).toBe(true);
  });

  it("deshacer desde un aviso viejo no toca el cambio más reciente", () => {
    const s = freshStore();
    s.upsertLoan({ name: "Uno", currency: "PEN", openingBalanceMinor: 100 });
    const token = s.undoToken();
    s.upsertLoan({ name: "Dos", currency: "PEN", openingBalanceMinor: 100 });
    expect(s.undoToken()).not.toBe(token);
    expect(s.undoIf(token)).toBe(false);
    expect(doc(s).loans).toHaveLength(2);
  });
});
