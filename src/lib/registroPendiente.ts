/* El registro que se estaba escribiendo cuando la app se cerró, se recargó o pidió
 * iniciar sesión. Vive solo en este aparato, en la base que se borra al cerrar sesión,
 * y uno a la vez. Al volver se abre el formulario con lo escrito: nada se registra solo.
 *
 * Guardarlo o descartarlo lo retira en el acto. Un registro ya guardado que volviera a
 * abrirse invitaría a registrarlo dos veces. */
import type { MovementDraft } from "../components/TransactionDialog";

const CLAVE = "flowtracker.v3.registro-pendiente";
const TURNO = "flowtracker-registro-pendiente";
/** Pasado este tiempo, lo más probable es que ya se haya registrado de otra forma. */
const VIGENCIA_MS = 24 * 60 * 60_000;

/* Con el formulario abierto en otra ventana, ésta no lo abre también. El navegador
   suelta el turno solo al cerrar o recargar. */
let soltar: (() => void) | undefined;
const tomarTurno = () => {
  if (soltar || typeof navigator === "undefined" || !navigator.locks) return;
  const fin = new Promise<void>((resolve) => { soltar = resolve; });
  void navigator.locks.request(TURNO, { ifAvailable: true }, (turno) => (turno ? fin : undefined)).catch(() => {});
};

export function guardarPendiente(profileId: string, draft: MovementDraft): void {
  tomarTurno();
  try { localStorage.setItem(CLAVE, JSON.stringify({ profileId, at: Date.now(), draft })); } catch { /* sin espacio: se sigue escribiendo igual */ }
}

export function olvidarPendiente(): void {
  soltar?.();
  soltar = undefined;
  try { localStorage.removeItem(CLAVE); } catch { /* nada que retirar */ }
}

export function leerPendiente(profileId: string): MovementDraft | undefined {
  try {
    const leido = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { profileId?: unknown; at?: unknown; draft?: MovementDraft } | null;
    if (!leido || typeof leido.at !== "number" || Math.abs(Date.now() - leido.at) > VIGENCIA_MS) return undefined;
    if (leido.profileId !== profileId || (leido.draft?.type !== "expense" && leido.draft?.type !== "income")) return undefined;
    return leido.draft;
  } catch { return undefined; }
}

/** ¿Lo está escribiendo otra ventana ahora mismo? */
export async function enOtraVentana(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.locks) return false;
  try { return ((await navigator.locks.query()).held ?? []).some((turno) => turno.name === TURNO); } catch { return false; }
}
