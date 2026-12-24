/* El buzón de Atajos desde la app (ADR-0012).
 *
 * Lo que dejaron los atajos del iPhone se trae al abrir la app, al volver a
 * ella y después de cada sincronización de la cuenta. Se muestra en Inicio ›
 * Por revisar y la persona lo anota o lo descarta.
 *
 * El orden al anotar importa: primero se escribe en el libro y el gasto se
 * queda en el buzón, oculto, mientras se pueda deshacer. Así «Deshacer» lo
 * devuelve a la lista, y sin red no se pierde ni se duplica nada. Ver `anotar`
 * y `revisar`.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { account } from "./controller";
import { mensajeParaLaPersona } from "./session";
import { store } from "../state/useStore";
import type { ProfileDocument } from "../data/model";
import { categoriasParaElAtajo, claveRecordada, resumenDelMes, gastoDesdeCaptura, movimientoDesdeCaptura, capturaDelGasto, idParaAnotar, posibleRepetido, type TipoDeGasto, type CapturaDelAtajo, type PagosRecordados } from "../data/captures";
import { categoryRuleFor } from "../data/selectors";
import { claveDeRegla } from "../data/comercios";
import { validateMovement } from "../data/validate";
import { installmentPlanOf } from "../state/display";
import { addMonths, todayISO } from "../data/dates";

export interface BuzonSnapshot {
  items: CapturaDelAtajo[];
  /** Ids que están anotándose o descartándose: su fila no acepta otro toque. */
  ocupados: ReadonlySet<string>;
}

const CLAVE_CATEGORIAS = "flowtracker.buzon.categorias";
const CLAVE_PAGOS = "flowtracker.buzon.pagos";

/** Con qué pagó la persona cada nombre de Wallet o cada medio, la última vez
 *  que anotó uno en este aparato. Sólo afina la propuesta: no toca el libro. */
export function pagosRecordados(): PagosRecordados {
  try {
    const valor = JSON.parse(localStorage.getItem(CLAVE_PAGOS) ?? "{}") as unknown;
    if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
    return Object.fromEntries(Object.entries(valor).filter(([, v]) => typeof v === "string" && /^(acc|card):/.test(v))) as PagosRecordados;
  } catch { return {}; }
}

function recordarPago(captura: CapturaDelAtajo, pagoKey: string): void {
  const clave = claveRecordada(captura);
  if (!clave) return;
  try { localStorage.setItem(CLAVE_PAGOS, JSON.stringify({ ...pagosRecordados(), [clave]: pagoKey })); } catch { /* sin almacenamiento */ }
}

/** Lo elegido en una fila. `recordar`: que el comercio quede con esta
 *  categoría de ahora en adelante (una regla de Plan › Categorías). */
export interface Eleccion {
  pagoKey: string;
  categoryId: string;
  /** De un ingreso, su fuente; de un traslado, la cuenta a la que llegó. */
  sourceId?: string;
  destinoKey?: string;
  recordar?: boolean;
  /** `false` si la persona dice que no es el fijo que la app reconoció. */
  fijo?: boolean;
  /** El monto corregido en la fila, si el que llegó estaba mal leído. */
  monto?: string;
  /** En cuántas cuotas, si se pagó con tarjeta de crédito. 1 o nada: un
   *  solo cargo. */
  cuotas?: number;
  /** De quién es. En «casa», `categoryId` es del libro compartido `casaId`; en
   *  «medias», `conQuien` es la otra persona. */
  tipo?: TipoDeGasto;
  casaId?: string;
  conQuien?: string;
  /** En «casa», si su libro nombra la tarjeta o cuenta con que se pagó. */
  mostrarMedio?: boolean;
}

/** Las mismas opciones de cuotas que el registro a mano (TransactionDialog). */
export const CUOTAS_POSIBLES = [2, 3, 6, 9, 12, 18, 24, 36] as const;

/** Cuánto espera en el servidor un gasto ya anotado antes de borrarse. */
export const ESPERA_PARA_LIMPIAR_MS = 10 * 60_000;

