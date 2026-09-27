/* Que un dato no pueda apagar la aplicación.
 *
 * React desmonta el árbol entero cuando un render lanza, así que un solo
 * registro a medio escribir dejaba las doce rutas en blanco —no la pantalla
 * que lo mostraba: TODAS— sin más salida que borrar el almacenamiento del
 * navegador. Medido el 2026-09-20 con una meta sin moneda y con un movimiento
 * sin fecha: `Intl.NumberFormat` y `Intl.DateTimeFormat` lanzan y se lo llevan
 * todo por delante.
 *
 * Endurecer cada formateador uno a uno cierra los casos conocidos. Esto cierra
 * los que no conocemos, que en un teléfono ajeno y con datos reales son los
 * que van a pasar. Y hace lo único que importa cuando ya ha pasado: deja bajar
 * el respaldo ANTES de tocar nada, porque la reparación más brusca borra
 * meses de registros.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** «ruta»: el fallo se queda en esa pantalla y la navegación sigue viva (U6).
   *  Sin él, cubre la app entera: es el último recurso de main.tsx. */
  alcance?: "app" | "ruta";
}
interface State { error?: Error }

/** El respaldo se arma leyendo el almacenamiento en crudo, sin pasar por el
 *  store ni por el modelo: aquí ya sabemos que algo de eso no se pudo leer. */
function descargarRespaldo(): void {
  const datos: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const clave = localStorage.key(i);
    if (clave?.startsWith("flowtracker.")) datos[clave] = localStorage.getItem(clave) ?? "";
  }
  const contenido = JSON.stringify({ schema: "flowtracker.local-storage-dump", exportedAt: new Date().toISOString(), datos }, null, 2);
  const url = URL.createObjectURL(new Blob([`${contenido}\n`], { type: "application/json" }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = "flowtracker-respaldo-de-emergencia.json";
  enlace.click();
  URL.revokeObjectURL(url);
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Sólo a la consola: nada de esto sale del aparato (ADR-0002, privacidad).
    console.error("FlowTracker no pudo dibujar la pantalla:", error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.alcance === "ruta") return (
      <section className="route-crash" role="alert">
        <h2>Esta sección no se pudo dibujar</h2>
        <p>
          Tus datos siguen guardados en este aparato y el resto de la app funciona: puedes ir a
          otra sección desde el menú. Algo de lo que hay aquí no se pudo leer.
        </p>
        <p className="crash-detail"><code>{error.message}</code></p>
        <div className="crash-actions">
          {/* Primero el respaldo, siempre: lo demás puede borrar meses de registros. */}
          <button type="button" className="button-primary" onClick={descargarRespaldo}>
            Descargar respaldo
          </button>
          <button type="button" className="button-secondary" onClick={() => this.setState({ error: undefined })}>
            Volver a intentar
          </button>
        </div>
      </section>
    );

    return (
      <div className="crash-screen" role="alert">
        <div className="crash-card">
          <h1>No se pudo dibujar la pantalla</h1>
          <p>
            Tus datos siguen guardados en este aparato. Algo de lo que hay en ellos no se pudo
            leer, y por eso la pantalla quedó en blanco.
          </p>
          <p className="crash-detail"><code>{error.message}</code></p>
          <div className="crash-actions">
            {/* Primero el respaldo, siempre: lo demás puede borrar meses de registros. */}
            <button type="button" className="button-primary" onClick={descargarRespaldo}>
              Descargar respaldo
            </button>
            <button type="button" className="button-secondary" onClick={() => location.reload()}>
              Volver a intentar
            </button>
          </div>
          <p className="crash-foot">
            Si vuelve a pasar, envía el respaldo descargado junto con el mensaje de arriba.
          </p>
        </div>
      </div>
    );
  }
}
