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
import { armarArchivoDeEmergencia } from "../data/emergencyBackup";
import { apartarDanados, contarDanados } from "../data/damagedRecords";
import { descargarArchivo } from "../lib/download";

interface Props {
  children: ReactNode;
  /** «ruta»: el fallo se queda en esa pantalla y la navegación sigue viva (U6).
   *  Sin él, cubre la app entera: es el último recurso de main.tsx. */
  alcance?: "app" | "ruta";
}
interface State { error?: Error; danados?: number; sinEspacio?: boolean }

/** El respaldo se arma leyendo el almacenamiento en crudo, sin pasar por el
 *  store: aquí ya sabemos que algo no se pudo leer. Qué entra —sólo los
 *  perfiles, nunca la sesión— lo decide `data/emergencyBackup.ts`. */
function descargarRespaldo(): void {
  descargarArchivo(`${JSON.stringify(armarArchivoDeEmergencia(localStorage), null, 2)}\n`, "flowtracker-respaldo-de-emergencia.json", "application/json");
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error, danados: contarDanados(localStorage), sinEspacio: false };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Sólo a la consola: nada de esto sale del aparato (ADR-0002, privacidad).
    console.error("FlowTracker no pudo dibujar la pantalla:", error, info.componentStack);
    /* Si falla antes de que la app ponga el tema, esta pantalla sale en claro
       aunque el aparato esté en oscuro. */
    const raiz = document.documentElement;
    if (!raiz.dataset.theme) raiz.dataset.theme = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  private abrirSinDanados = (): void => {
    if (apartarDanados(localStorage)) location.reload();
    else this.setState({ sinEspacio: true });
  };

  private estadoDeLosDatos(normal: string): string {
    const { danados = 0, sinEspacio } = this.state;
    if (sinEspacio) return "No hay espacio en este aparato para guardar la copia. No se modificó nada. Descarga el respaldo.";
    if (!danados) return normal;
    return `${danados === 1 ? "Un registro está dañado." : `${danados} registros están dañados.`} Los demás siguen guardados en este aparato.`;
  }

  /* Con registros dañados, abrir sin ellos es la salida; no borra nada. Sin
     ninguno, lo primero es el respaldo: lo demás puede borrar meses de registros. */
  private acciones(reintentar: () => void): ReactNode {
    const { danados = 0, sinEspacio } = this.state;
    const salida = danados > 0 && !sinEspacio;
    return (
      <div className="crash-actions">
        {salida && <button type="button" className="button-primary" onClick={this.abrirSinDanados}>{danados === 1 ? "Abrir sin ese registro" : "Abrir sin esos registros"}</button>}
        <button type="button" className={salida ? "button-secondary" : "button-primary"} onClick={descargarRespaldo}>Descargar respaldo</button>
        <button type="button" className="button-secondary" onClick={reintentar}>Reintentar</button>
      </div>
    );
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    const danados = this.state.danados ?? 0;
    const copia = danados === 1 ? "El registro dañado queda en una copia aparte, en este aparato." : "Los registros dañados quedan en una copia aparte, en este aparato.";
    const detalle = <details className="crash-detail"><summary>Detalle técnico</summary><code>{error.message}</code></details>;

    if (this.props.alcance === "ruta") return (
      <section className="route-crash" role="alert">
        <h2>No se pudo mostrar esta sección</h2>
        <p>{this.estadoDeLosDatos("Tus datos siguen guardados en este aparato. Las demás secciones funcionan.")}</p>
        {this.acciones(() => this.setState({ error: undefined }))}
        {danados > 0 && <p className="crash-foot">{copia}</p>}
        {detalle}
      </section>
    );

    return (
      <div className="crash-screen" role="alert">
        <div className="crash-card">
          <h1>No se pudo mostrar la pantalla</h1>
          <p>{this.estadoDeLosDatos("Tus datos siguen guardados en este aparato.")}</p>
          {this.acciones(() => location.reload())}
          <p className="crash-foot">{danados > 0 ? copia : "El respaldo incluye todos tus movimientos. Se restaura en Ajustes, en Respaldo."}</p>
          {detalle}
        </div>
      </div>
    );
  }
}
