/* Un acto de la casa vive en dos libros. Si el sistema cierra la app entre las
   dos escrituras, al abrir se completa: antes el gasto quedaba sólo en la casa. */
import { describe, expect, it } from "vitest";
import { ACTO_KEY, profileKey } from "../../data/model";
import { MemoryAdapter } from "../../data/repository";
import { FlowStore } from "../store";

const DIA = "2026-12-05";

/** Guarda cómo estaba el disco después de cada escritura. */
class Disco extends MemoryAdapter {
  fotos: Map<string, string>[] = [];
  mirando = false;
  lleno = "";
  override write(key: string, value: string) {
    if (this.lleno && key.startsWith(this.lleno)) return { ok: false, quota: true };
    const r = super.write(key, value);
    if (this.mirando) this.fotos.push(this.foto());
    return r;
  }
  foto() { return new Map(this.keys().map((k) => [k, this.read(k)!])); }
}
const desde = (foto: Map<string, string>) => { const d = new MemoryAdapter(); for (const [k, v] of foto) d.write(k, v); return d; };

const montar = () => {
  const disco = new Disco();
  const store = new FlowStore(disco);
  const yo = store.getSnapshot().registry.activeProfileId;
  store.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-11-01" });
  const casa = store.createProfile("Casa", "shared", [yo])!.id;
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", kind: "bank", openingBalanceMinor: 100_000, openingAsOf: "2026-11-01", holderProfileIds: [yo] });
  store.switchProfile(yo);
  const espera = Date.now() + 3; while (Date.now() < espera) { /* el acto no puede caer en el milisegundo de lo anterior */ }
  const gasto = () => store.addHouseholdAdvance({
    sharedProfileId: casa, payerProfileId: yo, amountMinor: 7_000, date: DIA, note: "Gas", behavior: "flexible",
    sharedCategoryId: store.documentOf(casa)!.categories.find((c) => c.deletedAt == null)!.id, instrument: { method: "debit", accountId: "sueldo" }
  });
  return { disco, store, yo, casa, gasto, antes: store.exportEverything() };
};
const hay = (store: FlowStore, id: string) => store.documentOf(id)!.movements.some((m) => m.deletedAt == null && m.note === "Gas");

describe("un acto de la casa cortado a la mitad", () => {
  it("queda en los dos libros o en ninguno, se corte donde se corte", () => {
    const { disco, yo, casa, gasto } = montar();
    disco.mirando = true;
    expect(gasto()).toBeTruthy();
    expect(disco.fotos.length).toBeGreaterThanOrEqual(3);
    const visto = disco.fotos.map((foto) => { const otra = new FlowStore(desde(foto)); return [hay(otra, casa), hay(otra, yo)]; });
    expect(visto[0]).toEqual([false, false]);
    for (const [enCasa, enMio] of visto) expect(enMio).toBe(enCasa);
    expect(visto.at(-1)).toEqual([true, true]);
  });

  it("no deja nada anotado al terminar ni después de completarlo", () => {
    const { disco, gasto } = montar();
    disco.mirando = true;
    gasto();
    expect(disco.read(ACTO_KEY)).toBeNull();
    const cortado = desde(disco.fotos[1]!);
    expect(cortado.read(ACTO_KEY)).not.toBeNull();
    new FlowStore(cortado);
    expect(cortado.read(ACTO_KEY)).toBeNull();
  });

  it("no pisa un libro que cambió después", () => {
    const { disco, yo, gasto } = montar();
    disco.mirando = true;
    gasto();
    const cortado = desde(disco.fotos[1]!);
    const mio = JSON.parse(cortado.read(profileKey(yo))!);
    cortado.write(profileKey(yo), JSON.stringify({ ...mio, meta: { ...mio.meta, updatedAt: mio.meta.updatedAt + 60_000 }, movements: [] }));
    expect(new FlowStore(cortado).documentOf(yo)!.movements).toEqual([]);
  });

  it("sin espacio para la nota, el gasto se guarda igual", () => {
    const { disco, store, yo, casa, gasto } = montar();
    disco.lleno = ACTO_KEY;
    expect(gasto()).toBeTruthy();
    expect([hay(store, casa), hay(store, yo)]).toEqual([true, true]);
  });

  it("sin espacio para el segundo libro, no queda en ninguno", () => {
    const { disco, store, yo, casa, gasto } = montar();
    disco.lleno = profileKey(yo);
    expect(gasto()).toBeFalsy();
    expect([hay(store, casa), hay(store, yo)]).toEqual([false, false]);
    expect(disco.read(ACTO_KEY)).toBeNull();
  });
});

