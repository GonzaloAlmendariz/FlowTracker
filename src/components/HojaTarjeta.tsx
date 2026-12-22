/* Una opción de las hojas de tarjeta: una fila con su marca, qué es, una línea
 * que dice qué pasa y, si la tiene, su cifra al borde. Las filas van juntas
 * dentro de `.hoja-opciones`. Estilos en src/styles/29-deudas.css. */
export function Opcion({ on, onPick, title, hint, figure, disabled, className = "" }: {
  on: boolean;
  onPick: () => void;
  title: string;
  hint?: string;
  figure?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} className={`hoja-opcion ${on ? "is-on" : ""} ${className}`.replace(/\s+/g, " ").trim()} onClick={onPick}>
      <span className="hoja-marca" aria-hidden="true" />
      <span className="hoja-opcion-texto"><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
      {figure && <span className="hoja-opcion-cifra">{figure}</span>}
    </button>
  );
}
