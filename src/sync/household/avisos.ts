/* Qué se le dice a alguien cuando la otra persona cambió, desde la casa, algo
 * que también está en su libro. Su saldo se mueve sin que toque nada: tiene que
 * saber por qué. Una frase, con el nombre del gasto y el monto. */
import { formatMoney } from "../../data/money";
import type { CambioDeLaCasa } from "./alinear";

export function avisoDeLaCasa(casa: string, cambios: CambioDeLaCasa[]): string {
  if (cambios.length > 1) return `En ${casa} cambiaron ${cambios.length} movimientos tuyos. Tu libro ya quedó igual.`;
  const [uno] = cambios;
  if (uno.tipo === "borrado") return `En ${casa} borraron "${uno.etiqueta}" de ${formatMoney(uno.antesMinor, uno.currency)}. También salió de tu libro.`;
  if (uno.tipo === "repuesto") return `En ${casa} volvieron a poner "${uno.etiqueta}" de ${formatMoney(uno.ahoraMinor, uno.currency)}. También volvió a tu libro.`;
  return `En ${casa} corrigieron "${uno.etiqueta}": de ${formatMoney(uno.antesMinor, uno.currency)} a ${formatMoney(uno.ahoraMinor, uno.currency)}. Tu libro ya quedó igual.`;
}
