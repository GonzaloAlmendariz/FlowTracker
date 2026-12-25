/* Qué se le dice a alguien cuando la otra persona cambió, desde la casa, algo
 * que también está en su libro. Su saldo se mueve sin que toque nada: tiene que
 * saber por qué. Una frase, con el nombre del gasto y el monto. */
import { formatMoney } from "../../data/money";
import type { CambioDeLaCasa } from "./alinear";

export function avisoDeLaCasa(casa: string, cambios: CambioDeLaCasa[]): string {
  if (cambios.length > 1 && cambios.every((uno) => uno.tipo === "devuelto")) return `${cambios.length} gastos salieron de ${casa} y volvieron a tu perfil, porque tienen un reembolso.`;
  if (cambios.length > 1) return `En ${casa} cambiaron ${cambios.length} movimientos tuyos. Tu perfil ya está actualizado.`;
  const [uno] = cambios;
  if (uno.tipo === "borrado") return `En ${casa} eliminaron "${uno.etiqueta}" de ${formatMoney(uno.antesMinor, uno.currency)}. También se eliminó de tu perfil.`;
  if (uno.tipo === "devuelto") return `"${uno.etiqueta}" de ${formatMoney(uno.antesMinor, uno.currency)} salió de ${casa} y volvió a tu perfil, porque tiene un reembolso.`;
  if (uno.tipo === "repuesto") return `En ${casa} restauraron "${uno.etiqueta}" de ${formatMoney(uno.ahoraMinor, uno.currency)}. También se restauró en tu perfil.`;
  return `En ${casa} corrigieron "${uno.etiqueta}": de ${formatMoney(uno.antesMinor, uno.currency)} a ${formatMoney(uno.ahoraMinor, uno.currency)}. Tu perfil ya está actualizado.`;
}
