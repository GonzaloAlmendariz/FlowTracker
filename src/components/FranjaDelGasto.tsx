import { useEffect, useId, useState } from "react";
import type { Franja } from "../data/franja";
import { formatMoney } from "../data/money";
import { todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import { ToqueIPhone } from "./ProductPrimitives";

/** Cómo queda una cifra si se guarda el gasto. */
export interface CifraDespues { key: string; label: string; leftMinor: number; totalMinor: number }

/** Lo que la persona alcanza a leer antes de que cuente como visto. */
const VISTA_MS = 400;

/* La franja sobre «Guardar gasto» (INT-14). Mide lo mismo diga lo que diga y
 * nunca impide guardar; sólo «Ver» la abre, porque lo pide la persona. */
export function FranjaDelGasto({ franja, cifras, currency, fijoEncendido, onFijo, onFijoVisto, onOtroGasto, onUsarMonto }: {
  franja: Franja | null;
  cifras: CifraDespues[];
  currency: string;
  fijoEncendido: boolean;
  onFijo: (encendido: boolean) => void;
  /** El pago fijo estuvo a la vista: recién entonces se enlaza al guardar. */
  onFijoVisto: (ruleId: string) => void;
  onOtroGasto: (id: string) => void;
  onUsarMonto: (minor: number) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const detalleId = useId();
  const repetidoId = franja?.tipo === "repetido" ? franja.id : undefined;
  const ruleId = franja?.tipo === "fijo" ? franja.ruleId : undefined;
  useEffect(() => setAbierta(false), [repetidoId]);
  useEffect(() => {
    if (!ruleId) return;
    const visto = window.setTimeout(() => onFijoVisto(ruleId), VISTA_MS);
    return () => window.clearTimeout(visto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleId]);

  const m = (minor: number) => formatMoney(minor, currency);
  if (!franja && !cifras.length) return null;

  if (franja?.tipo === "repetido") {
    const cuando = `${franja.date === todayISO() ? "Hoy" : dayMonthLabel(franja.date)}${franja.time ? `, ${franja.time}` : ""}`;
    return (
      <section className="franja" aria-live="polite" aria-label="Posible repetido">
        <div className="franja-linea">
          <p className="franja-texto"><b>Posible repetido</b><small>Registrado desde el iPhone</small></p>
          <button type="button" className="button-secondary" aria-expanded={abierta} aria-controls={detalleId} onClick={() => setAbierta((actual) => !actual)}>{abierta ? "Ocultar" : "Ver"}</button>
        </div>
        {abierta && (
          <div className="franja-detalle" id={detalleId}>
            <p className="franja-texto"><b>{franja.label}</b><small>{cuando}{franja.paidWith ? `, ${franja.paidWith}` : ""}</small></p>
            <b className="franja-monto">{m(franja.amountMinor)}</b>
            <button type="button" className="button-secondary" onClick={() => onOtroGasto(franja.id)}>Es otro gasto</button>
          </div>
        )}
      </section>
    );
  }
  if (franja?.tipo === "fijo") return (
    <section className="franja" aria-live="polite" aria-label="Pago fijo">
      <button type="button" role="switch" className="franja-linea" aria-checked={fijoEncendido} onClick={() => onFijo(!fijoEncendido)}>
        <span className="franja-texto"><b>Pago fijo: {franja.label}</b><small>Previsto {m(franja.previstoMinor)}, {dayMonthLabel(franja.dueOn)}</small></span>
        <span className={`toggle ${fijoEncendido ? "on" : ""}`.trim()} aria-hidden="true"><span /></span>
        <ToqueIPhone />
      </button>
    </section>
  );
  if (franja?.tipo === "monto") return (
    <section className="franja" aria-live="polite" aria-label="Monto inusual">
      <div className="franja-linea">
        <p className="franja-texto"><b>Monto inusual</b><small>De {m(franja.desdeMinor)} a {m(franja.hastaMinor)}</small></p>
        {franja.sugeridoMinor != null && <button type="button" className="button-secondary" onClick={() => onUsarMonto(franja.sugeridoMinor!)}>Usar {m(franja.sugeridoMinor)}</button>}
      </div>
    </section>
  );
  return (
    <section className="franja" aria-live="polite" aria-label="Saldo después del gasto">
      <dl className="franja-linea franja-cifras">
        {cifras.map((cifra) => (
          <div key={cifra.key} className={cifra.leftMinor < 0 ? "is-over" : undefined}>
            <dt>{cifra.label}, después</dt>
            <dd><b>{cifra.leftMinor < 0 ? `Exceso ${m(-cifra.leftMinor)}` : m(cifra.leftMinor)}</b>{cifras.length === 1 && cifra.leftMinor >= 0 && <small>de {m(cifra.totalMinor)}</small>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
