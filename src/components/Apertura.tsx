/* La marca mientras llega la app. Es el mismo dibujo que `index.html` pinta
   antes de que cargue nada (sus estilos viven ahí): al tomar el relevo no
   parpadea, porque aquí entra ya visible. */
import { FtMark } from "./Brand";

export function Apertura() {
  return <div className="apertura is-seguida" role="status" aria-label="Abriendo FlowTracker"><FtMark aria-hidden="true" /></div>;
}
