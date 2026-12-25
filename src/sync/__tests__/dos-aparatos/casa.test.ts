/* La casa usada por dos personas, cada una en su teléfono.
 *
 * Cada caso es algo que una pareja hace un martes cualquiera: anotar a la vez,
 * quedarse sin señal, borrar lo que el otro puso, salir y volver. Todos fallaban
 * antes de `camposMarcados`, `reparar` y `alinear`, salvo los que lo digan. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import { accountBalance, householdAgreementsOf, householdCashBoxId, householdCyclePlan, householdPositions } from "../../../data/selectors";
import type { Category, ExpenseMovement, Movement, ProfileDocument, RecurringRule } from "../../../data/model";
import { houseCycle } from "../../../data/houseCycle";
import { houseSaldo } from "../../../data/houseSaldo";
import { gastosRepetidos } from "../../../data/gastoRepetido";
import { contenidoCompartido } from "../../merge";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const categoria = (doc: ProfileDocument, i = 0): Category => vivos(doc.categories).filter((c) => !c.archived)[i];
const gastos = (doc: ProfileDocument): ExpenseMovement[] => vivos(doc.movements as Movement[]).filter((m): m is ExpenseMovement => m.kind === "expense");
const fase = (x: Aparato) => x.account.getSnapshot().phase;
const caja = (doc: ProfileDocument) => { const id = householdCashBoxId(doc); return id ? accountBalance(doc, id) : 0; };
const adelanta = (x: Aparato, casa: string, amountMinor: number, note: string) => x.store.addHouseholdAdvance({
  sharedProfileId: casa, payerProfileId: x.yo, amountMinor, date: "2026-12-05", note,
  sharedCategoryId: categoria(x.store.documentOf(casa)!).id, behavior: "flexible",
  instrument: { method: "debit", accountId: x.store.documentOf(x.yo)!.accounts[0].id }
});
const fijo = (doc: ProfileDocument, label: string, amountMinor: number, categoryId = categoria(doc).id) => ({
  label, type: "expense", amountMinor, dueDay: 5, cadence: "monthly", startDate: "2026-11-01", categoryId
}) as Omit<RecurringRule, "id" | "updatedAt">;
const montar = async (opciones?: { lugar?: boolean }) => { const banco = await montarBanco(); return { banco, ...(await montarCasa(banco, opciones)) }; };

describe("los dos escriben a la vez", () => {
  it("el primer adelanto de cada uno deja una sola caja y las mismas cuentas en los dos", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo); await abrir(a, a.yo);
    await banco.en(g, () => { expect(adelanta(g, casa, 5_000, "pan")).toBeTruthy(); });
    banco.reloj.avanzar();
    await banco.en(a, () => { expect(adelanta(a, casa, 3_000, "gas")).toBeTruthy(); });
    await banco.sincronizar(g, a, g, a);

    for (const x of [g, a]) {
      const doc = documento(x);
      expect(vivos(doc.accounts).filter((c) => c.liquidity === "caja")).toHaveLength(1);
      expect(caja(doc)).toBe(0);
      const cuentas = householdPositions(doc, [g.yo, a.yo]);
      expect(cuentas.map((c) => [c.profileId, c.advancedMinor])).toEqual([[g.yo, 5_000], [a.yo, 3_000]]);
    }
    expect(contenidoCompartido(documento(g))).toBe(contenidoCompartido(documento(a)));
  });

  it("cambian el mismo acuerdo: queda uno y los dos leen el mismo porcentaje", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, casa); await abrir(a, casa);
    await banco.en(g, () => { g.store.setHouseholdAgreement(g.yo, { sharePercent: 60 }); });
    banco.reloj.avanzar();
    await banco.en(a, () => { a.store.setHouseholdAgreement(g.yo, { sharePercent: 55, contributionDay: 30 }); });
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) expect(householdAgreementsOf(documento(x))).toEqual([{ profileId: g.yo, sharePercent: 55, contributionDay: 30 }]);
  });

  it("ajustan la misma partida del ciclo: el alquiler cuenta una vez", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, casa); await abrir(a, casa);
    await banco.en(g, () => { g.store.upsertRecurringRule(fijo(documento(g), "Alquiler", 200_000)); });
    await banco.sincronizar(g, a);
    const regla = vivos(documento(a).recurringRules)[0];
    await banco.en(g, () => { g.store.setPlanLine({ cycle: "2026-12", ruleId: regla.id, label: regla.label, plannedMinor: 210_000, included: true }); });
    banco.reloj.avanzar();
    await banco.en(a, () => { a.store.setPlanLine({ cycle: "2026-12", ruleId: regla.id, label: regla.label, plannedMinor: 205_000, included: true }); });
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) expect(householdCyclePlan(documento(x), "2026-12").plannedMinor).toBe(205_000);
  });

  it.each([["ahorro", "ahorro"], ["ahorro", "descontar"], ["descontar", "descontar"]] as const)("eligen a la vez el destino del saldo de enero, %s y %s: vale uno solo", async (deG, deA) => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    banco.reloj.avanzar(36 * 86_400_000);
    await abrir(g, casa); await abrir(a, casa);
    await banco.en(g, () => {
      g.store.setPreference("startDayOfMonth", 1);
      g.store.upsertRecurringRule({ ...fijo(documento(g), "Mercado", 200_000), dueDay: undefined, startDate: "2027-01-01" });
      expect(g.store.recordHouseholdContribution({ fromProfileId: g.yo, amountMinor: 126_000, date: "2027-01-09" })).toBe(true);
    });
    banco.reloj.avanzar(26 * 86_400_000);
    await banco.sincronizar(g, a);
    await banco.en(g, () => { expect(g.store.setHouseSaldo(deG)).toBe(true); });
    banco.reloj.avanzar();
    await banco.en(a, () => { expect(a.store.setHouseSaldo(deA)).toBe(true); });
    await banco.sincronizar(g, a, g, a);
    const members = [g.yo, a.yo];
    for (const x of [g, a]) {
      const doc = banco.leer(x, () => documento(x));
      const saldo = banco.leer(x, () => houseSaldo(doc, members))!;
      const guardado = deG === "ahorro";
      expect(saldo).toMatchObject({ cycle: "2027-01", amountMinor: 126_000, destino: guardado ? "ahorro" : "descontar" });
      expect(vivos(doc.accounts).filter((cuenta) => cuenta.liquidity === "ahorro").map((cuenta) => accountBalance(doc, cuenta.id))).toEqual(guardado ? [126_000] : []);
      expect(houseCycle(doc, "2027-02", members).members.reduce((total, row) => total + row.saldoMinor, 0)).toBe(guardado ? 0 : 126_000);
    }
    expect(contenidoCompartido(documento(g))).toBe(contenidoCompartido(documento(a)));
  });

  it("uno cambia el monto desde un ciclo y el otro lo apaga: valen las dos decisiones", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, casa); await abrir(a, casa);
    await banco.en(g, () => { g.store.upsertRecurringRule(fijo(documento(g), "Alquiler", 200_000)); });
    await banco.sincronizar(g, a);
    const regla = vivos(documento(a).recurringRules)[0];
    const base = { cycle: "2027-01", ruleId: regla.id, label: regla.label };
    await banco.en(g, () => { g.store.setPlanLine({ ...base, plannedMinor: 200_000, included: true }); });
    await banco.sincronizar(g, a);
    await banco.en(g, () => { g.store.setPlanLine({ ...base, plannedMinor: 210_000, included: true }, "desde"); });
    banco.reloj.avanzar();
    await banco.en(a, () => { a.store.setPlanLine({ ...base, plannedMinor: 200_000, included: false }); });
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) {
      expect(householdCyclePlan(documento(x), "2027-01").lines[0]).toMatchObject({ plannedMinor: 210_000, included: false });
      expect(householdCyclePlan(documento(x), "2027-03").lines[0]).toMatchObject({ plannedMinor: 210_000, included: true });
    }
  });

  it("uno corrige el monto y el otro la categoría: valen las dos correcciones", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "mercado"); });
    await banco.sincronizar(g, a);
    await abrir(a, casa);
    const [gasto] = gastos(documento(a));
    const otra = categoria(documento(a), 2).id;
    await banco.en(g, () => { expect(g.store.editHouseholdAdvance({ movementId: gastos(documento(g, g.yo))[0]?.id ?? vivos(documento(g, g.yo).movements)[0].id, amountMinor: 8_000, date: gasto.date })).toBeTruthy(); });
    banco.reloj.avanzar();
    await banco.en(a, () => { expect(a.store.recategorizeMovement(gasto.id, otra)).toBe(true); });
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) {
      expect(gastos(documento(x)).map((m) => [m.amountMinor, m.categoryId])).toEqual([[8_000, otra]]);
      expect(caja(documento(x))).toBe(0);
    }
  });

  it("uno borra el gasto y el otro lo recategoriza: queda borrado entero y la caja en cero", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.sincronizar(g, a);
    await abrir(g, casa); await abrir(a, casa);
    const [gasto] = gastos(documento(a));
    await banco.en(g, () => { expect(g.store.removeMovement(gasto.id)).toBe(true); });
    banco.reloj.avanzar();
    await banco.en(a, () => { expect(a.store.recategorizeMovement(gasto.id, categoria(documento(a), 2).id)).toBe(true); });
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) { expect(vivos(documento(x).movements)).toEqual([]); expect(caja(documento(x))).toBe(0); }
  });

  it("uno borra una categoría que el otro acaba de usar en un fijo: ninguno deja de sincronizar", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, casa); await abrir(a, casa);
    const usada = categoria(documento(g), 3);
    await banco.en(g, () => { expect(g.store.removeCategory(usada.id)).toBe(true); });
    banco.reloj.avanzar();
    await banco.en(a, () => { expect(a.store.upsertRecurringRule(fijo(documento(a), "Luz", 9_000, usada.id))).toBeTruthy(); });
    await banco.sincronizar(g, a, g, a);
    expect([fase(g), fase(a)]).toEqual(["ready", "ready"]);
    for (const x of [g, a]) {
      expect(vivos(documento(x).recurringRules).map((r) => r.label)).toEqual(["Luz"]);
      expect(vivos(documento(x).categories).some((c) => c.id === usada.id)).toBe(true);
    }
  });

  it("otro aparato escribe justo entre mi bajada y mi subida: no se pisa ninguno", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo); await abrir(a, a.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    banco.antesDeSubir(g, () => banco.en(a, () => a.account.syncNow()));
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) expect(gastos(documento(x)).map((m) => m.note).sort()).toEqual(["gas", "pan"]);
  });

  it("deshacer lo mío no se lleva lo que llegó del otro mientras tanto", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, casa); await abrir(a, a.yo);
    await banco.en(g, () => { g.store.upsertRecurringRule(fijo(documento(g), "Luz", 9_000)); });
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.sincronizar(a, g);
    await banco.en(g, () => { g.store.undo(); });
    await banco.sincronizar(g, a);
    for (const x of [g, a]) {
      expect(vivos(documento(x).recurringRules)).toEqual([]);
      expect(gastos(documento(x)).map((m) => m.note)).toEqual(["gas"]);
    }
  });
});

describe("los dos anotan la misma compra", () => {
  const dosVeces = async () => {
    const todo = await montar();
    const { banco, g, a, casa, abrir } = todo;
    await abrir(g, g.yo); await abrir(a, a.yo);
    await banco.en(g, () => { adelanta(g, casa, 8_450, "mercado"); });
    banco.reloj.avanzar();
    await banco.en(a, () => { adelanta(a, casa, 8_450, "Mercado "); });
    await banco.sincronizar(g, a, g);
    return todo;
  };
  const DICIEMBRE = { startDate: "2026-12-01", endDate: "2026-12-31" };

  it("los dos ven la pregunta, y quitar uno arregla la casa y el libro de quien lo puso", async () => {
    const { banco, g, a, casa, documento, abrir } = await dosVeces();
    for (const x of [g, a]) expect(gastosRepetidos(documento(x), DICIEMBRE)).toHaveLength(1);
    await abrir(g, casa);
    const [{ segundo }] = gastosRepetidos(documento(g), DICIEMBRE);
    await banco.en(g, () => { expect(g.store.removeMovement(segundo.id)).toBe(true); });
    await banco.sincronizar(g, a);
    expect(gastosRepetidos(documento(a), DICIEMBRE)).toEqual([]);
    expect(vivos(documento(a, a.yo).movements)).toEqual([]);
    expect(caja(documento(a))).toBe(0);
  });

  it("si uno dice que son distintos, al otro tampoco se le pregunta", async () => {
    const { banco, g, a, casa, documento, abrir } = await dosVeces();
    await abrir(a, casa);
    const [{ primero, segundo }] = gastosRepetidos(documento(a), DICIEMBRE);
    await banco.en(a, () => { expect(a.store.markDistinctExpenses(primero.id, segundo.id)).toBe(true); });
    await banco.sincronizar(a, g);
    for (const x of [g, a]) { expect(gastosRepetidos(documento(x), DICIEMBRE)).toEqual([]); expect(gastos(documento(x))).toHaveLength(2); }
  });
});

describe("sin señal", () => {
  it("lo que anoté sin señal sube solo al volver, aunque el otro haya escrito después", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo); await abrir(a, a.yo);
    g.sinSenal = true;
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.sincronizar(g);
    expect(fase(g)).toBe("offline");
    banco.reloj.avanzar(60_000);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.sincronizar(a);
    g.sinSenal = false;
    await banco.sincronizar(g, a);
    expect(fase(g)).toBe("ready");
    for (const x of [g, a]) expect(gastos(documento(x)).map((m) => m.note).sort()).toEqual(["gas", "pan"]);
  });

  it("un corte a mitad de camino se reintenta solo, sin tocar nada", async () => {
    const { banco, g, casa, documento, abrir, a } = await montar();
    await abrir(g, g.yo);
    // El reloj es de los dos aparatos: los avisos del otro correrían con el almacenamiento de éste.
    vi.clearAllTimers();
    // Con señal según el navegador, pero la petición muere.
    const pedirDeVerdad = globalThis.fetch;
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    await banco.en(g, async () => { adelanta(g, casa, 5_000, "pan"); await g.account.syncNow(); });
    expect(fase(g)).toBe("offline");
    vi.stubGlobal("fetch", pedirDeVerdad);
    await banco.en(g, async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(fase(g)).toBe("ready");
    await banco.sincronizar(a);
    expect(gastos(documento(a)).map((m) => m.note)).toEqual(["pan"]);
  });

  it("un perfil que no se puede subir no detiene a los demás ni aparece vacío en tu otro aparato", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    const pedirDeVerdad = globalThis.fetch;
    let viaje = "";
    await banco.en(g, () => { viaje = g.store.createProfile("Viaje", "personal")!.id; });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => String(init?.body ?? "").includes(`"documents":[{"profileId":"${viaje}"`)
      ? new Response(JSON.stringify({ error: { code: "document-too-large", message: "Ese perfil es demasiado grande para subirlo de una vez." } }), { status: 413, headers: { "Content-Type": "application/json" } })
      : pedirDeVerdad(url, init));
    await abrir(g, g.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.sincronizar(g, a);
    expect(fase(g)).toBe("error");
    expect(g.account.getSnapshot().message).toContain("Viaje");
    expect(gastos(documento(a)).map((m) => m.note)).toEqual(["pan"]);
    const otro = await banco.otroAparatoDe(g);
    expect(otro.store.getSnapshot().registry.profiles.map((p) => p.name)).not.toContain("Viaje");
    // En cuanto entra —se achicó, o cambió algo—, sube completo.
    vi.stubGlobal("fetch", pedirDeVerdad);
    await abrir(g, viaje);
    await banco.en(g, () => { expect(g.store.upsertAccount({ name: "Efectivo del viaje", currency: "PEN", kind: "cash", openingBalanceMinor: 0, openingAsOf: "2026-12-01" })).toBe(true); });
    await banco.sincronizar(g, otro);
    expect(fase(g)).toBe("ready");
    expect(otro.store.getSnapshot().registry.profiles.map((p) => p.name)).toContain("Viaje");
    expect(banco.leer(otro, () => otro.store.documentOf(viaje))).toBeTruthy();
  });

  it("con la app abierta se entera sola de lo que el otro anotó", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.sincronizar(a);
    await banco.en(g, () => g.account.mirarSiHayNovedades());
    expect(gastos(documento(g)).map((m) => m.note)).toEqual(["gas"]);
    // Y sin novedades, una pregunta barata y nada más.
    g.peticiones.length = 0;
    await banco.en(g, () => g.account.mirarSiHayNovedades());
    expect(g.peticiones).toEqual([{ metodo: "GET", ruta: "/revisions" }]);
  });

  it("al día, sincronizar otra vez no sube nada", async () => {
    const { banco, g, a, casa, abrir } = await montar();
    await abrir(g, g.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.sincronizar(g, a, g, a);
    for (const x of [g, a]) {
      x.peticiones.length = 0;
      await banco.sincronizar(x);
      expect(x.peticiones).toEqual([{ metodo: "GET", ruta: "/data" }]);
    }
  });
});

describe("lo que el otro cambia de lo que yo puse", () => {
  const conDosGastos = async () => {
    const todo = await montar();
    const { banco, g, a, casa, documento, abrir } = todo;
    await abrir(g, g.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); adelanta(g, casa, 7_000, "gas"); });
    await banco.sincronizar(g, a);
    await abrir(a, casa);
    const de = (x: Aparato, nota: string) => gastos(documento(x)).find((m) => m.note === nota)!;
    return { ...todo, de };
  };

  it("lo que ella borra o corrige en la casa también cambia en mi libro", async () => {
    const { banco, g, a, casa, documento, de } = await conDosGastos();
    const cuenta = documento(g, g.yo).accounts[0].id;
    const antes = accountBalance(documento(g, g.yo), cuenta);
    banco.reloj.avanzar();
    await banco.en(a, () => {
      expect(a.store.removeMovement(de(a, "pan").id)).toBe(true);
      expect(a.store.editHouseholdAdvance({ movementId: de(a, "gas").id, amountMinor: 1_000, date: "2026-12-04" })).toBeTruthy();
    });
    await banco.sincronizar(a, g, a);
    expect(vivos(documento(g, g.yo).movements).map((m) => [m.amountMinor, m.date])).toEqual([[1_000, "2026-12-04"]]);
    expect(accountBalance(documento(g, g.yo), cuenta)).toBe(antes + 5_000 + 6_000);
    expect(caja(documento(g))).toBe(0);
    void casa;
  });

  it("y ese cambio llega a mi otro aparato", async () => {
    const { banco, g, a, documento, de } = await conDosGastos();
    const g2 = await banco.otroAparatoDe(g);
    banco.reloj.avanzar();
    await banco.en(a, () => { a.store.removeMovement(de(a, "pan").id); });
    await banco.sincronizar(a, g, g2);
    expect(vivos(documento(g2, g.yo).movements).map((m) => m.amountMinor)).toEqual([7_000]);
    expect(contenidoCompartido(documento(g2, g.yo))).toBe(contenidoCompartido(documento(g, g.yo)));
  });
});

describe("salir, quitar y volver", () => {
  it("al salir, la casa queda para mirar y no se reintenta sin parar", async () => {
    const { banco, a, casa, abrir } = await montar();
    await abrir(a, casa);
    await banco.en(a, () => a.account.leaveHouse(casa));
    await banco.en(a, () => {
      expect(a.store.upsertRecurringRule(fijo(a.store.documentOf(casa)!, "Luz", 9_000))).toBeFalsy();
      expect(a.store.getSnapshot().notice?.message).toContain("Ya no formas parte");
    });
    a.peticiones.length = 0;
    await banco.sincronizar(a);
    expect(fase(a)).toBe("ready");
    expect(a.peticiones.length).toBeLessThanOrEqual(2);
  });

  it("lo último que anoté sube antes de salir", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, async () => { adelanta(a, casa, 3_000, "gas"); await a.account.leaveHouse(casa); });
    await banco.sincronizar(g);
    expect(gastos(documento(g)).map((m) => m.note)).toEqual(["gas"]);
  });

  it("en otro aparato de quien salió no aparece una casa que no abre", async () => {
    const { banco, a, casa } = await montar();
    await banco.en(a, () => a.account.leaveHouse(casa));
    const a2 = await banco.otroAparatoDe(a);
    expect(a2.store.getSnapshot().registry.profiles.some((p) => p.id === casa)).toBe(false);
  });

  it("quien salió puede volver a su mismo lugar, con lo que ya había puesto", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.sincronizar(a, g);
    const miembro = g.account.getSnapshot().houses![0].members.find((m) => m.id === a.yo)!;
    await banco.en(g, () => g.account.removeHouseMember(casa, miembro.id));
    await banco.sincronizar(a);
    expect(a.store.getSnapshot().registry.profiles.find((p) => p.id === casa)?.detachedAt).toBeDefined();

    const { token } = await banco.en(g, () => g.account.invite({ profileId: casa, label: "Casita", memberProfileId: a.yo }));
    await banco.en(a, () => a.account.acceptInvitation(token));
    await abrir(a, a.yo);
    await banco.en(a, () => { expect(adelanta(a, casa, 1_000, "pan")).toBeTruthy(); });
    await banco.sincronizar(a, g, a);
    for (const x of [g, a]) {
      const perfil = x.store.getSnapshot().registry.profiles.find((p) => p.id === casa)!;
      expect(perfil.detachedAt).toBeUndefined();
      expect([...perfil.linkedProfileIds!].sort()).toEqual([g.yo, a.yo].sort());
      expect(householdPositions(documento(x), [g.yo, a.yo]).find((c) => c.profileId === a.yo)?.advancedMinor).toBe(4_000);
    }
  });

  it("cerrar sesión no borra en silencio la única copia de una casa que ya no compartes", async () => {
    const { banco, a, casa } = await montar();
    await banco.en(a, () => a.account.leaveHouse(casa));
    await expect(banco.en(a, () => a.account.logout())).rejects.toThrow("solo está en este aparato");
    // Aceptar perder los cambios sin subir no es aceptar perder la casa.
    await expect(banco.en(a, () => a.account.logout({ force: true }))).rejects.toThrow("solo está en este aparato");
    expect(a.store.documentOf(casa)).toBeTruthy();
    await banco.en(a, () => { a.store.forgetHouse(casa); });
    await banco.en(a, () => a.account.logout());
    expect(a.account.getSnapshot().phase).toBe("anonymous");
  });

  it("quitar la casa de este aparato no toca la de la otra persona", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, casa);
    await banco.en(a, () => { expect(a.store.forgetHouse(casa)).toBe(false); }); // mientras formes parte, no
    await banco.en(a, () => a.account.leaveHouse(casa));
    await banco.en(a, () => { expect(a.store.forgetHouse(casa)).toBe(true); });
    await banco.sincronizar(a, g);
    expect(a.store.getSnapshot().registry.profiles.some((p) => p.id === casa)).toBe(false);
    expect(documento(g).accounts.length).toBeGreaterThan(0);
  });
});

describe("lo que encontró la segunda revisión", () => {
  const quitarla = async (t: Awaited<ReturnType<typeof montar>>) => t.banco.en(t.g, () => t.g.account.removeHouseMember(t.casa, t.g.account.getSnapshot().houses![0].members[0].id));

  it("cerrar sesión justo después de que te quiten también avisa: se entera al sincronizar", async () => {
    const t = await montar();
    await quitarla(t);
    await expect(t.banco.en(t.a, () => t.a.account.logout())).rejects.toThrow("solo está en este aparato");
    // Aceptar perder lo que no subió no es aceptar perder la casa.
    await expect(t.banco.en(t.a, () => t.a.account.logout({ force: true }))).rejects.toThrow("solo está en este aparato");
    expect(t.a.store.documentOf(t.casa)).toBeTruthy();
  });

  it("salir espera a que suba lo último, aunque el otro escriba en medio", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo); await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    banco.antesDeSubir(a, () => banco.en(g, async () => { adelanta(g, casa, 5_000, "pan"); await g.account.syncNow(); }));
    await banco.en(a, () => a.account.leaveHouse(casa));
    await banco.sincronizar(g);
    expect(gastos(documento(g)).map((m) => m.note).sort()).toEqual(["gas", "pan"]);
  });

  it("sin señal no te saca de la casa dejando atrás lo que no subió", async () => {
    const { banco, a, casa, abrir } = await montar();
    await abrir(a, a.yo);
    a.sinSenal = true;
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await expect(banco.en(a, () => a.account.leaveHouse(casa))).rejects.toThrow("Hay cambios sin subir");
    expect(a.store.getSnapshot().registry.profiles.find((p) => p.id === casa)?.detachedAt).toBeUndefined();
  });

  it("un teléfono con la hora adelantada no pone a los dos a subir sin parar", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo); await abrir(g, g.yo);
    const MEDIA_HORA = 30 * 60_000;
    banco.reloj.avanzar(MEDIA_HORA);
    await banco.en(a, async () => { adelanta(a, casa, 3_000, "gas"); await a.account.syncNow(); });
    vi.setSystemTime(Date.now() - MEDIA_HORA);
    await banco.sincronizar(g, a, g, a);
    g.peticiones.length = 0; a.peticiones.length = 0;
    for (let i = 0; i < 4; i += 1) { await banco.sincronizar(g); await banco.sincronizar(a); }
    expect([...g.peticiones, ...a.peticiones].filter((p) => p.metodo === "POST")).toEqual([]);
    expect(gastos(documento(g)).map((m) => m.note)).toEqual(["gas"]);
  });

  it("fuera de la casa todavía puedes corregir y borrar lo tuyo, pero no anotarle nada nuevo", async () => {
    const { banco, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); adelanta(a, casa, 4_000, "pan"); });
    await banco.en(a, () => a.account.leaveHouse(casa));
    await abrir(a, a.yo);
    const mio = (nota: string) => vivos(documento(a, a.yo).movements).find((m) => m.note === nota)!;
    await banco.en(a, () => {
      expect(adelanta(a, casa, 1_000, "luz")).toBeFalsy();
      expect(a.store.editHouseholdAdvance({ movementId: mio("pan").id, amountMinor: 4_500, date: "2026-12-05", note: "pan" })).toBeTruthy();
      expect(a.store.removeMovement(mio("gas").id)).toBe(true);
      expect(a.store.undo()).toBe(true);
      expect(a.store.removeMovement(mio("gas").id)).toBe(true);
    });
    expect(vivos(documento(a, a.yo).movements).map((m) => m.amountMinor)).toEqual([4_500]);
    expect(caja(documento(a))).toBe(0);
  });

  it("con esa casa abierta, el tema y la foto se pueden cambiar", async () => {
    const { banco, a, casa, abrir } = await montar();
    await banco.en(a, () => a.account.leaveHouse(casa));
    await abrir(a, casa);
    await banco.en(a, () => {
      expect(a.store.setPreference("theme", "dark")).toBe(true);
      expect(a.store.setPreference("startDayOfMonth", 25)).toBe(false);
    });
  });

  it("seguir por mi cuenta desde mis dos aparatos hace una casa, no dos", async () => {
    const { banco, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    const a2 = await banco.otroAparatoDe(a);
    await banco.en(a, () => a.account.leaveHouse(casa));
    await banco.sincronizar(a2);
    const ids = [await banco.en(a, () => a.store.keepHouse(casa)), await banco.en(a2, () => a2.store.keepHouse(casa))];
    expect(ids[0]).toBe(ids[1]);
    await banco.sincronizar(a, a2, a, a2);
    for (const x of [a, a2]) {
      expect(x.store.getSnapshot().registry.profiles.filter((p) => p.kind === "shared").map((p) => p.id)).toEqual([ids[0]]);
      expect(gastos(documento(x, ids[0]!))).toHaveLength(1);
      expect(fase(x)).toBe("ready");
    }
  });

  it("los dos confirman el mismo fijo y uno deshace el suyo: queda el del otro, una vez", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, casa); await abrir(a, casa);
    const comun = documento(g).accounts[0].id;
    await banco.en(g, () => { expect(g.store.upsertRecurringRule({ ...fijo(documento(g), "Luz", 9_000), paymentMethod: "debit", accountId: comun } as Parameters<typeof g.store.upsertRecurringRule>[0])).toBeTruthy(); });
    await banco.sincronizar(g, a);
    const { id: ruleId } = vivos(documento(g).recurringRules)[0];
    const confirma = (x: Aparato, amountMinor: number) => banco.en(x, () => { expect(x.store.postRecurrence({ ruleId, date: "2026-12-05", amountMinor }), x.store.getSnapshot().notice?.message).toBe(true); });
    await confirma(g, 9_000);
    banco.reloj.avanzar();
    await confirma(a, 9_500);
    await banco.en(g, () => { g.store.undo(); });
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) expect(gastos(documento(x)).map((m) => m.amountMinor)).toEqual([9_500]);
    // Y borrarlo a propósito, ya siendo el mismo, sí lo borra.
    await banco.en(g, () => { g.store.removeMovement(gastos(documento(g))[0].id); });
    await banco.sincronizar(g, a);
    expect(gastos(documento(a))).toEqual([]);
  });
});

describe("dos correcciones seguidas de la otra persona", () => {
  it("la segunda también llega, aunque la primera se aplicara después de hacerse", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.sincronizar(a, g);
    await abrir(g, casa);
    const corrige = (amountMinor: number) => banco.en(g, () => { expect(g.store.editHouseholdAdvance({ movementId: gastos(documento(g))[0].id, amountMinor, date: "2026-12-05", note: "gas" })).toBeTruthy(); });
    await corrige(4_000);
    await banco.sincronizar(g);
    banco.reloj.avanzar(10_000);
    await corrige(5_000); // todavía sin subir
    banco.reloj.avanzar(10_000);
    await banco.sincronizar(a); // Ale aplica la primera, más tarde que la segunda
    await banco.sincronizar(g, a);
    expect(vivos(documento(a, a.yo).movements).map((m) => m.amountMinor)).toEqual([5_000]);
  });
});

describe("quitar a alguien tiene vuelta atrás", () => {
  /** Lo que hacía la versión anterior en el aparato de quien fue quitado: subir
   *  la casa a su propia cuenta, como si fuera suya. */
  const subirCopiaSuelta = (banco: Awaited<ReturnType<typeof montarBanco>>, x: Aparato, casa: string) => banco.en(x, async () => {
    const { token } = JSON.parse(String(Object.values(x.local).find((v) => String(v).includes('"token"')))) as { token: string };
    const { registry } = x.store.getSnapshot();
    const r = await fetch("https://flowtracker.example/api/sync/v1/accounts/data", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        registry: { ...registry, profiles: registry.profiles.map(({ detachedAt: _d, sharedFrom: _s, ...p }) => p) },
        documents: [{ profileId: casa, document: x.store.documentOf(casa), updatedAt: Date.now(), baseRevision: 0 }]
      })
    });
    expect(r.status).toBe(200);
  });

  it("con la casa ya duplicada en su cuenta, la invitación nueva vuelve a servir", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.sincronizar(a, g);
    const miembro = g.account.getSnapshot().houses![0].members[0];
    await banco.en(g, () => g.account.removeHouseMember(casa, miembro.id));
    await subirCopiaSuelta(banco, a, casa);
    await banco.sincronizar(a);

    const { token } = await banco.en(g, () => g.account.invite({ profileId: casa, label: "Casita", memberProfileId: a.yo }));
    await banco.en(a, () => a.account.acceptInvitation(token));
    await abrir(g, g.yo);
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) expect(gastos(documento(x)).map((m) => m.note).sort()).toEqual(["gas", "pan"]);
    expect(fase(a)).toBe("ready");
  });

  it("pero quien se quedó con una copia no le quita la casa a quien la creó", async () => {
    const { banco, g, a, casa, documento } = await montar();
    await banco.en(g, () => g.account.removeHouseMember(casa, g.account.getSnapshot().houses![0].members[0].id));
    await subirCopiaSuelta(banco, a, casa);
    const { token } = await banco.en(a, () => a.account.invite({ profileId: casa, label: "Casita" }));
    await expect(banco.en(g, () => g.account.acceptInvitation(token))).rejects.toThrow("coincide con un espacio tuyo");
    await banco.sincronizar(g);
    expect(g.store.getSnapshot().registry.profiles.find((p) => p.id === casa)).not.toHaveProperty("sharedFrom");
    expect(documento(g).accounts.length).toBeGreaterThan(0);
  });

  it("ni nadie puede usar una invitación para quedarse con un libro personal ajeno", async () => {
    const { banco, g, a, casa } = await montar();
    const intruso = await banco.aparato("Intruso", "i@ejemplo.pe");
    // El intruso inventa una casa con el identificador del libro personal de Ale.
    await banco.en(intruso, async () => {
      const { token } = JSON.parse(String(Object.values(intruso.local).find((v) => String(v).includes('"token"')))) as { token: string };
      const { registry } = intruso.store.getSnapshot();
      const falsa = { ...registry.profiles[0], id: a.yo, name: "Casita", kind: "shared", linkedProfileIds: [intruso.yo, a.yo, g.yo] };
      await fetch("https://flowtracker.example/api/sync/v1/accounts/data", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ registry: { ...registry, profiles: [...registry.profiles, falsa] }, documents: [{ profileId: a.yo, document: { ...intruso.store.documentOf(intruso.yo), profileId: a.yo }, updatedAt: Date.now(), baseRevision: 0 }] })
      });
    });
    const { token } = await banco.en(intruso, () => intruso.account.invite({ profileId: a.yo, label: "Casita" }));
    await expect(banco.en(a, () => a.account.acceptInvitation(token))).rejects.toThrow("coincide con un espacio tuyo");
    void casa;
  });

  it("quien salió puede seguir por su cuenta, y volver a compartir", async () => {
    const { banco, g, a, casa, documento, abrir } = await montar();
    await abrir(g, g.yo); await abrir(a, a.yo);
    await banco.en(a, () => { adelanta(a, casa, 3_000, "gas"); });
    await banco.en(g, () => { adelanta(g, casa, 5_000, "pan"); });
    await banco.sincronizar(a, g, a);
    // Quien creó la casa borra su cuenta: la de ella dejaba de poder usarse.
    await banco.en(g, () => g.account.deleteAccount("una-clave-larga"));
    await banco.sincronizar(a);
    const nueva = await banco.en(a, () => a.store.keepHouse(casa));
    expect(nueva).toBeTruthy();
    expect(a.store.getSnapshot().registry.profiles.some((p) => p.id === casa)).toBe(false);
    await abrir(a, a.yo);
    await banco.en(a, () => { expect(adelanta(a, nueva!, 1_000, "luz")).toBeTruthy(); });
    await banco.sincronizar(a, a);
    expect(fase(a)).toBe("ready");
    expect(gastos(documento(a, nueva!)).map((m) => m.note).sort()).toEqual(["gas", "luz", "pan"]);
    expect(caja(documento(a, nueva!))).toBe(0);
    // Su libro personal apunta a la casa nueva: borrar allí lo borra aquí.
    const gas = gastos(documento(a, nueva!)).find((m) => m.note === "gas")!;
    await abrir(a, nueva!);
    await banco.en(a, () => { expect(a.store.removeMovement(gas.id)).toBe(true); });
    expect(vivos(documento(a, a.yo).movements).map((m) => m.note)).toEqual(["luz"]);

    const r = await banco.aparato("Rocco", "r@ejemplo.pe");
    const { token } = await banco.en(a, () => a.account.invite({ profileId: nueva!, label: "Casita" }));
    await banco.en(r, () => r.account.acceptInvitation(token));
    expect(gastos(documento(r, nueva!)).map((m) => m.note).sort()).toEqual(["luz", "pan"]);
  });
});

