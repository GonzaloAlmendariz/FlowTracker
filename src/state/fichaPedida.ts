/* Abrir una cuenta, tarjeta, fijo o ahorro desde el buscador. La vista puede no
 * estar montada todavía (se cambia de sección en el mismo toque): el pedido
 * espera a quien tenga esa ficha y caduca si no la tiene nadie. */
import { useEffect } from "react";

const CADUCA_MS = 5_000;
let pedida: { id: string; at: number } | undefined;
const oyentes = new Set<() => void>();

export const pedirFicha = (id: string): void => {
  pedida = { id, at: Date.now() };
  for (const oir of oyentes) oir();
};

/** Atiende el pedido si esta vista tiene esa ficha. */
export function useFichaPedida(tiene: (id: string) => boolean, abrir: (id: string) => void): void {
  useEffect(() => {
    const atender = () => {
      if (!pedida || !tiene(pedida.id)) return;
      const { id, at } = pedida;
      pedida = undefined;
      if (Date.now() - at <= CADUCA_MS) abrir(id);
    };
    atender();
    oyentes.add(atender);
    return () => { oyentes.delete(atender); };
  });
}
