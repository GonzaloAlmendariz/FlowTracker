/* La hora con que se marca cada cambio. Dos aparatos con la hora distinta se
 * pisaban: gana la marca mayor, y la corrección hecha en el atrasado se
 * revertía al sincronizar. Se mide contra el servidor en cada respuesta y se
 * recuerda para cuando no hay señal. El día del calendario sigue siendo el del
 * aparato: esto es solo para ordenar cambios. */
const CLAVE = "flowtracker.device.reloj";
/** La cabecera viene en segundos y la respuesta demora: menos que esto no es desfase. */
const TOLERANCIA_MS = 5_000;

const leer = (): number => { try { const n = Number(localStorage.getItem(CLAVE)); return Number.isFinite(n) ? n : 0; } catch { return 0; } };

export const ahora = (): number => Date.now() + leer();

export function ajustarReloj(respuesta: Response, pedido: number): void {
  const servidor = Date.parse(respuesta.headers.get("Date") ?? "");
  if (!Number.isFinite(servidor)) return;
  const desfase = Math.round(servidor + 500 - (pedido + Date.now()) / 2);
  try {
    if (Math.abs(desfase) < TOLERANCIA_MS) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, String(desfase));
  } catch { /* sin almacenamiento: vale la hora del aparato */ }
}