/* Lo que no se le ocurrió a nadie: muchas acciones al azar, con señal a ratos.
   Al final, los dos libros iguales, la caja en cero y nadie atascado. */
describe("uso al azar en dos teléfonos", () => {
  const azar = (semilla: number) => () => { semilla = (semilla * 1_664_525 + 1_013_904_223) % 4_294_967_296; return semilla / 4_294_967_296; };

  it.each([1, 7, 42, 99, 2026, 5150, 7_922, 1_213_816, 253_419, 657_288].map((semilla, i) => ({ semilla, lugar: i % 2 === 1 })))("semilla $semilla, con lugar previo: $lugar", async ({ semilla, lugar }) => {
    const { banco, g, a, casa, documento, abrir, persona, deLaCasa } = await montar({ lugar });
    const r = azar(semilla);
    const uno = <T,>(lista: T[]): T | undefined => lista[Math.floor(r() * lista.length)];
    for (let paso = 0; paso < 45; paso += 1) {
      const x = r() < 0.5 ? g : a;
      banco.reloj.avanzar(500 + Math.floor(r() * 5_000));
      const doc = documento(x);
      const accion = Math.floor(r() * 15);
      const monto = 100 * (1 + Math.floor(r() * 200));
      if (accion <= 2) { await abrir(x, x.yo); await banco.en(x, () => { adelanta(x, casa, monto, `g${paso}`); }); }
      else if (accion === 3) { await abrir(x, casa); const m = uno(gastos(doc)); if (m) await banco.en(x, () => { x.store.removeMovement(m.id); }); }
      else if (accion === 4) { await abrir(x, casa); const m = uno(gastos(doc)); if (m) await banco.en(x, () => { x.store.recategorizeMovement(m.id, uno(vivos(doc.categories))!.id); }); }
      else if (accion === 5) { await abrir(x, casa); const m = uno(gastos(doc)); if (m) await banco.en(x, () => { x.store.editHouseholdAdvance({ movementId: m.id, amountMinor: monto, date: "2026-12-04" }); }); }
      else if (accion === 6) { await abrir(x, casa); await banco.en(x, () => { x.store.setHouseholdAgreement(g.yo, { sharePercent: Math.floor(r() * 100) }, { restTo: persona(x, a) }); }); }
      else if (accion === 7) { await abrir(x, casa); await banco.en(x, () => { if (r() < 0.6) x.store.upsertRecurringRule(fijo(doc, `f${paso}`, monto, uno(vivos(doc.categories))!.id)); else x.store.removeCategory(uno(vivos(doc.categories))!.id); }); }
      else if (accion === 8) await banco.en(x, () => { x.store.undo(); });
      else if (accion === 9) x.sinSenal = !x.sinSenal;
      else if (accion >= 13) {
        // Un depósito a la cuenta común, o la casa devolviéndome.
        await abrir(x, x.yo);
        const cuenta = documento(x, x.yo).accounts[0].id;
        await banco.en(x, () => {
          if (accion === 13) x.store.addContribution({ amountMinor: monto, date: r() < 0.5 ? "2026-12-05" : "2026-12-28", fromAccountId: cuenta, toProfileId: casa });
          else x.store.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: x.yo, amountMinor: monto, date: "2026-12-05", target: { kind: "account", id: cuenta } });
        });
      }
      else {
        // Desde el libro personal: borrar, corregir o reponer lo que puse yo.
        await abrir(x, x.yo);
        const m = uno(documento(x, x.yo).movements.filter((n) => (n.deletedAt != null) === (accion === 12)));
        if (m) await banco.en(x, () => {
          if (accion === 10) x.store.removeMovement(m.id);
          else if (accion === 11) x.store.editHouseholdAdvance({ movementId: m.id, amountMinor: monto, date: "2026-12-03" });
          else x.store.restoreMovement(m.id);
        });
      }
      if (r() < 0.35) await banco.sincronizar(x);
    }
    g.sinSenal = false; a.sinSenal = false;
    await banco.sincronizar(g, a, g, a, g, a);

    expect([fase(g), fase(a)]).toEqual(["ready", "ready"]);
    expect(contenidoCompartido(deLaCasa(g))).toBe(contenidoCompartido(deLaCasa(a)));
    expect(caja(documento(g))).toBe(0);
    expect(householdAgreementsOf(documento(g)).length).toBeLessThanOrEqual(2);
    /* Y cada libro personal cuadra con la casa, acto por acto: lo que ella dice
       que pusiste o te devolvió está en el tuyo, vivo y por el mismo monto. */
    const enCasa = new Map<string, { monto: number; quien?: string }>();
    for (const m of vivos(documento(g).movements as Movement[])) {
      if (!m.linkId) continue;
      if (m.kind === "expense") enCasa.set(m.linkId, { monto: m.amountMinor, quien: m.paidBy });
      else if (m.kind === "transfer" && !enCasa.has(m.linkId)) enCasa.set(m.linkId, { monto: m.amountMinor, quien: m.from.profileId ?? m.to.profileId });
    }
    for (const x of [g, a]) {
      const mios = [...enCasa].filter(([, acto]) => acto.quien === persona(g, x)).map(([link, acto]) => `${link} ${acto.monto}`).sort();
      expect(vivos(documento(x, x.yo).movements).map((m) => `${m.linkId} ${m.amountMinor}`).sort()).toEqual(mios);
    }
  }, 30_000);
});

