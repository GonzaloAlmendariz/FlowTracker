/* La anatomía de la cifra protagonista (investigación 4, «Cifras, tipo y
 * datos», y referentes: Copilot, Mercury, Apple Card). El número entero es
 * lo que se lee; el símbolo y los céntimos son contexto, así que van más
 * chicos y en tinta atenuada. Recibe el texto YA formateado por la app
 * (`formatMoney`), de modo que no hay una segunda regla de redondeo: sólo
 * se parte en tres piezas para pintarlas distinto. Si el texto no tiene
 * forma de monto («Cuadra»), sale tal cual. */
const MONTO = /^([−\-+]?\s?)(S\/|US\$|USD|\$|€)?(\s?)([\d,\s ]*\d)(\.\d{1,2})?(\s?(?:PEN|USD|EUR))?$/;

export function Cifra({ texto, rueda }: { texto: string;
  /** Qué mide la cifra, si al registrar pasa del valor anterior al nuevo
   *  (lib/movimiento.ts). Si deja de medir lo mismo, cambia de golpe. */
  rueda?: string }) {
  const m = MONTO.exec(texto.trim());
  if (!m) return <>{texto}</>;
  const [, signo, simbolo, espacio, entero, decimales, codigo] = m;
  /* `data-largo`: de cien mil en adelante, para achicarla donde comparte renglón. */
  /* El texto que se lee (y que copian las pruebas y el lector de pantalla)
     es EXACTAMENTE el de entrada: sólo cambia cómo se pinta cada pieza. */
  return (
    <span className="cifra" data-largo={entero.length > 6 || undefined} data-rueda={rueda}>
      {signo && <span className="cifra-signo">{signo}</span>}
      {simbolo && <span className="cifra-simbolo">{simbolo}{espacio}</span>}
      <span className="cifra-entero">{entero}</span>
      {decimales && <span className="cifra-decimales">{decimales}</span>}
      {codigo && <span className="cifra-simbolo">{codigo}</span>}
    </span>
  );
}