class BuzonDeAtajos {
  private listeners = new Set<() => void>();
  private snapshot: BuzonSnapshot = { items: [], ocupados: new Set() };
  private enVuelo: Promise<void> | null = null;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): BuzonSnapshot => this.snapshot;

  private emit(next: Partial<BuzonSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }

  private ocupar(id: string, ocupado: boolean): void {
    const ocupados = new Set(this.snapshot.ocupados);
    if (ocupado) ocupados.add(id); else ocupados.delete(id);
    this.emit({ ocupados });
  }

  /** Trae lo pendiente. Sin sesión o sin red no cambia nada: la lista que se
   *  ve sigue siendo la última que se trajo. */
  refresh(): Promise<void> {
    if (!account.hasSession()) {
      if (this.snapshot.items.length) this.emit({ items: [] });
      return Promise.resolve();
    }
    this.enVuelo ??= account.captures()
      .then((items) => this.emit({ items }))
      .catch(() => { /* sin red: queda lo que se veía */ })
      .finally(() => { this.enVuelo = null; });
    return this.enVuelo;
  }

  /** Quita una fila de la lista que se ve, sin tocar el servidor. */
  private quitar(id: string): void {
    this.emit({ items: this.snapshot.items.filter((item) => item.id !== id) });
  }

  /** Borra del buzón algo que ya está en el libro. Si falla (sin red), la fila
   *  sigue oculta porque el libro ya tiene su gasto, y se vuelve a intentar en
   *  la próxima vuelta del buzón (`useBuzonDeAtajos`). */
  limpiar(id: string): Promise<void> {
    if (this.limpiando.has(id)) return Promise.resolve();
    this.limpiando.add(id);
    return account.discardCapture(id)
      .then(() => this.quitar(id))
      .catch((causa) => {
        /* Ya no estaba: limpio igual. Sin red: queda oculto y se reintenta
           cuando vuelva a cambiar la lista o el libro. */
        if ((causa as { code?: string }).code === "capture-gone") this.quitar(id);
      })
      .finally(() => { this.limpiando.delete(id); });
  }
  private limpiando = new Set<string>();

  /** La marca del store de cada gasto anotado en esta visita, para saber si
   *  todavía se puede deshacer. */
  private marcas = new Map<string, number>();

  /** Compara el buzón con el libro (o los libros). `ocultos`: lo que no se
   *  muestra porque el libro ya lo tiene. `sobran`: de eso, lo que ya se puede
   *  borrar del servidor.
   *
   *  - Anotado: se oculta. Se borra cuando ya no se puede deshacer aquí y pasó
   *    un rato, por si se anotó en otro aparato que todavía puede deshacerlo.
   *  - Deshecho: vuelve a la lista.
   *  - Borrado a mano después de anotarlo: no vuelve, y se borra ya. */
  revisar(libros: readonly ProfileDocument[], items: readonly CapturaDelAtajo[], ahora = Date.now()): { ocultos: Set<string>; sobran: Set<string> } {
    const ocultos = new Set<string>();
    const sobran = new Set<string>();
    if (!items.length) return { ocultos, sobran };
    const gastos = new Map<string, { vivo: boolean; desde: number }>();
    for (const libro of libros) for (const m of libro.movements) {
      const captura = capturaDelGasto(m.id);
      if (!captura) continue;
      const previo = gastos.get(captura);
      if (m.deletedAt == null) gastos.set(captura, { vivo: true, desde: m.createdAt });
      else if (!previo) gastos.set(captura, { vivo: false, desde: m.createdAt });
    }
    for (const { id } of items) {
      const gasto = gastos.get(id);
      if (!gasto) continue;
      const marca = this.marcas.get(id);
      const deshacible = marca != null && store.sePuedeDeshacer(marca);
      if (gasto.vivo) {
        ocultos.add(id);
        if (!deshacible && ahora - gasto.desde >= ESPERA_PARA_LIMPIAR_MS) sobran.add(id);
      } else if (deshacible) {
        /* Lo que se anotó sigue en la pila de deshacer y el gasto ya no está:
           se borró desde Movimientos, no con «Deshacer». */
        ocultos.add(id);
        sobran.add(id);
      }
    }
    return { ocultos, sobran };
  }

  /** Anota el gasto con lo elegido en la fila. Devuelve un mensaje de error
   *  para la persona, o `null` si quedó anotado.
   *
   *  El orden importa: PRIMERO se escribe en el libro, con un id que sale del
   *  gasto del buzón (`idDelGasto`), y el buzón se limpia DESPUÉS, cuando ya no
   *  se puede deshacer (`revisar`). Así:
   *  - «Deshacer» devuelve la fila a la lista, porque el gasto sigue ahí;
   *  - sin red, el gasto ya está anotado y la fila no vuelve (el libro lo
   *    tiene); se limpia después;
   *  - si dos aparatos anotan lo mismo a la vez, los dos escriben el MISMO id
   *    y la sincronización deja uno solo.
   *  Antes se borraba primero: una respuesta perdida dejaba el gasto borrado
   *  del buzón y sin anotar. */
  async anotar(doc: ProfileDocument, llegada: CapturaDelAtajo, elegido: Eleccion): Promise<string | null> {
    /* El monto corregido en la fila reemplaza al que llegó; el id sigue siendo
       el del buzón. */
    const captura = elegido.monto ? { ...llegada, monto: elegido.monto } : llegada;
    /* Ya está en el libro (dos toques, o anotado en otro aparato y
       sincronizado): no hay nada que escribir. */
    if (doc.movements.some((m) => m.deletedAt == null && capturaDelGasto(m.id) === captura.id)) return null;
    const id = idParaAnotar(doc, captura.id);
    const sinCuotas = captura.tipo ? movimientoDesdeCaptura(doc, captura, elegido) : gastoDesdeCaptura(doc, captura, elegido);
    if ("error" in sinCuotas) return sinCuotas.error;
    /* Las cuotas salen del mismo cálculo que el registro a mano
       (`installmentPlanOf`): la primera cuota en el estado de cuenta que
       cobra la compra, sin intereses (se agregan después editando el gasto).
       Ese cálculo es del hilo de tarjetas: si cambia allí, cambia aquí. */
    let gasto = sinCuotas;
    if (sinCuotas.kind === "expense" && sinCuotas.paymentMethod === "credit" && (elegido.cuotas ?? 1) >= 2) {
      const tarjeta = doc.creditCards.find((c) => c.id === sinCuotas.cardId);
      const plan = installmentPlanOf({ installmentCount: elegido.cuotas, installmentInterest: "", date: sinCuotas.date }, tarjeta, sinCuotas.cardCurrency ?? tarjeta?.currency ?? "PEN");
      if (plan && "error" in plan) return plan.error;
      if (plan) gasto = { ...sinCuotas, installments: plan };
    }
    const deLaCasa = elegido.tipo === "casa" && gasto.kind === "expense" ? gasto : undefined;
    if (deLaCasa && !elegido.casaId) return "No se encontró la casa.";
    const validez = deLaCasa ? { ok: true as const } : validateMovement(gasto, doc);
    if (!validez.ok) return validez.errors[0] ?? "No se pudo anotar.";
    /* El gasto es del perfil que se validó. Si no es el activo (la fila se
       dibujó con otro libro), se vuelve a ése un momento para escribirlo. */
    const perfilActivo = store.getSnapshot().document.profileId;
    const cambio = perfilActivo !== doc.profileId;
    if (cambio && !store.switchProfile(doc.profileId)) {
      return "No se pudo anotar porque cambiaste de perfil. Vuelve a tu perfil personal e inténtalo otra vez.";
    }
    /* La regla va ANTES del gasto: así el «Deshacer» del aviso quita el gasto,
       que es lo que se acaba de hacer, y la regla pedida se queda. Sólo si la
       persona la pidió y todavía no decía lo mismo. La regla guarda la marca
       («tambo»), no la sucursal que dijo Wallet («TAMBO+ 0345 LARCO»). */
    if (elegido.recordar && !deLaCasa && captura.comercio && categoryRuleFor(store.getSnapshot().document, captura.comercio, "expense")?.categoryId !== elegido.categoryId) {
      store.upsertCategoryRule({ match: claveDeRegla(captura.comercio), type: "expense", categoryId: elegido.categoryId });
    }
    const anotado = deLaCasa
      ? store.addHouseholdAdvance({
        sharedProfileId: elegido.casaId!, payerProfileId: doc.profileId, movementId: id,
        amountMinor: deLaCasa.amountMinor, date: deLaCasa.date, time: deLaCasa.time, note: deLaCasa.note,
        sharedCategoryId: deLaCasa.categoryId, behavior: deLaCasa.behavior, shareMedium: elegido.mostrarMedio === true, installments: deLaCasa.installments,
        instrument: deLaCasa.paymentMethod === "credit"
          ? { method: "credit", cardId: deLaCasa.cardId!, cardCurrency: deLaCasa.cardCurrency }
          : { method: "debit", accountId: deLaCasa.accountId!, instrumentId: deLaCasa.instrumentId }
      })
      : store.addMovement(gasto, { id });
    const motivo = store.getSnapshot().notice?.message;
    const libro = store.getSnapshot().document;
    const marca = store.undoToken();
    if (cambio) store.switchProfile(perfilActivo);
    /* Nada salió del buzón todavía: si el libro lo rechaza, la fila se queda
       y se puede corregir o volver a intentar. */
    if (!anotado) return motivo ?? "No se pudo anotar.";
    recordarPago(captura, elegido.pagoKey);
    if (marca != null) this.marcas.set(captura.id, marca);
    /* Recién confirmado cuenta: el total del mes del iPhone sube ahora. */
    if (totalEncendido) void subirResumenDelMes(libro).catch(() => {});
    return null;
  }

  /** «Anotar todos»: uno tras otro, con lo elegido en cada fila. Se detiene
   *  en el primero que falla, para no seguir sin red. Devuelve cuántos
   *  quedaron anotados y el error, si hubo. */
  async anotarVarios(doc: () => ProfileDocument, lote: { captura: CapturaDelAtajo; eleccion: Eleccion }[]): Promise<{ anotados: number; error?: string }> {
    let anotados = 0;
    for (const { captura, eleccion } of lote) {
      /* Dos avisos del mismo pago llegados con minutos de diferencia: el
         primero ya está en el libro y éste se le parece. Se deja en su fila. */
      if (posibleRepetido(doc(), eleccion.monto ? { ...captura, monto: eleccion.monto } : captura, eleccion)) continue;
      const fallo = await this.anotar(doc(), captura, eleccion);
      if (fallo) return { anotados, error: fallo };
      anotados += 1;
    }
    return { anotados };
  }

  async descartar(captura: CapturaDelAtajo): Promise<string | null> {
    this.ocupar(captura.id, true);
    try {
      await account.discardCapture(captura.id);
      this.emit({ items: this.snapshot.items.filter((item) => item.id !== captura.id) });
      return null;
    } catch (causa) {
      /* Ya no estaba: para descartar, eso es lo mismo que lograrlo. */
      if ((causa as { code?: string }).code === "capture-gone") {
        this.emit({ items: this.snapshot.items.filter((item) => item.id !== captura.id) });
        return null;
      }
      return mensajeParaLaPersona(causa, "No se pudo descartar: revisa tu conexión.");
    } finally {
      this.ocupar(captura.id, false);
    }
  }
}

