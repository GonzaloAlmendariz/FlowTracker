/** Marcas redondas para un eje que llega hasta `top`. */
export const ticksFor = (top: number): number[] => {
  const rough = Math.max(1, top) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((candidate) => candidate >= rough) ?? power * 10;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step);
};

/** En miles sólo desde 1,000: «750», «1.5k». */
export const tickLabel = (minor: number): string => {
  const units = minor / 100;
  return units >= 1000 ? `${(units / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k` : units.toLocaleString("es-PE", { maximumFractionDigits: 0 });
};
