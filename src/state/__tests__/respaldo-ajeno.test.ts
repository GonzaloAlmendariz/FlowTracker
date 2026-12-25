/* El respaldo de otra persona se avisa antes de restaurarlo. Datos inventados. */
import { expect, it } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { respaldoAjeno } from "../restoreReview";
import { FlowStore, type RestorePlan } from "../store";

let reloj = 1_790_000_000_000;
const persona = (nombre: string, usado = true) => {
  Date.now = () => (reloj += 60_000);
  const s = new FlowStore(new MemoryAdapter());
  s.upsertProfile({ id: s.getSnapshot().registry.activeProfileId, name: nombre });
  if (usado) {
    s.upsertAccount({ id: "banco", name: "Banco", currency: "PEN", kind: "bank", openingBalanceMinor: 1_000, openingAsOf: "2026-01-01" });
    expect(s.addMovement({ kind: "expense", amountMinor: 100, date: "2026-01-02", paymentMethod: "debit", accountId: "banco", categoryId: s.getSnapshot().document.categories[0]!.id, behavior: "flexible" })).toBe(true);
  }
  return s;
};
const de = (origen: FlowStore, aqui: FlowStore) => {
  const plan = aqui.planRestore(structuredClone(origen.exportEverything())) as RestorePlan;
  expect("error" in plan).toBe(false);
  return respaldoAjeno(plan, aqui.getSnapshot().registry, (id) => aqui.documentOf(id) ?? undefined);
};
const real = Date.now;

it("dice de quién es el de otra persona, y no pregunta por el propio ni en un perfil sin usar", () => {
  try {
    const [ana, rocco, nueva] = [persona("Ana"), persona("Rocco"), persona("Personal", false)];
    expect(de(rocco, ana)).toEqual({ de: "Rocco", aqui: "Ana" });
    expect(de(ana, ana)).toBeNull();
    expect(de(rocco, nueva)).toBeNull();
  } finally { Date.now = real; }
});

it("con quien comparte la casa en la lista, sigue siendo de otra persona", () => {
  try {
    const [ana, rocco] = [persona("Ana"), persona("Rocco")];
    const suyo = rocco.exportEverything();
    const anaId = ana.getSnapshot().registry.activeProfileId;
    suyo.registry = { ...suyo.registry, profiles: [...suyo.registry.profiles, { ...ana.getSnapshot().registry.profiles[0]!, remote: true }] };
    const plan = { backup: suyo, documents: [] } as unknown as RestorePlan;
    expect(suyo.registry.profiles.some((p) => p.id === anaId)).toBe(true);
    expect(respaldoAjeno(plan, ana.getSnapshot().registry, (id) => ana.documentOf(id) ?? undefined)?.de).toBe("Rocco");
  } finally { Date.now = real; }
});
