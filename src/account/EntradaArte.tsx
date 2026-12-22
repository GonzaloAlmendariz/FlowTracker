/* Los dos dibujos de la entrada. Dicen lo que hace la app, en el idioma de su
 * logo: un trazo y un punto.
 *
 * FlowTracker, el flujo y su seguimiento (Gonzalo, 2026-12-22): el dinero llega
 * enredado, pasa por el punto y sale en orden, día por día, lo que entra hacia
 * arriba y lo que sale hacia abajo. Nada de cintas que se abren en ramas: ése
 * es el dibujo de otra app. */
import type { CSSProperties } from "react";
import { House } from "../vendor/lucide-react";

/* Los días después del punto: positivo entra, negativo sale. */
const DIAS = [92, -30, -54, -18, 40, -42, -70, -24, -36, 26, -48, -20, -62, -28, 74, -34, -22, -52, -16, -40] as const;

export function ArteFlujo() {
  return (
    <svg className="entrada-flujo" viewBox="0 0 480 236" fill="none" aria-hidden="true" focusable="false">
      <defs>
        {/* El aire alrededor del punto se recorta, no se pinta: el fondo cambia. */}
        <mask id="entrada-aire" maskUnits="userSpaceOnUse" x="-400" y="-60" width="2000" height="360">
          <rect x="-400" y="-60" width="2000" height="360" fill="white" />
          <circle cx="244" cy="128" r="27" fill="black" />
        </mask>
      </defs>
      <g mask="url(#entrada-aire)">
        <path className="entrada-flujo-suelto" pathLength="1" d="M-340 178 C-180 150 -40 206 24 128 C52 90 74 48 108 48 C168 48 172 202 112 202 C62 202 66 106 128 106 C176 106 190 128 244 128" />
        <path className="entrada-flujo-dias" d="M244 128 H1200" />
      </g>
      {DIAS.map((alto, i) => (
        <path key={i} className={alto > 0 ? "es-entra" : "es-sale"} style={{ "--dia": i } as CSSProperties}
          d={`M${290 + i * 22} ${alto > 0 ? 109 : 147} v${-alto}`} />
      ))}
      <circle className="entrada-flujo-punto" cx="244" cy="128" r="17" />
    </svg>
  );
}

const inicial = (nombre?: string | null) => (nombre?.trim()[0] ?? "").toLocaleUpperCase("es-PE");

/** Quien invita, tú y la casa que los une. */
export function ArteUnion({ de, esperando = false }: { de?: string | null; /** Todavía no se sabe quién invita. */ esperando?: boolean }) {
  return (
    <div className={`entrada-union${esperando ? " es-espera" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 240 112" focusable="false">
        <path className="entrada-union-suya" pathLength="1" d="M28 28 C28 84 60 84 120 84" />
        <path className="entrada-union-tuya" pathLength="1" d="M212 28 C212 84 180 84 120 84" />
      </svg>
      <span className="entrada-union-suya">{inicial(de)}</span>
      <span className="entrada-union-tuya">Tú</span>
      <span className="entrada-union-casa"><House size={26} strokeWidth={1.8} /></span>
    </div>
  );
}
