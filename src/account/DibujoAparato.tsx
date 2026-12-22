/* Los aparatos, dibujados con las medidas de cada uno: un teléfono, una
 * tableta, una laptop o un monitor, con la app abierta dentro. En la lista van
 * chicos y sin detalle; en la ficha, grandes. */
export type TipoAparato = "telefono" | "tableta" | "laptop" | "monitor" | "otro";

/** La app en la pantalla: una cifra, la barra de categorías y unas filas. */
function Pantalla({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const m = w * 0.1;
  const ancho = w - m * 2;
  const alto = Math.min(h, w * 1.1);
  const filas = h > w ? 5 : 2;
  const desde = y + alto * 0.52;
  const paso = (y + h - desde - m) / filas;
  return (
    <g>
      <rect className="ap-tinta" x={x + m} y={y + alto * 0.13} width={ancho * 0.26} height={alto * 0.045} rx={alto * 0.022} opacity=".35" />
      <rect className="ap-tinta" x={x + m} y={y + alto * 0.21} width={ancho * 0.5} height={alto * 0.09} rx={alto * 0.03} opacity=".85" />
      {[["food", 0, 0.4], ["housing", 0.42, 0.25], ["leisure", 0.69, 0.17], ["transport", 0.88, 0.12]].map(([rol, a, b]) => (
        <rect key={rol} x={x + m + ancho * (a as number)} y={y + alto * 0.38} width={ancho * (b as number)} height={alto * 0.06} rx={alto * 0.02} fill={`var(--cat-${rol})`} />
      ))}
      {Array.from({ length: filas }, (_, i) => (
        <g key={i} opacity=".3">
          <circle className="ap-tinta" cx={x + m + paso * 0.24} cy={desde + paso * (i + 0.5)} r={paso * 0.2} />
          <rect className="ap-tinta" x={x + m + paso * 0.66} y={desde + paso * (i + 0.42)} width={ancho * (0.34 - i * 0.03)} height={paso * 0.16} rx={paso * 0.08} />
          <rect className="ap-tinta" x={x + w - m - ancho * 0.16} y={desde + paso * (i + 0.42)} width={ancho * 0.16} height={paso * 0.16} rx={paso * 0.08} />
        </g>
      ))}
    </g>
  );
}

export function DibujoAparato({ tipo, grande = false }: { tipo: TipoAparato; grande?: boolean }) {
  /* Todos en el mismo lienzo de 120 × 96: así la lista queda pareja. */
  return (
    <svg className={`dibujo-aparato ${grande ? "is-grande" : ""}`.trim()} viewBox="0 0 120 96" aria-hidden="true" focusable="false">
      {tipo === "telefono" && (
        <>
          <rect className="ap-cuerpo" x="38" y="4" width="44" height="88" rx="10" />
          <rect className="ap-pantalla" x="41" y="7" width="38" height="82" rx="7.4" />
          {grande && <Pantalla x={41} y={11} w={38} h={76} />}
          <rect className="ap-cuerpo" x="54" y="10" width="12" height="3.6" rx="1.8" />
        </>
      )}
      {tipo === "tableta" && (
        <>
          <rect className="ap-cuerpo" x="27" y="4" width="66" height="88" rx="8" />
          <rect className="ap-pantalla" x="31.5" y="8.5" width="57" height="79" rx="4" />
          {grande && <Pantalla x={31.5} y={8.5} w={57} h={79} />}
        </>
      )}
      {tipo === "laptop" && (
        <>
          <rect className="ap-cuerpo" x="17" y="14" width="86" height="60" rx="6" />
          <rect className="ap-pantalla" x="20.5" y="17.5" width="79" height="53" rx="3" />
          {grande && <Pantalla x={20.5} y={17.5} w={79} h={53} />}
          <path className="ap-base" d="M5 74h110v2.5a5.5 5.5 0 0 1-5.5 5.5h-99A5.5 5.5 0 0 1 5 76.5Z" />
          <path className="ap-cuerpo" d="M49 74h22a3 3 0 0 1-3 3H52a3 3 0 0 1-3-3Z" />
        </>
      )}
      {tipo === "monitor" && (
        <>
          <path className="ap-base" d="M51 70h18l2.5 16h-23Z" />
          <rect className="ap-base" x="40" y="85" width="40" height="4" rx="2" />
          <rect className="ap-cuerpo" x="8" y="7" width="104" height="66" rx="6" />
          <rect className="ap-pantalla" x="11.5" y="10.5" width="97" height="59" rx="3" />
          {grande && <Pantalla x={11.5} y={10.5} w={97} h={59} />}
        </>
      )}
      {tipo === "otro" && (
        <>
          <rect className="ap-vacio" x="13" y="16" width="70" height="50" rx="6" />
          <path className="ap-vacio" d="M36 80h26M49 66v14" />
          <rect className="ap-vacio is-lleno" x="74" y="34" width="32" height="54" rx="7" />
          <path className="ap-vacio" d="M86 79h8" />
        </>
      )}
    </svg>
  );
}