export const buzon = new BuzonDeAtajos();

/** Las categorías de gasto más usadas en los últimos 120 días, como las del
 *  registro rápido. */
export function categoriasFrecuentes(doc: ProfileDocument): string[] {
  const since = addMonths(todayISO(), -4);
  const counts = new Map<string, number>();
  for (const movement of doc.movements) {
    if (movement.deletedAt != null || movement.kind !== "expense" || movement.date < since || !movement.categoryId) continue;
    counts.set(movement.categoryId, (counts.get(movement.categoryId) ?? 0) + 1);
  }
  return [...counts].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

/** Olvida qué lista se subió. Al crear o apagar el enlace, la lista del
 *  servidor puede no ser la que este aparato recuerda: así la próxima visita a
 *  Inicio en el perfil personal la sube otra vez. Sin esto, activar desde el
 *  perfil de la casa dejaba el atajo con sólo «Elegir después». */
export function olvidarCategoriasSubidas(): void {
  try { localStorage.removeItem(CLAVE_CATEGORIAS); localStorage.removeItem(CLAVE_RESUMEN); } catch { /* sin almacenamiento */ }
  totalEncendido = null;
}

const CLAVE_RESUMEN = "flowtracker.buzon.resumenSubido";
/** Si el total del mes está encendido, según el servidor. Se pregunta una vez
 *  por visita: así este aparato no sube nada mientras esté apagado, aunque lo
 *  hayan encendido o apagado desde otro. */
let totalEncendido: boolean | null = null;
/** Lo dice Ajustes al encenderlo o apagarlo, sin esperar otra pregunta. */
export function recordarTotal(encendido: boolean): void {
  totalEncendido = encendido;
  try { localStorage.removeItem(CLAVE_RESUMEN); } catch { /* sin almacenamiento */ }
}

const zonaDelAparato = (): string | undefined => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
};
const monedaBase = (): string => {
  const { registry } = store.getSnapshot();
  return registry.profiles.find((p) => p.id === registry.activeProfileId)?.currency ?? "PEN";
};

