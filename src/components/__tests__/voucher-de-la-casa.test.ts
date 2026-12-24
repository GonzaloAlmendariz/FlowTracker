/* El voucher de un gasto de la casa es uno solo: se guarda con la salida de quien pagó. */
import { beforeEach, expect, it, vi } from "vitest";

const caja = vi.hoisted(() => ({ store: undefined as unknown }));
vi.mock("../../state/useStore", () => ({ get store() { return caja.store; } }));
const { formatMoney } = await import("../../data/money");
const { MemoryAdapter } = await import("../../data/repository");
const { FlowStore } = await import("../../state/store");
const { withoutCopies } = await import("../../data/attachments");
const { datosDe, sitioDelVoucher, sigueEnElLibro } = await import("../voucherDatos");
type Foto = Parameters<typeof sigueEnElLibro>[0];

let store: InstanceType<typeof FlowStore>;
let ana: string;
let casa: string;
const vivos = (id: string) => store.documentOf(id)!.movements.filter((m) => m.deletedAt == null);
beforeEach(() => {
  store = new FlowStore(new MemoryAdapter());
  caja.store = store;
  ana = store.getSnapshot().registry.activeProfileId;
  const rocco = store.createProfile("Rocco", "personal")!.id;
  casa = store.createProfile("La casa", "shared", [ana, rocco])!.id;
  store.switchProfile(ana);
});
const foto = (id: string, movementId: string, copyOf?: string): Foto =>
  ({ id, profileId: ana, movementId, name: "boleta.pdf", type: "application/pdf", size: 1, blob: new Blob(["x"]), createdAt: 1, ...(copyOf ? { copyOf } : {}) });

it("desde la casa o desde lo personal, el voucher está en el mismo sitio; la copia no se cuenta dos veces", () => {
  const doc = store.documentOf(ana)!;
  expect(store.addMovement({ kind: "expense", amountMinor: 2_000, date: "2026-12-05", note: "Mercado", paymentMethod: "debit", accountId: doc.accounts[0].id, categoryId: doc.categories[0].id, behavior: "flexible" })).toBe(true);
  const original = vivos(ana)[0];
  expect(store.moveExpenseToHousehold(original.id, { sharedProfileId: casa, sharedCategoryId: store.documentOf(casa)!.categories[0].id })).toBe(true);
  const pierna = vivos(ana)[0];
  const gasto = vivos(casa).find((m) => m.kind === "expense")!;
  expect(sitioDelVoucher(casa, gasto.id)).toEqual({ profileId: ana, movementId: pierna.id });
  expect(sitioDelVoucher(ana, pierna.id)).toEqual({ profileId: ana, movementId: pierna.id });

  const fotos = [foto("a", original.id), foto("b", pierna.id, "a")];
  expect(withoutCopies(fotos, sigueEnElLibro).map((f) => f.id)).toEqual(["b"]);
  expect(store.undo()).toBe(true);
  expect(withoutCopies(fotos, sigueEnElLibro).map((f) => f.id)).toEqual(["a"]);
});

it("el voucher de una transferencia en dólares lleva su monto en dólares, y el documento de un préstamo su nombre", () => {
  const cuenta = (name: string) => { expect(store.upsertAccount({ name, currency: "USD", openingBalanceMinor: 50_000, openingAsOf: "2026-12-01" } as never)).toBe(true); return store.documentOf(ana)!.accounts.find((a) => a.name === name)!.id; };
  const de = cuenta("Dólares A"), a = cuenta("Dólares B");
  expect(store.addMovement({ kind: "transfer", amountMinor: 4_500, date: "2026-12-05", from: { kind: "account", id: de }, to: { kind: "account", id: a } })).toBe(true);
  expect(datosDe(foto("t", vivos(ana)[0].id)).monto).toBe(formatMoney(4_500, "USD"));
  expect(store.upsertLoan({ name: "Banco", currency: "PEN", openingBalanceMinor: 100_000, installmentMinor: 10_000, dueDay: 5, openingAsOf: "2026-12-01" })).toBeTruthy();
  expect(datosDe(foto("p", store.documentOf(ana)!.loans![0].id)).titulo).toBe("Banco");
});
