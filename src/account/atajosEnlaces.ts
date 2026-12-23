/* Los enlaces de iCloud de los atajos de FlowTracker (ADR-0012).
 *
 * Quien configura FlowTracker los arma una vez (`npm run atajos:armar`, en la
 * Mac), los agrega en su iPhone y copia el enlace de iCloud de cada uno
 * (Atajos › mantener presionado › Compartir › Copiar enlace de iCloud). Con los
 * enlaces aquí, Ajustes › Anotar desde el iPhone muestra «Agregar a Atajos» y cualquiera los
 * agrega con un toque: Atajos le pregunta su enlace personal y lo pega.
 *
 * Son la versión PARA COMPARTIR, la que pregunta el enlace al agregarse. La
 * personal lleva la llave de un buzón y no debe publicarse nunca.
 *
 * También se pueden dar al construir: VITE_ATAJO_APPLE_PAY,
 * VITE_ATAJO_GASTO_RAPIDO, VITE_ATAJO_COMPROBANTE y VITE_ATAJO_CUANTO_LLEVO.
 * Vacíos, Ajustes dice que ese atajo todavía no está disponible. */

const deIcloud = (valor: string | undefined): string | undefined =>
  valor && /^https:\/\/www\.icloud\.com\/shortcuts\/[A-Za-z0-9]+\/?$/.test(valor.trim()) ? valor.trim() : undefined;

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

/* Pega aquí los enlaces de iCloud (https://www.icloud.com/shortcuts/…). */
const PAGO_APPLE_PAY = "";
const GASTO_RAPIDO = "";
const COMPROBANTE = "";
const CUANTO_LLEVO = "";

export const ENLACES_DE_ATAJOS = {
  pagoApplePay: deIcloud(env.VITE_ATAJO_APPLE_PAY || PAGO_APPLE_PAY),
  gastoRapido: deIcloud(env.VITE_ATAJO_GASTO_RAPIDO || GASTO_RAPIDO),
  comprobante: deIcloud(env.VITE_ATAJO_COMPROBANTE || COMPROBANTE),
  cuantoLlevo: deIcloud(env.VITE_ATAJO_CUANTO_LLEVO || CUANTO_LLEVO)
} as const;

export const hayEnlacesDeAtajos = (): boolean => Boolean(ENLACES_DE_ATAJOS.pagoApplePay || ENLACES_DE_ATAJOS.gastoRapido || ENLACES_DE_ATAJOS.comprobante);
