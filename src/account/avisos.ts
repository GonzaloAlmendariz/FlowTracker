/* Avisos con la app cerrada, desde el aparato (ADR-0015).
 *
 * El servidor es quien los manda; aquí se inscribe el aparato y se mantiene al
 * día la lista de próximos pagos. La sube cualquier aparato de la cuenta, tenga
 * o no avisos: un pago registrado en la PC retira el aviso del iPhone. */
import { useEffect, useSyncExternalStore } from "react";
import { todayISO } from "../data/dates";
import { deviceOwnerId } from "../data/ownership";
import { OUTLOOK_EVENT_DAYS } from "../data/outlook";
import { agendaDeAvisos, pedirPermiso, recordarEncendido, remindersEnabled, remindersSupported, setRemindersEnabled, swListo } from "../lib/reminders";
import { store, useStore } from "../state/useStore";
import { account } from "./controller";
import { nombreDelAparato } from "./device";
import { deletePush, fetchPushKey, mensajeParaLaPersona, pushAgenda, registerPush } from "./session";

/** ¿Este navegador recibe avisos de un servidor? En el iPhone, sólo con la app
 *  abierta desde la pantalla de inicio. */
export const pushDisponible = (): boolean => remindersSupported() && "PushManager" in window && !window.flowTrackerDesktop;

/** ¿Los avisos de este aparato los manda el servidor? */
export const avisosPorServidor = (): boolean => pushDisponible() && remindersEnabled() && Notification.permission === "granted" && account.hasSession();

const bytesDe = (texto: string): Uint8Array<ArrayBuffer> => {
  const binario = atob(texto.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(texto.length / 4) * 4, "="));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
};
const mismosBytes = (a: ArrayBuffer | null | undefined, b: Uint8Array): boolean => {
  const x = a ? new Uint8Array(a) : undefined;
  return Boolean(x) && x!.length === b.length && x!.every((n, i) => n === b[i]);
};

/** Inscribe este aparato en la cuenta. Repetirlo no cambia nada. */
async function inscribir(token: string, confirm: boolean): Promise<void> {
  const registro = await swListo();
  if (!registro) throw new Error("No se pudieron activar los avisos. Cierra la app y vuelve a abrirla.");
  const llave = bytesDe((await fetchPushKey(token)).publicKey);
  let inscripcion = await registro.pushManager.getSubscription();
  // Inscrito con otra llave del servidor: esos avisos ya no llegarían.
  if (inscripcion?.options.applicationServerKey && !mismosBytes(inscripcion.options.applicationServerKey, llave)) { await inscripcion.unsubscribe(); inscripcion = null; }
  inscripcion ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave });
  const { endpoint, keys } = inscripcion.toJSON();
  await registerPush(token, { endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! }, confirm);
  inscritoCon = token;
}

/** La sesión con la que quedó inscrito este aparato en esta visita. Al cambiar
 *  la contraseña o volver a entrar es otra, y hay que inscribirlo de nuevo. */
let inscritoCon: string | undefined;

const sinPermiso = (): string => {
  const aparato = nombreDelAparato();
  return aparato === "aparato" ? "Avisos sin permiso. Se activan en los ajustes del sitio, en el navegador."
    : `Avisos sin permiso. Se activan en Ajustes del ${aparato}, Notificaciones, FlowTracker.`;
};

/** El interruptor de Ajustes › Avisos. */
export async function cambiarAvisos(on: boolean): Promise<{ ok: boolean; message?: string }> {
  if (!pushDisponible() || !account.hasSession()) return setRemindersEnabled(on);
  const token = account.sessionToken()!;
  if (!on) {
    recordarEncendido(false);
    inscritoCon = undefined;
    try {
      const inscripcion = await (await swListo())?.pushManager.getSubscription();
      if (inscripcion) {
        // Primero en el aparato: sin red, el servidor se entera con el próximo envío.
        await inscripcion.unsubscribe().catch(() => false);
        // Aunque el navegador falle: sin esto, los avisos seguían llegando con el interruptor apagado.
        await deletePush(token, inscripcion.endpoint);
      }
    } catch { /* ya no llegan avisos aquí */ }
    return setRemindersEnabled(false);
  }
  if (!await pedirPermiso()) return { ok: false, message: sinPermiso() };
  try {
    await inscribir(token, true);
  } catch (error) {
    return { ok: false, message: mensajeParaLaPersona(error, "No se pudieron activar los avisos. Inténtalo de nuevo.") };
  }
  recordarEncendido(true);
  olvidarAgenda();
  // Desde ya: el próximo cambio del libro puede tardar días.
  void subirAgenda().catch(() => { /* sin red: se repite al volver a abrir */ });
  return { ok: true };
}

// ---- la lista de próximos pagos ------------------------------------------------------

let ultimaAgenda = "";
/** Hasta cuándo no insistir con la misma lista: ningún aparato de la cuenta tiene avisos. */
let sinAparatosHasta = 0;
let sinAparatosCon = "";
const olvidarAgenda = () => { ultimaAgenda = ""; sinAparatosHasta = 0; };

async function subirAgenda(): Promise<void> {
  const token = account.sessionToken();
  if (!token) return;
  const { registry } = store.getSnapshot();
  const persona = deviceOwnerId(registry);
  const libro = persona ? store.documentOf(persona) : undefined;
  if (!persona || !libro) return;
  if (avisosPorServidor() && inscritoCon !== token) await inscribir(token, false);
  const hoy = todayISO();
  const casa = store.householdCashEvents(hoy, OUTLOOK_EVENT_DAYS, "PEN", undefined, persona);
  const items = agendaDeAvisos(libro, hoy, casa, libro.preferences.dueReminderDays ?? 3);
  const clave = `${token}|${JSON.stringify(items)}`;
  if (clave === ultimaAgenda) return;
  // Con otra lista se pregunta de nuevo: los avisos pudieron activarse recién en el teléfono.
  if (clave === sinAparatosCon && Date.now() < sinAparatosHasta) return;
  const { stored } = await pushAgenda(token, items);
  if (stored) ultimaAgenda = clave;
  else { sinAparatosHasta = Date.now() + 3_600_000; sinAparatosCon = clave; }
}

const ESPERA_MS = 2_500;

/** Mantiene la lista al día mientras la app está abierta. */
export function useAvisosDelServidor(): void {
  const { registry, document: libro } = useStore();
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const listo = estado.phase === "ready";
  useEffect(() => {
    if (!listo) return;
    let pendiente = true;
    const subir = () => { if (!pendiente) return; pendiente = false; void subirAgenda().catch(() => { /* sin red: se repite con el próximo cambio */ }); };
    const espera = setTimeout(subir, ESPERA_MS);
    // Registrar un pago y salir enseguida: no se espera el turno.
    const alIrse = () => { if (document.visibilityState === "hidden") subir(); };
    document.addEventListener("visibilitychange", alIrse);
    return () => { clearTimeout(espera); document.removeEventListener("visibilitychange", alIrse); };
  }, [listo, libro, registry, estado.lastSyncedAt]);
}