describe("quien se une participa desde que entra", () => {
  it("lo que el otro pagó antes no se le reparte, y los dos aparatos leen lo mismo", async () => {
    const banco = await montarBanco();
    const g = await banco.aparato("Gonzalo", "g@ejemplo.pe");
    const a = await banco.aparato("Ale", "a@ejemplo.pe");
    banco.reloj.avanzar(60_000);
    let casa = "", codigo = "";
    await banco.en(g, async () => {
      casa = g.store.createProfile("Casita", "shared", [g.yo])!.id;
      g.store.switchProfile(g.yo);
      expect(adelanta(g, casa, 30_000, "olla")).toBeTruthy();
      codigo = (await g.account.invite({ profileId: casa, label: "Casita" })).token;
    });
    banco.reloj.avanzar();
    await banco.en(a, () => a.account.acceptInvitation(codigo));
    await banco.sincronizar(g, a, g);
    const parte = (x: Aparato) => banco.leer(x, () => houseCycle(x.store.documentOf(casa)!, "2026-12", [g.yo, a.yo], "2026-12-05").members.map((row) => row.shareMinor));
    for (const x of [g, a]) expect(parte(x)).toEqual([30_000, 0]);
    expect(vivos(banco.leer(g, () => g.store.documentOf(casa)!).householdAgreements)).toMatchObject([{ profileId: a.yo, joinedOn: "2026-12-05" }]);

    // Quitar su acuerdo no quita su fecha, y salir y volver tampoco la cambia.
    await banco.en(a, () => { a.store.switchProfile(casa); a.store.setHouseholdAgreement(a.yo, { sharePercent: 40 }); a.store.setHouseholdAgreement(a.yo, {}); });
    await banco.en(a, () => a.account.leaveHouse(casa));
    banco.reloj.avanzar(3 * 86_400_000);
    await banco.en(g, async () => { codigo = (await g.account.invite({ profileId: casa, label: "Casita" })).token; });
    await banco.en(a, () => a.account.acceptInvitation(codigo));
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) expect(parte(x)).toEqual([30_000, 0]);
    const ingreso = () => vivos(banco.leer(a, () => a.store.documentOf(casa)!).householdAgreements).find((row) => row.profileId === a.yo)?.joinedOn;
    expect(ingreso()).toBe("2026-12-05");

    // Volver a una copia de antes del ingreso tampoco.
    await banco.en(a, () => {
      a.store.switchProfile(casa);
      const { householdAgreements: _acuerdos, ...antes } = a.store.documentOf(casa)!;
      expect(a.store.restoreActive({ ...antes, householdAgreements: [] })).toBe(true);
    });
    expect(ingreso()).toBe("2026-12-05");
  });

  const invitar = async () => {
    const banco = await montarBanco();
    const g = await banco.aparato("Gonzalo", "g@ejemplo.pe");
    const a = await banco.aparato("Ale", "a@ejemplo.pe");
    banco.reloj.avanzar(60_000);
    let casa = "", codigo = "";
    await banco.en(g, async () => {
      casa = g.store.createProfile("Casita", "shared", [g.yo])!.id;
      g.store.switchProfile(g.yo);
      expect(adelanta(g, casa, 30_000, "olla")).toBeTruthy();
      codigo = (await g.account.invite({ profileId: casa, label: "Casita" })).token;
    });
    const antes = banco.leer(g, () => structuredClone(g.store.exportEverything()));
    banco.reloj.avanzar();
    const lee = (x: Aparato) => banco.leer(x, () => ({
      partes: houseCycle(x.store.documentOf(casa)!, "2026-12", [g.yo, a.yo], "2026-12-05").members.map((row) => row.shareMinor),
      suyas: vivos(x.store.documentOf(casa)!.householdAgreements).filter((row) => row.profileId === a.yo)
    }));
    return { banco, g, a, casa, codigo, antes, lee };
  };

  it("restaurar un respaldo completo de antes del ingreso conserva la fecha", async () => {
    const { banco, g, a, codigo, antes, lee } = await invitar();
    await banco.en(a, () => a.account.acceptInvitation(codigo));
    await banco.sincronizar(g, a, g);
    await banco.en(g, () => { expect(g.store.restoreEverything(antes)).toBe(true); });
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) expect(lee(x)).toMatchObject({ partes: [30_000, 0], suyas: [{ joinedOn: "2026-12-05" }] });
  });

  it("con los aparatos atrasados, lo anotado antes del ingreso ese mismo día sigue siendo anterior", async () => {
    const { banco, g, a, casa, lee } = await invitar();
    let codigo = "";
    await banco.en(g, async () => {
      g.local.setItem("flowtracker.device.reloj", "600000");
      expect(adelanta(g, casa, 10_000, "pan")).toBeTruthy();
      codigo = (await g.account.invite({ profileId: casa, label: "Casita" })).token;
    });
    banco.reloj.avanzar();
    await banco.en(a, async () => { a.local.setItem("flowtracker.device.reloj", "600000"); await a.account.acceptInvitation(codigo); });
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) expect(lee(x)).toMatchObject({ partes: [40_000, 0], suyas: [{ joinedOn: "2026-12-05" }] });
  });

  it("si la señal se corta al aceptar y mientras tanto le ponen un porcentaje, la fecha se guarda igual", async () => {
    const { banco, g, a, casa, codigo, lee } = await invitar();
    await banco.en(a, async () => {
      const real = globalThis.fetch;
      let aceptada = false;
      vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        if (aceptada) throw new TypeError("Failed to fetch");
        const respuesta = await real(url, init);
        if (String(url).includes("accept")) aceptada = true;
        return respuesta;
      });
      await a.account.acceptInvitation(codigo).catch(() => undefined);
      vi.stubGlobal("fetch", real);
      expect(aceptada).toBe(true);
    });
    expect(banco.leer(a, () => a.store.documentOf(casa))).toBeFalsy();
    banco.reloj.avanzar();
    await banco.sincronizar(g);
    await banco.en(g, () => { g.store.switchProfile(casa); expect(g.store.setHouseholdAgreement(a.yo, { sharePercent: 40 })).toBe(true); });
    await banco.sincronizar(g, a, g);
    for (const x of [g, a]) {
      expect(lee(x).partes).toEqual([30_000, 0]);
      expect(lee(x).suyas).toHaveLength(1);
      expect(lee(x).suyas[0]).toMatchObject({ joinedOn: "2026-12-05", sharePercent: 40 });
    }
  });

  it("quien ocupa el lugar que la casa ya le daba participa desde el inicio", async () => {
    const { g, documento } = await montar({ lugar: true });
    expect((documento(g).householdAgreements ?? []).some((row) => row.joinedOn)).toBe(false);
  });
});
