/* Los dos dibujos de la entrada. No son adorno suelto: dicen lo que hace la
 * app. Uno es un ingreso que se reparte en categorías, con sus colores de
 * siempre; el otro, dos personas cuyo dinero llega a la misma casa. */
import { House } from "../vendor/lucide-react";

/* Cada cinta sale del tronco (izquierda) y termina en su sitio (derecha):
   color, alto, y dónde empieza su borde de arriba en cada extremo. */
const CINTAS = [
  { color: "var(--color-data-housing)", alto: 52, desde: 124, hasta: 34 },
  { color: "var(--color-data-food)", alto: 40, desde: 176, hasta: 118 },
  { color: "var(--color-data-transport)", alto: 26, desde: 216, hasta: 190 },
  { color: "var(--color-data-leisure)", alto: 20, desde: 242, hasta: 250 },
  { color: "var(--color-data-income)", alto: 34, desde: 262, hasta: 304 }
] as const;

const cinta = ({ alto, desde, hasta }: (typeof CINTAS)[number]) =>
  `M0 ${desde} C210 ${desde} 240 ${hasta} 480 ${hasta} V${hasta + alto} C240 ${hasta + alto} 210 ${desde + alto} 0 ${desde + alto} Z`;

export function ArteReparto() {
  return (
    <svg className="entrada-reparto" viewBox="0 0 480 372" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        {CINTAS.map((c, i) => (
          <linearGradient key={i} id={`entrada-cinta-${i}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--color-data-income)" />
            <stop offset=".3" stopColor="var(--color-data-income)" />
            <stop offset=".82" stopColor={c.color} />
          </linearGradient>
        ))}
      </defs>
      {CINTAS.map((c, i) => <path key={i} d={cinta(c)} fill={`url(#entrada-cinta-${i})`} />)}
    </svg>
  );
}

const inicial = (nombre?: string | null) => (nombre?.trim()[0] ?? "").toLocaleUpperCase("es-PE");

/** Quien invita, tú y la casa que los une. */
export function ArteUnion({ de }: { de?: string | null }) {
  return (
    <div className="entrada-union" aria-hidden="true">
      <svg viewBox="0 0 240 112" focusable="false">
        <path className="entrada-union-suya" d="M28 28 C28 84 60 84 120 84" />
        <path className="entrada-union-tuya" d="M212 28 C212 84 180 84 120 84" />
      </svg>
      <span className="entrada-union-suya">{inicial(de) || "?"}</span>
      <span className="entrada-union-tuya">Tú</span>
      <span className="entrada-union-casa"><House size={26} strokeWidth={1.8} /></span>
    </div>
  );
}