/* Cada acto que escribe en la casa y en el libro propio, cortado después de cada escritura;
   y con la app cerrada otra vez mientras completaba el anterior. */
describe("cada acto de la casa, cortado en cada paso", () => {
  type Banco = ReturnType<typeof montar>;
  const pausa = () => { const espera = Date.now() + 3; while (Date.now() < espera) { /* otra marca de tiempo */ } };
  const nuestro = (b: Banco, id: string) => b.store.documentOf(id)!.movements.find((m) => m.deletedAt == null && m.note === "Gas")!;
  const conGasto = (b: Banco) => { b.gasto(); pausa(); };
  const aporte = (b: Banco) => b.store.addContribution({ amountMinor: 6_000, date: DIA, fromAccountId: "sueldo", toProfileId: b.casa, note: "Aporte" });
  const ACTOS: [string, (b: Banco) => void, (b: Banco) => unknown][] = [
    ["registrar un gasto", () => {}, (b) => b.gasto()],
    ["corregirlo", conGasto, (b) => b.store.editHouseholdAdvance({ movementId: nuestro(b, b.yo).id, amountMinor: 9_900, date: DIA, note: "Gas" })],
    ["eliminarlo", conGasto, (b) => b.store.removeMovement(nuestro(b, b.yo).id) !== false],
    ["eliminarlo desde la casa", (b) => { conGasto(b); b.store.switchProfile(b.casa); pausa(); }, (b) => b.store.removeMovement(nuestro(b, b.casa).id) !== false],
    ["deshacerlo", conGasto, (b) => b.store.undo()],
    ["aportar", () => {}, aporte],
    ["restaurar un respaldo", (b) => { conGasto(b); aporte(b); pausa(); }, (b) => { const r = JSON.parse(JSON.stringify(b.antes)); return b.store.restoreEverything(r); }]
  ];
  /** Lo que se ve de los dos libros: movimientos vivos y su enlace. */
  const ver = (store: FlowStore, b: Banco) => JSON.stringify([b.yo, b.casa].map((id) => store.documentOf(id)!.movements
    .filter((m) => m.deletedAt == null).map((m) => [m.kind, m.amountMinor, m.note, m.linkId]).sort()));

  it.each(ACTOS)("%s", (_nombre, preparar, acto) => {
    const b = montar();
    preparar(b);
    const antes = ver(b.store, b);
    b.disco.fotos = [];
    b.disco.mirando = true;
    expect(acto(b), b.store.getSnapshot().notice?.message).toBeTruthy();
    b.disco.mirando = false;
    const despues = ver(b.store, b);
    expect(despues).not.toBe(antes);
    expect(b.disco.fotos.length).toBeGreaterThanOrEqual(3);
    const visto = b.disco.fotos.map((foto) => {
      const disco = new Disco();
      for (const [k, v] of foto) disco.write(k, v);
      disco.mirando = true;
      const abierto = ver(new FlowStore(disco), b);
      expect([antes, despues]).toContain(abierto);
      // Cerrada otra vez en cualquier paso de la reparación, termina igual.
      for (const otra of disco.fotos) expect(ver(new FlowStore(desde(otra)), b)).toBe(abierto);
      return abierto;
    });
    // Nunca vuelve atrás: desde que el primer libro se escribe, el acto está hecho.
    expect(visto.lastIndexOf(antes)).toBeLessThan(visto.indexOf(despues));
    expect(visto.at(-1)).toBe(despues);
  });
});