/** Lo que va del mes para el total del atajo (ADR-0012, punto 13). Sólo con
 *  el total encendido, y sólo si cambió desde la última subida. */
export async function subirResumenDelMes(doc: ProfileDocument, { forzar = false } = {}): Promise<void> {
  if (!account.hasSession()) return;
  if (totalEncendido == null) {
    const estado = await account.captureKeyStatus();
    totalEncendido = Boolean(estado.active && estado.total);
  }
  if (!totalEncendido) return;
  const resumen = resumenDelMes(doc, monedaBase(), todayISO(), zonaDelAparato());
  const texto = JSON.stringify(resumen);
  let previo: string | null = null;
  try { previo = localStorage.getItem(CLAVE_RESUMEN); } catch { /* sin almacenamiento */ }
  if (!forzar && previo === texto) return;
  await account.setCaptureSummary(resumen);
  try { localStorage.setItem(CLAVE_RESUMEN, texto); } catch { /* sin almacenamiento */ }
}

/** Enciende o apaga el total desde Ajustes. Encendido sube ya lo que va del
 *  mes, para que el primer aviso no diga «abre FlowTracker». */
export async function cambiarTotalDelMes(doc: ProfileDocument, encender: boolean, personal: boolean): Promise<void> {
  const resumen = encender && personal ? resumenDelMes(doc, monedaBase(), todayISO(), zonaDelAparato()) : undefined;
  await account.setCaptureTotal(encender, resumen);
  recordarTotal(encender);
  if (resumen) { try { localStorage.setItem(CLAVE_RESUMEN, JSON.stringify(resumen)); } catch { /* sin almacenamiento */ } }
}

