// Laboratorio de vidrio (plan 2027, fase 2a). Gonzalo elige aquí el material
// con que este aparato ve la app y lo prueba en la app real, con sus datos:
// en Prosecnur el vidrio se juzgó en un prototipo y en la app «no pegó». Nada
// de esto cambia la app de nadie más: es una preferencia del aparato.

import { useEffect, useState } from "react";
import { MATERIALS, setMaterial, setMeter, useMaterial, useMeter, type Material } from "../lib/material";

const OPCIONES: Record<Material, { title: string; detail: string }> = {
  actual: {
    title: "Papel",
    detail: "El aspecto de antes del vidrio, opaco y plano."
  },
  vidrio: {
    title: "Vidrio",
    detail: "Las barras, el menú, las hojas y el botón + son vidrio esmerilado; los paneles pierden el borde duro y se funden con un lienzo con tono."
  },
  motor: {
    title: "Vidrio con motor",
    detail: "Lo mismo, y TODOS los botones, chips, la barra de abajo y el + llevan el motor de vidrio: se hinchan al pasar, crecen al presionar, se estiran como gel si los arrastras y destellan al tocarlos. Es lo que abre la vista previa."
  }
};

function soporte() {
  const blur = typeof CSS !== "undefined" && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
  let webgl2 = false;
  try { webgl2 = Boolean(document.createElement("canvas").getContext("webgl2")); } catch { webgl2 = false; }
  return { blur, webgl2 };
}

export function VidrioLab({ theme, setTheme }: { theme: "light" | "dark"; setTheme: (value: "light" | "dark") => void }) {
  const material = useMaterial();
  const meter = useMeter();
  const [caps] = useState(soporte);
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1200px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1200px)");
    const sync = () => setWide(query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return (
    <main className="vidrio-lab">
      <header className="vidrio-lab-head">
        <span className="eyebrow">LABORATORIO · FASE 2</span>
        <h1>¿Con qué material ves FlowTracker?</h1>
        <p>Elige una opción y recorre la app con tus datos. Sólo cambia en este aparato: prueba en la Mac y en el iPhone por separado.</p>
      </header>

      <div className="vidrio-lab-options" role="radiogroup" aria-label="Material de la app">
        {MATERIALS.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={material === id} className="vidrio-lab-option" onClick={() => setMaterial(id)}>
            <span className="vidrio-lab-swatch" data-swatch={id} aria-hidden="true" />
            <strong>{OPCIONES[id].title}</strong>
            <small>{OPCIONES[id].detail}</small>
          </button>
        ))}
      </div>

      <div className="vidrio-lab-controls">
        <div className="vidrio-lab-segment" role="group" aria-label="Tema">
          <button type="button" aria-pressed={theme === "light"} onClick={() => setTheme("light")}>Claro</button>
          <button type="button" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>Oscuro</button>
        </div>
        <label className="vidrio-lab-check">
          <input type="checkbox" checked={meter} onChange={(event) => setMeter(event.target.checked)} />
          <span>Medidor de fluidez en la esquina</span>
        </label>
        <a className="button-primary vidrio-lab-go" href="#inicio">Abrir la app con «{OPCIONES[material].title}»</a>
      </div>

      <ul className="vidrio-lab-facts" aria-label="Este navegador">
        <li data-ok={caps.blur}>Desenfoque CSS: {caps.blur ? "sí" : "no, el vidrio se verá sólido"}</li>
        <li data-ok={caps.webgl2}>WebGL2 para el motor: {caps.webgl2 ? "sí" : "no, el motor se queda en CSS"}</li>
      </ul>

      <section className="vidrio-lab-look" aria-label="Qué mirar">
        <h2>Qué mirar</h2>
        <ol>
          <li>Si el vidrio se siente parte de la app o pegado encima (lo que no funcionó en Prosecnur).</li>
          <li>Si las cifras se leen igual de bien al pasar bajo las barras.</li>
          <li>Si desplazarse sigue fluido: con el medidor, 55 c/s o más y ningún cuadro de más de 34 ms.</li>
          <li>Claro y oscuro, y abrir una hoja (toca una cuenta) y el menú del avatar.</li>
        </ol>
      </section>

      {wide && (
        <section className="vidrio-lab-compare" aria-label="Las tres opciones lado a lado">
          <h2>Lado a lado, en tamaño de teléfono</h2>
          <div>
            {MATERIALS.map((id) => (
              <figure key={id}>
                <iframe title={`Inicio con ${OPCIONES[id].title}`} src={`${import.meta.env.BASE_URL === "./" ? "./index.html" : "/"}?material=${id}#inicio`} loading="lazy" />
                <figcaption>{OPCIONES[id].title}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
