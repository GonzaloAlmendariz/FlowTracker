/* La marca mientras llega la app. El dibujo y sus estilos viven en
   `index.html`, que los pinta antes de que cargue nada: aquí se toma ese mismo
   dibujo, en el punto exacto donde iba, para que el relevo no se note. */
import { useState, type CSSProperties } from "react";
import { FtMark } from "./Brand";

/* Se copia al cargar el módulo: al montar, React vacía `#root`. */
const enPagina = typeof document === "undefined" ? null : document.querySelector("#root > .apertura > svg");
const DIBUJO = enPagina?.outerHTML ?? null;
const empezo = typeof performance === "undefined" ? 0 : performance.now() - Number(enPagina?.querySelector(".trazo")?.getAnimations?.()[0]?.currentTime ?? 0);

export function Apertura() {
  const [ya] = useState(() => Math.round(performance.now() - empezo));
  const estilo = { "--ya": `${ya}ms` } as CSSProperties;
  return DIBUJO
    ? <div className="apertura" role="status" aria-label="Abriendo FlowTracker" style={estilo} dangerouslySetInnerHTML={{ __html: DIBUJO }} />
    : <div className="apertura" role="status" aria-label="Abriendo FlowTracker"><FtMark aria-hidden="true" /></div>;
}