/** Sube al servidor la lista de un toque del atajo si cambió desde la última
 *  vez. `forzar` tras crear la clave: la lista vive junto a ella. */
export async function subirCategoriasDelAtajo(doc: ProfileDocument, { forzar = false } = {}): Promise<void> {
  if (!account.hasSession()) return;
  const lista = categoriasParaElAtajo(doc, categoriasFrecuentes(doc));
  const texto = JSON.stringify(lista);
  let previa: string | null = null;
  try { previa = localStorage.getItem(CLAVE_CATEGORIAS); } catch { /* sin almacenamiento */ }
  if (!forzar && previa === texto) return;
  await account.setCaptureCategories(lista);
  try { localStorage.setItem(CLAVE_CATEGORIAS, texto); } catch { /* sin almacenamiento */ }
}

/** El número del ícono de FlowTracker en la pantalla de inicio: cuántos
 *  gastos del iPhone esperan. iOS lo muestra en una web instalada desde la
 *  versión 16.4; donde no existe, no pasa nada. */
function ponerNumeroEnElIcono(n: number): void {
  const nav = (typeof navigator === "undefined" ? undefined : navigator) as (Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  }) | undefined;
  if (!nav?.setAppBadge || !nav.clearAppBadge) return;
  void (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => { /* sin permiso: nada */ });
}

