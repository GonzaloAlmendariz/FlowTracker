/* Las cuentas del motor de gráficos: escalas, marcas de eje y trazos. Puro,
   sin React ni DOM, para probarlo con números. */

export interface Point { x: number; y: number }
export type Domain = [number, number];
export type Curve = "linear" | "step";

const NICE_FACTORS = [1, 2, 2.5, 5, 10];
const TARGET_INTERVALS = 4;

/** Escala limpia a los DOS lados del cero: el paso sale del lado más largo y
 *  se repite hacia el otro, para que ninguno quede sin cifras. */
export function financialAxis(values: number[]): { domain: Domain; ticks: number[] } {
  const lowerValue = Math.min(0, ...values);
  const upperValue = Math.max(0, ...values);
  const span = Math.max(upperValue, -lowerValue);
  if (span === 0) return { domain: [0, 1], ticks: [0, 1] };

  const rawStep = span / TARGET_INTERVALS;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const factor = NICE_FACTORS.find((candidate) => candidate >= normalized) ?? 10;
  const step = factor * magnitude;
  const upper = Math.ceil(upperValue / step) * step;
  /* Un negativo menor que medio paso no gana una marca propia: una devolución
     de S/ 30 bajaba el eje a −500 y se comía un quinto del gráfico en «Gasto
     por franja horaria». El borde queda en el valor crudo, sin marca. */
  const smallNegative = lowerValue < 0 && -lowerValue < step / 2;
  const lower = smallNegative ? lowerValue : Math.floor(lowerValue / step) * step;
  const first = smallNegative ? 0 : lower;
  const ticks = Array.from({ length: Math.round((upper - first) / step) + 1 }, (_, index) => Number((first + index * step).toPrecision(12)));
  return { domain: [lower, upper], ticks };
}

export const linear = (domain: Domain, range: Domain) => (value: number) =>
  domain[1] === domain[0] ? range[0] : range[0] + ((value - domain[0]) / (domain[1] - domain[0])) * (range[1] - range[0]);

export const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** Trazo de una serie. Un `null` corta la línea: un hueco se lee como hueco. */
export function segments(points: Array<Point | null>): Point[][] {
  const out: Point[][] = [];
  let open: Point[] = [];
  for (const point of points) {
    if (point) open.push(point);
    else if (open.length) { out.push(open); open = []; }
  }
  if (open.length) out.push(open);
  return out;
}

const n = (value: number) => Number(value.toFixed(2));

export function linePath(points: Point[], curve: Curve = "linear"): string {
  return points.map((point, index) => index === 0 ? `M${n(point.x)},${n(point.y)}`
    : curve === "step" ? `H${n(point.x)}V${n(point.y)}` : `L${n(point.x)},${n(point.y)}`).join("");
}

export function areaPath(points: Point[], baseline: number, curve: Curve = "linear"): string {
  if (points.length < 2) return "";
  return `${linePath(points, curve)}V${n(baseline)}H${n(points[0].x)}Z`;
}

/** Barra con las dos esquinas del extremo redondeadas; la base queda recta. */
export function barPath(x: number, width: number, from: number, to: number, radius: number): string {
  const r = Math.min(radius, width / 2, Math.abs(to - from));
  const s = to < from ? 1 : -1;
  return `M${n(x)},${n(from)}V${n(to + s * r)}Q${n(x)},${n(to)} ${n(x + r)},${n(to)}H${n(x + width - r)}Q${n(x + width)},${n(to)} ${n(x + width)},${n(to + s * r)}V${n(from)}Z`;
}

/** Qué rótulos caben sin tocarse. El paso es parejo y arranca desde el final:
 *  el último periodo es el que más importa y nunca pierde su nombre. */
export function fittingTicks(widths: number[], spacing: number, gap = 14): number[] {
  const count = widths.length;
  if (count <= 1) return widths.map((_, index) => index);
  for (let step = 1; step < count; step += 1) {
    const out: number[] = [];
    for (let index = count - 1; index >= 0; index -= step) out.unshift(index);
    // Cada par de vecinos por su propio ancho: un «Inicio» largo no espacia al resto.
    const fits = out.every((index, i) => i === 0 || (widths[index] + widths[out[i - 1]]) / 2 + gap <= step * spacing);
    if (fits) return out;
  }
  return [count - 1];
}

export const everyTicks = (count: number, step: number): number[] =>
  Array.from({ length: Math.ceil(count / step) }, (_, index) => index * step);

/** Quita los rótulos que tocarían al siguiente, contando desde el último. `at`
 *  da el centro de cada uno; los de los bordes se corren para caber en `width`. */
export function withoutOverlap(indices: number[], widths: number[], at: (index: number) => number, width: number, gap = 6): number[] {
  const out: number[] = [];
  let limit = Number.POSITIVE_INFINITY;
  for (const index of [...indices].reverse()) {
    const half = widths[index] / 2;
    const center = Math.min(Math.max(at(index), half), width - half);
    if (center + half + gap > limit) continue;
    out.unshift(index);
    limit = center - half;
  }
  return out;
}

/** «jul», «jul.» y «jul 26» nombran el mismo periodo: el año sólo aparece
 *  cuando la vista cruza dos. */
const periodKey = (label: string) => label.replace(/^([a-zé]{3,4})\.?( \d{2})?$/, "$1");

/** Cuánto se corrieron los periodos entre dos vistas: «6 meses» y «12 meses»
 *  comparten el final, así que el gráfico se desliza en vez de saltar.
 *  `null` cuando no comparten nada o el corrimiento no es parejo. */
export function periodShift(beforeLabels: string[], afterLabels: string[]): number | null {
  const before = beforeLabels.map(periodKey), after = afterLabels.map(periodKey);
  if (!before.length || !after.length) return null;
  const same = before.length === after.length && before.every((label, index) => label === after[index]);
  if (same) return 0;
  if (new Set(before).size !== before.length || new Set(after).size !== after.length) return null;
  const shared = before.flatMap((label, index) => {
    const next = after.indexOf(label);
    return next < 0 ? [] : [next - index];
  });
  if (!shared.length || shared.some((shift) => shift !== shared[0])) return null;
  return shared[0];
}
