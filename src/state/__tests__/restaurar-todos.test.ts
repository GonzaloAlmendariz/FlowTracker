/* Restaurar «Todos los perfiles» con alguien de la casa en su propio aparato, y leer
 * qué trae el archivo antes de reemplazar nada. */
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { restoreReview } from "../restoreReview";
import { PREVIOUS_STATE_DAYS, stillKept } from "../previousState";
import { FlowStore } from "../store";

const DIA = 86_400_000;
let store: FlowStore;
let ana: string;
const gasto = (note: string) => {
  const doc = store.getSnapshot().document;
  expect(store.addMovement({ kind: "income", amountMinor: 5_000, date: "2026-12-05", accountId: doc.accounts[0].id, sourceId: "src-salary", note })).toBe(true);
};
const copia = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const filas = (archivo: ReturnType<FlowStore["exportEverything"]>) => {
  const plan = store.planRestore(archivo);
  if ("error" in plan) throw new Error(plan.error);
  return restoreReview(plan, store.getSnapshot().registry, (id) => store.documentOf(id) ?? undefined).map((f) => [f.name, f.value, f.detail]);
};

beforeEach(() => {
  store = new FlowStore(new MemoryAdapter());
  ana = store.getSnapshot().registry.activeProfileId;
  store.upsertProfile({ id: ana, name: "Ana" });
  const rocco = store.createProfile("Rocco", "personal")!.id;
  store.createProfile("La casa", "shared", [ana, rocco]);
  /* Rocco usa su propio teléfono: aquí está su nombre y no su libro. */
  const registro = store.getSnapshot().registry.profiles.find((p) => p.id === rocco)!;
  registro.remote = true;
  store.switchProfile(ana);
  gasto("Uno");
});
const archivoSinRocco = () => {
  const archivo = copia(store.exportEverything());
  const rocco = archivo.registry.profiles.find((p) => p.remote)!;
  delete archivo.profiles[rocco.id];
  return archivo;
};

describe("restaurar todos los perfiles", () => {
  it("restaura la casa aunque falte el libro de quien usa otro aparato", () => {
    const archivo = archivoSinRocco();
    gasto("Dos");
    expect(store.restoreFile(archivo)).toEqual({ message: "Restaurados 2 perfiles con sus enlaces.", partial: false });
    expect(store.getSnapshot().document.movements.filter((m) => m.deletedAt == null)).toHaveLength(1);
    expect(store.getSnapshot().registry.profiles.map((p) => p.name)).toEqual(["Ana", "Rocco", "La casa"]);
  });

  it("sin el libro de un perfil de este aparato, no restaura nada", () => {
    const archivo = archivoSinRocco();
    delete archivo.profiles[archivo.registry.profiles.find((p) => p.kind === "shared")!.id];
    expect(store.planRestore(archivo)).toEqual({ error: 'El respaldo no contiene los datos de "La casa".' });
  });

  it("dice qué trae cada perfil, sin escribir nada", () => {
    const archivo = archivoSinRocco();
    gasto("Dos");
    store.createProfile("Viaje", "personal");
    store.switchProfile(ana);
    const antes = JSON.stringify(store.exportEverything().profiles);
    expect(filas(archivo)).toEqual([
      ["Ana", "1 movimiento", "1 menos que ahora"],
      ["La casa", "0 movimientos", "Igual que ahora"],
      ["Viaje", "No está en el respaldo", "Se quita con 0 movimientos"],
      ["Rocco", "Integrante de La casa", "Sus datos están en su aparato"]
    ]);
    expect(JSON.stringify(store.exportEverything().profiles)).toBe(antes);
  });

  it("lo anterior vuelve entero con la copia, también el perfil que se quitó", () => {
    const archivo = archivoSinRocco();
    gasto("Dos");
    store.createProfile("Viaje", "personal");
    store.switchProfile(ana);
    const anterior = copia(store.exportEverything());
    expect(store.restoreFile(archivo)).toBeTruthy();
    expect(store.restoreFile(anterior)).toBeTruthy();
    expect(store.getSnapshot().document.movements.filter((m) => m.deletedAt == null).map((m) => m.note).sort()).toEqual(["Dos", "Uno"]);
    expect(store.getSnapshot().registry.profiles.map((p) => p.name)).toContain("Viaje");
  });
});

it("la copia dura siete días y se conservan las tres últimas", () => {
  const ahora = 100 * DIA;
  const copias = [0, 1, 2, 3, PREVIOUS_STATE_DAYS].map((dias) => ({ savedAt: ahora - dias * DIA }));
  expect(stillKept(copias, ahora).map((c) => (ahora - c.savedAt) / DIA)).toEqual([0, 1, 2]);
  expect(stillKept(copias.slice(3), ahora)).toHaveLength(1);
});
