/* Y10 · Una edición local hecha MIENTRAS se aplicaba lo remoto se tragaba:
 * `commitRemote` medía «antes» y «después» con `await` en medio, y la marca
 * de «ya encolado» avanzaba hasta el «después», que incluía la edición. El
 * cambio nunca se subía (hasta la próxima edición). */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../../state/store";
import { MemoryAdapter } from "../../../data/repository";
import { marcaDeEncolado, vigilarVentana } from "../remoteWindow";

const gasto = (amountMinor: number) => ({ kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor } as const);
const pausa = () => new Promise((r) => setTimeout(r, 2));

function remotoCon(base: FlowStore, amountMinor: number) {
  const otro = new FlowStore(new MemoryAdapter());
  otro.replaceActive(structuredClone(base.getSnapshot().document));
  otro.addMovement(gasto(amountMinor));
  return structuredClone(otro.getSnapshot().document);
}

describe("la ventana en que se aplica lo remoto", () => {
  it("si nadie edita en medio, lo aplicado cuenta como ya encolado (no hay eco)", async () => {
    const store = new FlowStore(new MemoryAdapter());
    const remoto = remotoCon(store, 111);
    const lastQueued = store.getSnapshot().document.meta.updatedAt;
    const ventana = vigilarVentana(() => store.getSnapshot().document.meta.updatedAt);
    await pausa();
    ventana.antes(); store.mergeRemote(remoto); ventana.despues();
    const cierre = ventana.cerrar();
    expect(cierre.limpio).toBe(true);
    expect(marcaDeEncolado(lastQueued, { changed: true, huboCambioSinEncolar: false, ...cierre })).toBe(store.getSnapshot().document.meta.updatedAt);
  });

  it("una edición local en medio NO se da por encolada", async () => {
    const store = new FlowStore(new MemoryAdapter());
    const remoto1 = remotoCon(store, 111);
    const remoto2 = remotoCon(store, 222);
    const lastQueued = store.getSnapshot().document.meta.updatedAt;
    const ventana = vigilarVentana(() => store.getSnapshot().document.meta.updatedAt);
    ventana.antes(); store.mergeRemote(remoto1); ventana.despues();
    await pausa();
    store.addMovement(gasto(999)); // la persona registra algo mientras tanto
    await pausa();
    ventana.antes(); store.mergeRemote(remoto2); ventana.despues();
    const cierre = ventana.cerrar();
    expect(cierre.limpio).toBe(false);
    expect(marcaDeEncolado(lastQueued, { changed: true, huboCambioSinEncolar: false, ...cierre })).toBe(lastQueued);
  });
});