/** Inicio: trae el buzón y mantiene al día la lista del atajo. El buzón es de
 *  la cuenta, no del perfil: se trae también desde el perfil de la casa, para
 *  poder avisar ahí que hay gastos esperando en el personal. La lista de un
 *  toque del atajo sólo se sube desde un perfil personal, porque el gasto de
 *  una tarjeta o un Yape es de alguien. */
export function useBuzonDeAtajos(doc: ProfileDocument, personal: boolean): BuzonSnapshot {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const snapshot = useSyncExternalStore(buzon.subscribe, buzon.getSnapshot, buzon.getSnapshot);
  const conCuenta = estado.phase === "ready";
  /* Sincronizar pasa por otra fase cada pocos segundos, y sin red se queda en
     ella. Lo ya traído se sigue viendo mientras haya sesión: si no, la lista
     se desmontaba y se perdía lo que la persona estaba corrigiendo. */
  const conSesion = conCuenta || account.hasSession();
  const listo = conCuenta && personal;

  useEffect(() => {
    if (!conSesion) void buzon.refresh(); // sin sesión, la vacía
  }, [conSesion]);

  useEffect(() => {
    if (!conCuenta) return;
    void buzon.refresh();
    const alVolver = () => { if (document.visibilityState === "visible") void buzon.refresh(); };
    /* Al volver la señal: lo que se mandó desde el iPhone mientras no había
       red ya está en el buzón y la app lo trae sin esperar otra visita. */
    const alConectar = () => { void buzon.refresh(); };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alConectar);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alConectar);
    };
  }, [conCuenta, estado.lastSyncedAt]);

  /* Lo que el libro ya tiene no se muestra; lo que ya no se puede deshacer se
     borra del buzón. El buzón es de la cuenta: se miran todos los perfiles del
     aparato, no sólo el abierto. Si no, el aviso de la casa contaba gastos ya
     anotados, y con dos perfiles personales el mismo gasto se ofrecía otra vez
     en el segundo. */
  const { ocultos, sobran } = useMemo(() => {
    const libros = !snapshot.items.length ? [doc] : store.getSnapshot().registry.profiles
      .map((perfil) => (perfil.id === doc.profileId ? doc : store.documentOf(perfil.id)))
      .filter((libro): libro is ProfileDocument => Boolean(libro));
    return buzon.revisar(libros, snapshot.items);
  }, [doc, snapshot.items]);
  useEffect(() => {
    if (!conCuenta) return;
    for (const id of sobran) void buzon.limpiar(id);
  }, [conCuenta, sobran]);
  const visibles = useMemo(
    () => (ocultos.size ? { ...snapshot, items: snapshot.items.filter((item) => !ocultos.has(item.id)) } : snapshot),
    [snapshot, ocultos]
  );

  const pendientes = conSesion ? visibles.items.length : 0;
  useEffect(() => { ponerNumeroEnElIcono(pendientes); }, [pendientes]);

  useEffect(() => {
    if (!listo) return;
    /* Con retardo: no compite con la carga de Inicio y junta los cambios de
       una racha de registros en una sola subida. */
    let pendiente = true;
    const subir = () => {
      if (!pendiente) return;
      pendiente = false;
      void subirCategoriasDelAtajo(doc).catch(() => {});
      void subirResumenDelMes(doc).catch(() => {});
    };
    const t = setTimeout(subir, 5_000);
    /* Si la app se cierra o pasa a segundo plano antes de los cinco segundos,
       se sube ya: un gasto anotado a mano no queda fuera del total del atajo
       hasta la próxima visita. */
    const alSalir = () => { if (document.visibilityState === "hidden") subir(); };
    window.addEventListener("pagehide", subir);
    document.addEventListener("visibilitychange", alSalir);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pagehide", subir);
      document.removeEventListener("visibilitychange", alSalir);
    };
  }, [listo, doc]);

  return conSesion ? visibles : { items: [], ocupados: snapshot.ocupados };
}
