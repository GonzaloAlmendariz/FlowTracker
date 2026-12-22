/* Una cantidad partida en sus partes: la barra y, debajo, cada parte con su
 * nombre y su monto. La barra es sólo dibujo; lo que se lee es la lista. */
export interface Parte { key: string; label: string; minor: number; amountLabel: string }

export function PartesBar({ partes, label }: { partes: Parte[]; label: string }) {
  const visibles = partes.filter((parte) => parte.minor > 0);
  return (
    <div className="partes">
      <div className="partes-bar" aria-hidden="true">
        {visibles.map((parte) => <span key={parte.key} data-parte={parte.key} style={{ flexGrow: parte.minor }} />)}
      </div>
      <dl className="partes-list" aria-label={label}>
        {visibles.map((parte) => (
          <div key={parte.key}>
            <dt><i data-parte={parte.key} aria-hidden="true" />{parte.label}</dt>
            <dd>{parte.amountLabel}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
