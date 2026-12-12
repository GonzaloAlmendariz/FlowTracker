// El material de la app, mientras dura el laboratorio de vidrio (plan 2027,
// fase 2a). Es una preferencia DE ESTE APARATO, no del libro: no se sincroniza
// ni toca el documento, porque se prueba en la Mac y en el iPhone por separado
// y cada uno decide lo suyo.
//
//   actual  el papel de antes de la 3.0.1, para quien lo prefiera.
//   vidrio  (por defecto) vidrio en lo que flota hecho con CSS (backdrop-filter), y lo plano
//           integrado: paneles sin borde duro sobre un lienzo con tono.
//   motor   lo mismo, y además TODOS los botones cápsula con el motor WebGL de
//           bilalgursen/liquid-glass en modo `tinted` (src/vendor/liquid-glass):
//           resortes al pasar, presión, estirón de gel, destello.
//
// Se aplica como `data-material` en <html>, así que todo el CSS del vidrio
// cuelga de un solo atributo y «actual» no carga nada nuevo.

import { useSyncExternalStore } from "react";

export const MATERIALS = ["actual", "vidrio", "motor"] as const;
export type Material = (typeof MATERIALS)[number];

const KEY = "flowtracker.material";
/* La vista previa (lib/preview.ts) es para mirar lo nuevo: abre con el vidrio
   completo, motor incluido (Gonzalo pidió las animaciones de la librería).
   La app publicada abre con «vidrio» desde la 3.0.1 (Gonzalo, 2026-12-12: «Vidrio
   por defecto»); el motor sigue siendo opcional por su peso en el teléfono. */
const POR_DEFECTO: Material = import.meta.env.VITE_VISTA_PREVIA === "1" ? "motor" : "vidrio";
const listeners = new Set<() => void>();

const isMaterial = (value: unknown): value is Material => typeof value === "string" && (MATERIALS as readonly string[]).includes(value);

function read(): Material {
  try {
    const stored = globalThis.localStorage?.getItem(KEY);
    return isMaterial(stored) ? stored : POR_DEFECTO;
  } catch {
    return POR_DEFECTO;
  }
}

let current: Material = read();

function apply(material: Material) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (material === "actual") delete root.dataset.material;
  else root.dataset.material = material;
}

export function getMaterial(): Material {
  return current;
}

export function setMaterial(material: Material, { persist = true }: { persist?: boolean } = {}) {
  current = material;
  if (persist) try {
    if (material === POR_DEFECTO) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, material);
  } catch {
    /* Sin almacenamiento (modo privado) el material vale para esta visita. */
  }
  apply(material);
  for (const listener of listeners) listener();
}

/** Lee `?material=vidrio` una vez al arrancar y lo aplica SÓLO a esta visita,
 *  sin guardarlo: así el laboratorio pone tres versiones lado a lado en
 *  marcos, cada una con su material, sin pisarse la preferencia. */
export function bootMaterial() {
  try {
    const fromUrl = new URLSearchParams(globalThis.location?.search ?? "").get("material");
    if (isMaterial(fromUrl)) {
      setMaterial(fromUrl, { persist: false });
      return;
    }
  } catch {
    /* sin URL utilizable: se queda lo guardado */
  }
  apply(current);
}

export function onMaterial(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useMaterial(): Material {
  return useSyncExternalStore(onMaterial, getMaterial, () => "actual");
}

// ---- medidor de fluidez ------------------------------------------------------
// Un contador de cuadros encendido desde el laboratorio. También es de este
// aparato: el número que importa es el del iPhone de Gonzalo, no el de la Mac.

const METER_KEY = "flowtracker.medidor";
const meterListeners = new Set<() => void>();
let meterOn = (() => { try { return globalThis.localStorage?.getItem(METER_KEY) === "1"; } catch { return false; } })();

export function setMeter(on: boolean) {
  meterOn = on;
  try {
    if (on) globalThis.localStorage?.setItem(METER_KEY, "1");
    else globalThis.localStorage?.removeItem(METER_KEY);
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
  for (const listener of meterListeners) listener();
}

export function useMeter(): boolean {
  return useSyncExternalStore(
    (listener) => { meterListeners.add(listener); return () => { meterListeners.delete(listener); }; },
    () => meterOn,
    () => false
  );
}

// ---- transparencia del vidrio ----------------------------------------------
// Safari no entiende `prefers-reduced-transparency`, así que el iPhone necesita
// un interruptor propio (investigación 2, HIG): «Tintado» es el de fábrica,
// «Claro» deja ver más lo de abajo y «Sólido» apaga el vidrio. Es de este
// aparato, como el material, y se aplica como `data-transparencia` en <html>.

export const TRANSPARENCIAS = ["claro", "tintado", "solido"] as const;
export type Transparencia = (typeof TRANSPARENCIAS)[number];
const TRANSPARENCIA_KEY = "flowtracker.transparencia";
const transparenciaListeners = new Set<() => void>();
const esTransparencia = (value: unknown): value is Transparencia =>
  typeof value === "string" && (TRANSPARENCIAS as readonly string[]).includes(value);
let transparencia: Transparencia = (() => {
  try {
    const stored = globalThis.localStorage?.getItem(TRANSPARENCIA_KEY);
    return esTransparencia(stored) ? stored : "tintado";
  } catch {
    return "tintado";
  }
})();

function applyTransparencia(value: Transparencia) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (value === "tintado") delete root.dataset.transparencia;
  else root.dataset.transparencia = value;
}
applyTransparencia(transparencia);

export function getTransparencia(): Transparencia {
  return transparencia;
}

export function setTransparencia(value: Transparencia) {
  transparencia = value;
  try {
    if (value === "tintado") globalThis.localStorage?.removeItem(TRANSPARENCIA_KEY);
    else globalThis.localStorage?.setItem(TRANSPARENCIA_KEY, value);
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
  applyTransparencia(value);
  for (const listener of transparenciaListeners) listener();
}

export function useTransparencia(): Transparencia {
  return useSyncExternalStore(
    (listener) => { transparenciaListeners.add(listener); return () => { transparenciaListeners.delete(listener); }; },
    getTransparencia,
    () => "tintado"
  );
}
