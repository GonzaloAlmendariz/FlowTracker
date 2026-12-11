// Medidor de fluidez del laboratorio de vidrio: cuadros por segundo del último
// segundo y el cuadro más lento. Se enciende desde #lab/vidrio y se queda en
// la esquina mientras se recorre la app, para medir el vidrio donde se usa.
//
// El cuadro más lento importa más que el promedio: un salto de 80 ms al
// desplazarse se nota aunque el promedio diga 58.

import { useEffect, useState } from "react";
import { useMaterial, useMeter, setMeter } from "../lib/material";

const NOMBRE = { actual: "Actual", vidrio: "Vidrio", motor: "Vidrio + motor" } as const;

export function FluidezMeter() {
  const on = useMeter();
  const material = useMaterial();
  const [reading, setReading] = useState<{ fps: number; worst: number } | null>(null);
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    let last = performance.now();
    let windowStart = last;
    let frames = 0;
    let worst = 0;
    const tick = (now: number) => {
      const delta = now - last;
      last = now;
      frames += 1;
      worst = Math.max(worst, delta);
      if (now - windowStart >= 1000) {
        setReading({ fps: Math.round((frames * 1000) / (now - windowStart)), worst: Math.round(worst) });
        windowStart = now;
        frames = 0;
        worst = 0;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on]);
  if (!on) return null;
  const tone = !reading ? "" : reading.fps >= 55 && reading.worst < 34 ? "good" : reading.fps >= 40 ? "fair" : "bad";
  return (
    <div className="fluidez-meter" data-tone={tone} role="status" aria-live="off">
      <span>{NOMBRE[material]}</span>
      <strong>{reading ? `${reading.fps} c/s` : "…"}</strong>
      <small>{reading ? `peor ${reading.worst} ms` : "midiendo"}</small>
      <button type="button" onClick={() => setMeter(false)} aria-label="Apagar el medidor">×</button>
    </div>
  );
}
