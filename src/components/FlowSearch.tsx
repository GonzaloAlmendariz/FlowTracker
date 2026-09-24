import { IconClose, IconSearch } from "../visual-kit/icons";

interface FlowSearchProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  resultText: string;
  summaryId?: string;
  label?: string;
  placeholder?: string;
}

export function FlowSearch({
  id,
  value,
  onChange,
  resultText,
  summaryId: summaryIdProp,
  label = "Buscar en los gastos del mes",
  /* Corto a propósito: a 16 px (el mínimo para que iOS no amplíe) el texto
     largo se cortaba en la píldora. La etiqueta accesible dice el resto. */
  placeholder = "Buscar por nombre o categoría"
}: FlowSearchProps) {
  const summaryId = summaryIdProp ?? `${id}-summary`;

  return (
    <div className="flow-searchbar" role="search">
      <IconSearch aria-hidden="true" />
      <label className="sr-only" htmlFor={id}>{label}</label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        aria-describedby={summaryId}
      />
      <span id={summaryId} className="flow-search-summary" aria-live="polite">
        {resultText}
      </span>
      {value && (
        <button type="button" className="row-action" onClick={() => onChange("")} aria-label="Limpiar búsqueda">
          <IconClose />
        </button>
      )}
    </div>
  );
}
