/* El enlace de los atajos del iPhone no depende de la contraseña: sigue
 * mandando gastos después de cambiarla o de cerrar las otras sesiones. Quien
 * hace eso suele querer cerrar todo, así que queda anotado en este aparato y la
 * app lo pregunta. No se apaga solo: los atajos dejarían de funcionar sin que la
 * persona sepa por qué. */
const CLAVE = "flowtracker.buzon.revisar";

export type MotivoEnlace = "clave" | "sesiones";
export interface EnlacePorRevisar { motivo: MotivoEnlace; desde: number }

const oyentes = new Set<() => void>();
let leido: { crudo: string | null; valor: EnlacePorRevisar | null } = { crudo: null, valor: null };

export const alCambiarEnlacePorRevisar = (oyente: () => void) => { oyentes.add(oyente); return () => { oyentes.delete(oyente); }; };

/** El mismo objeto mientras no cambie, para `useSyncExternalStore`. */
export function enlacePorRevisar(): EnlacePorRevisar | null {
  let crudo: string | null = null;
  try { crudo = localStorage.getItem(CLAVE); } catch { /* sin almacenamiento */ }
  if (crudo === leido.crudo) return leido.valor;
  let valor: EnlacePorRevisar | null = null;
  try {
    const v = JSON.parse(crudo ?? "null") as Partial<EnlacePorRevisar> | null;
    if (v && (v.motivo === "clave" || v.motivo === "sesiones") && typeof v.desde === "number") valor = { motivo: v.motivo, desde: v.desde };
  } catch { /* ilegible: como si no estuviera */ }
  leido = { crudo, valor };
  return valor;
}

export function pedirRevisarEnlace(motivo: MotivoEnlace, ahora = Date.now()): void {
  try { localStorage.setItem(CLAVE, JSON.stringify({ motivo, desde: ahora })); } catch { /* sin almacenamiento */ }
  for (const oyente of oyentes) oyente();
}

export function enlaceRevisado(): void {
  try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
  for (const oyente of oyentes) oyente();
}

/** Lo que cambió, dicho para la persona. */
export const queCambio = (motivo: MotivoEnlace) => (motivo === "clave" ? "Cambiaste tu contraseña" : "Cerraste las otras sesiones");
