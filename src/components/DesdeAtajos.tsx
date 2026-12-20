/* Inicio › Por revisar › «Llegó de tus atajos» (ADR-0012).
 *
 * Lo que dejó un atajo del iPhone —Apple Pay, al cerrar Yape o Plin— espera
 * aquí como propuesta. La fila ya trae con qué se pagó y la categoría cuando
 * se pudo saber (la tarjeta que dijo Wallet, el Yape que sale de tal cuenta,
 * una regla que reconoce al comercio); un toque en «Anotar» lo pasa al libro.
 *
 * Nada de esto mueve un saldo hasta ese toque: Wallet a veces avisa de un pago
 * que el banco rechazó, y «Descartar» es la salida para ese caso. */

import { useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { todayISO } from "../data/dates";
import { proponerGasto, type CapturaDelAtajo } from "../data/captures";
import type { DisplayCategory } from "../state/display";
import { buzon, type BuzonSnapshot } from "../account/buzon";
import { Select } from "./Select";
import { IconConfirmed } from "../visual-kit/icons";

const VISIBLES = 5;

export function DesdeAtajos({ doc, categories, estado, onNotify }: {
  doc: ProfileDocument;
  categories: DisplayCategory[];
  estado: BuzonSnapshot;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  if (!estado.items.length) return null;
  const visibles = abierto ? estado.items : estado.items.slice(0, VISIBLES);
  const categoryOptions = categories.filter((c) => !c.isIncome).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }));
  const pagoOptions = [
    ...doc.accounts.filter((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja").map((a) => ({ value: `acc:${a.id}`, label: `${a.name} · ${a.currency}`, emoji: a.emoji })),
    ...doc.creditCards.filter((c) => c.deletedAt == null && !c.archived).map((c) => ({ value: `card:${c.id}`, label: c.name, emoji: c.emoji }))
  ];

  return (
    <section className="paper-section por-revisar desde-atajos" aria-labelledby="desde-atajos-title">
      <header className="section-heading">
        <div><span className="eyebrow">DE TUS ATAJOS</span><h2 id="desde-atajos-title">Llegó del iPhone · {estado.items.length}</h2></div>
      </header>
      <ul className="revisar-list">
        {visibles.map((captura) => (
          <FilaDeAtajo key={captura.id} doc={doc} captura={captura} categoryOptions={categoryOptions} pagoOptions={pagoOptions}
            categories={categories} ocupado={estado.ocupados.has(captura.id)} onNotify={onNotify} />
        ))}
      </ul>
      {estado.items.length > VISIBLES && (
        <button type="button" className="text-button revisar-more" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
          {abierto ? "Ver menos" : `Ver ${estado.items.length - VISIBLES} más`}
        </button>
      )}
    </section>
  );
}

function FilaDeAtajo({ doc, captura, categories, categoryOptions, pagoOptions, ocupado, onNotify }: {
  doc: ProfileDocument;
  captura: CapturaDelAtajo;
  categories: DisplayCategory[];
  categoryOptions: { value: string; label: string; emoji?: string }[];
  pagoOptions: { value: string; label: string; emoji?: string }[];
  ocupado: boolean;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const today = todayISO();
  const propuesta = useMemo(() => proponerGasto(doc, captura), [doc, captura]);
  const [pagoKey, setPagoKey] = useState(propuesta.pago?.key ?? "");
  const [categoryId, setCategoryId] = useState(propuesta.categoryId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  const category = categories.find((c) => c.id === categoryId);
  const monedaDelPago = pagoKey.startsWith("acc:")
    ? doc.accounts.find((a) => `acc:${a.id}` === pagoKey)?.currency
    : doc.creditCards.find((c) => `card:${c.id}` === pagoKey)?.currency;
  const moneda = captura.moneda ?? monedaDelPago ?? "PEN";
  const minor = parseMoneyToMinor(captura.monto, moneda);
  const monto = minor != null ? formatMoney(minor, moneda) : `${captura.moneda ?? ""} ${captura.monto}`.trim();
  const titulo = captura.comercio ?? category?.name ?? "Gasto del atajo";
  const cuando = `${propuesta.date === today ? "hoy" : dayMonthMaybeYear(propuesta.date, today)}${propuesta.time ? `, ${propuesta.time}` : ""}`;
  const via = captura.tarjeta ?? captura.medio;

  const anotar = async () => {
    setError(null);
    if (!categoryId) { setError("Elige una categoría."); return; }
    if (!pagoKey) { setError("Elige con qué se pagó."); return; }
    const fallo = await buzon.anotar(doc, captura, { pagoKey, categoryId });
    if (fallo) setError(fallo);
    else onNotify?.(`${titulo}: anotado.`, true);
  };
  const descartar = async () => {
    setError(null);
    const fallo = await buzon.descartar(captura);
    if (fallo) { setError(fallo); setConfirmando(false); }
    else onNotify?.(`${titulo}: descartado.`);
  };

  return (
    <li aria-busy={ocupado || undefined}>
      <div className="revisar-main" role="group" aria-label={`${titulo}, ${monto}`}>
        <span className="revisar-emoji" aria-hidden="true">{category?.emoji ?? "•"}</span>
        <span className="revisar-copy"><strong>{titulo}</strong><small>{cuando}{via ? ` · ${via}` : ""}</small></span>
        <b>{monto}</b>
      </div>
      <div className="revisar-actions">
        <Select quiet value={pagoKey} placeholder="¿Con qué se pagó?" ariaLabel={`Con qué se pagó ${titulo}`} options={pagoOptions}
          onChange={(value) => { setPagoKey(value); setError(null); }} />
      </div>
      {confirmando ? (
        <div className="revisar-actions">
          <span className="desde-atajos-pregunta">Se borra sin anotarse.</span>
          <button type="button" className="button-secondary" disabled={ocupado} onClick={() => void descartar()}>Sí, descartar</button>
          <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(false)}>Cancelar</button>
        </div>
      ) : (
        <div className="revisar-actions">
          <Select quiet value={categoryId} placeholder="Categoría" ariaLabel={`Categoría de ${titulo}`} options={categoryOptions}
            onChange={(value) => { setCategoryId(value); setError(null); }} />
          <button type="button" className="button-secondary revisar-ok" disabled={ocupado} onClick={() => void anotar()}>
            <IconConfirmed size={14} aria-hidden="true" /> Anotar
          </button>
          <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(true)}>Descartar</button>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}
