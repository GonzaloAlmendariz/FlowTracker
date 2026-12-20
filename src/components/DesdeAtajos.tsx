/* Inicio › Por revisar › «Llegó del iPhone» (ADR-0012).
 *
 * Lo que dejó un atajo del iPhone —Apple Pay, al cerrar Yape o Plin— espera
 * aquí como propuesta. La fila ya trae con qué se pagó y la categoría cuando
 * se pudo saber (lo que elegiste la última vez para esa tarjeta, la tarjeta
 * que dijo Wallet, el Yape que sale de tal cuenta, una regla que reconoce al
 * comercio); un toque en «Anotar» lo pasa al libro.
 *
 * Nada de esto mueve un saldo hasta ese toque: Wallet a veces avisa de un pago
 * que el banco rechazó, o dos veces del mismo, y «Descartar» es la salida. Si
 * el libro ya tiene un gasto igual, la fila lo dice antes de anotarlo. */

import { useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { todayISO } from "../data/dates";
import { categoryRuleFor } from "../data/selectors";
import { posibleRepetido, proponerGasto, type CapturaDelAtajo, type PropuestaDeGasto } from "../data/captures";
import { nombreDeComercio } from "../data/comercios";
import type { DisplayCategory } from "../state/display";
import { buzon, pagosRecordados, type BuzonSnapshot, type Eleccion } from "../account/buzon";
import { store } from "../state/useStore";
import { Select } from "./Select";
import { IconConfirmed } from "../visual-kit/icons";

const VISIBLES = 5;

type Opcion = { value: string; label: string; emoji?: string };

export function DesdeAtajos({ doc, categories, estado, onNotify }: {
  doc: ProfileDocument;
  categories: DisplayCategory[];
  estado: BuzonSnapshot;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  /* Lo elegido en cada fila vive aquí y no en la fila: «Anotar todos» tiene
     que anotar lo que se ve, incluido lo que la persona cambió. */
  const [cambios, setCambios] = useState<Record<string, Partial<Eleccion>>>({});
  const [errorLote, setErrorLote] = useState<string | null>(null);
  const [enLote, setEnLote] = useState(false);

  const recordados = useMemo(() => pagosRecordados(), [estado.items]);
  const filas = useMemo(() => estado.items.map((captura) => {
    const propuesta = proponerGasto(doc, captura, recordados);
    const cambio = cambios[captura.id] ?? {};
    const eleccion: Eleccion = {
      pagoKey: cambio.pagoKey ?? propuesta.pago?.key ?? "",
      categoryId: cambio.categoryId ?? propuesta.categoryId ?? "",
      recordar: cambio.recordar
    };
    const repetido = posibleRepetido(doc, captura, { pagoKey: eleccion.pagoKey });
    return { captura, propuesta, eleccion, repetido };
  }), [doc, estado.items, cambios, recordados]);

  if (!estado.items.length) return null;
  const visibles = abierto ? filas : filas.slice(0, VISIBLES);
  const categoryOptions: Opcion[] = categories.filter((c) => !c.isIncome).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }));
  const pagoOptions: Opcion[] = [
    ...doc.accounts.filter((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja").map((a) => ({ value: `acc:${a.id}`, label: `${a.name} · ${a.currency}`, emoji: a.emoji })),
    ...doc.creditCards.filter((c) => c.deletedAt == null && !c.archived).map((c) => ({ value: `card:${c.id}`, label: c.name, emoji: c.emoji }))
  ];
  /* «Anotar todos» sólo con lo que ya está completo y no se parece a algo
     anotado: lo dudoso se decide fila por fila. */
  const listas = filas.filter((f) => f.eleccion.pagoKey && f.eleccion.categoryId && !f.repetido && !estado.ocupados.has(f.captura.id));
  const cambiar = (id: string, parte: Partial<Eleccion>) => setCambios((actual) => ({ ...actual, [id]: { ...actual[id], ...parte } }));

  const anotarTodos = async () => {
    setErrorLote(null);
    setEnLote(true);
    const { anotados, error } = await buzon.anotarVarios(() => store.getSnapshot().document, listas.map(({ captura, eleccion }) => ({ captura, eleccion })));
    setEnLote(false);
    if (error) setErrorLote(anotados ? `Se anotaron ${anotados}. ${error}` : error);
    else onNotify?.(`${anotados} ${anotados === 1 ? "gasto anotado" : "gastos anotados"}.`);
  };

  return (
    <section className="paper-section por-revisar desde-atajos" aria-labelledby="desde-atajos-title" aria-busy={enLote || undefined}>
      <header className="section-heading">
        <div><span className="eyebrow">DE TUS ATAJOS</span><h2 id="desde-atajos-title">Llegó del iPhone · {estado.items.length}</h2></div>
        {listas.length > 1 && (
          <button type="button" disabled={enLote} onClick={() => void anotarTodos()}>
            {listas.length === filas.length ? "Anotar todos" : `Anotar los ${listas.length} listos`}
          </button>
        )}
      </header>
      {errorLote && <p className="form-error" role="alert">{errorLote}</p>}
      <ul className="revisar-list">
        {visibles.map(({ captura, propuesta, eleccion, repetido }) => (
          <FilaDeAtajo key={captura.id} doc={doc} captura={captura} propuesta={propuesta} eleccion={eleccion} repetido={repetido}
            categories={categories} categoryOptions={categoryOptions} pagoOptions={pagoOptions}
            ocupado={enLote || estado.ocupados.has(captura.id)} onCambio={(parte) => cambiar(captura.id, parte)} onNotify={onNotify} />
        ))}
      </ul>
      {filas.length > VISIBLES && (
        <button type="button" className="text-button revisar-more" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
          {abierto ? "Ver menos" : `Ver ${filas.length - VISIBLES} más`}
        </button>
      )}
    </section>
  );
}

function FilaDeAtajo({ doc, captura, propuesta, eleccion, repetido, categories, categoryOptions, pagoOptions, ocupado, onCambio, onNotify }: {
  doc: ProfileDocument;
  captura: CapturaDelAtajo;
  propuesta: PropuestaDeGasto;
  eleccion: Eleccion;
  repetido?: ReturnType<typeof posibleRepetido>;
  categories: DisplayCategory[];
  categoryOptions: Opcion[];
  pagoOptions: Opcion[];
  ocupado: boolean;
  onCambio: (parte: Partial<Eleccion>) => void;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const today = todayISO();
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const { pagoKey, categoryId } = eleccion;

  const category = categories.find((c) => c.id === categoryId);
  const monedaDelPago = pagoKey.startsWith("acc:")
    ? doc.accounts.find((a) => `acc:${a.id}` === pagoKey)?.currency
    : doc.creditCards.find((c) => `card:${c.id}` === pagoKey)?.currency;
  const moneda = captura.moneda ?? monedaDelPago ?? "PEN";
  const minor = parseMoneyToMinor(captura.monto, moneda);
  const monto = minor != null ? formatMoney(minor, moneda) : `${captura.moneda ?? ""} ${captura.monto}`.trim();
  const comercio = nombreDeComercio(captura.comercio);
  const titulo = comercio ?? category?.name ?? "Gasto del atajo";
  const cuando = `${propuesta.date === today ? "hoy" : dayMonthMaybeYear(propuesta.date, today)}${propuesta.time ? `, ${propuesta.time}` : ""}`;
  const via = captura.tarjeta ?? captura.medio;
  /* «Siempre así» sólo tiene sentido con un comercio y si la regla de hoy no
     dice ya esa categoría. */
  const reglaActual = captura.comercio ? categoryRuleFor(doc, captura.comercio, "expense")?.categoryId : undefined;
  const puedeRecordar = Boolean(captura.comercio && categoryId && reglaActual !== categoryId);
  /* La base de comercios sólo adivina por el nombre: se dice, para que nadie
     anote «Comer fuera» sin mirarlo. */
  const sugerida = propuesta.categoriaPorque === "comercio" && categoryId === propuesta.categoryId;
  const repetidoTexto = repetido
    ? `Ya hay un gasto igual${repetido.note ? `, «${repetido.note}»,` : ""} ${repetido.date === today ? "de hoy" : `del ${dayMonthMaybeYear(repetido.date, today)}`}. Si es el mismo, descártalo.`
    : null;

  const anotar = async () => {
    setError(null);
    if (!categoryId) { setError("Elige una categoría."); return; }
    if (!pagoKey) { setError("Elige con qué se pagó."); return; }
    const fallo = await buzon.anotar(doc, captura, { ...eleccion, recordar: puedeRecordar && eleccion.recordar });
    if (fallo) setError(fallo);
    /* Si se cambió de perfil mientras se anotaba, el gasto se escribió en el
       otro libro y el «Deshacer» de aquí ya no lo alcanza: no se ofrece. */
    else onNotify?.(`${titulo}: anotado.`, store.getSnapshot().document.profileId === doc.profileId);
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
      {repetidoTexto && <p className="desde-atajos-aviso">{repetidoTexto}</p>}
      <div className="revisar-actions">
        <Select quiet value={pagoKey} placeholder="¿Con qué se pagó?" ariaLabel={`Con qué se pagó ${titulo}`} options={pagoOptions}
          onChange={(value) => { onCambio({ pagoKey: value }); setError(null); }} />
      </div>
      {confirmando ? (
        <div className="revisar-actions">
          <span className="desde-atajos-pregunta">Se quita de la lista sin anotarse.</span>
          <button type="button" className="button-secondary" disabled={ocupado} onClick={() => void descartar()}>Sí, descartar</button>
          <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(false)}>Cancelar</button>
        </div>
      ) : (
        <div className="revisar-actions">
          <Select quiet value={categoryId} placeholder="Categoría" ariaLabel={`Categoría de ${titulo}`} options={categoryOptions}
            onChange={(value) => { onCambio({ categoryId: value }); setError(null); }} />
          <button type="button" className="button-secondary revisar-ok" disabled={ocupado} onClick={() => void anotar()}>
            <IconConfirmed size={14} aria-hidden="true" /> Anotar
          </button>
          <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(true)}>Descartar</button>
        </div>
      )}
      {sugerida && !confirmando && <p className="desde-atajos-sugerida">Categoría sugerida por el tipo de comercio. Cámbiala si no es.</p>}
      {propuesta.fijo && !confirmando && (
        <label className="checkbox desde-atajos-recordar">
          <input type="checkbox" checked={eleccion.fijo !== false} disabled={ocupado} onChange={(e) => onCambio({ fijo: e.target.checked })} />
          <span>Es mi fijo «{propuesta.fijo.label}» ({propuesta.fijo.dueOn === today ? "vence hoy" : `${propuesta.fijo.dueOn < today ? "venció" : "vence"} el ${dayMonthMaybeYear(propuesta.fijo.dueOn, today)}`})</span>
        </label>
      )}
      {puedeRecordar && !confirmando && (
        <label className="checkbox desde-atajos-recordar">
          <input type="checkbox" checked={Boolean(eleccion.recordar)} disabled={ocupado} onChange={(e) => onCambio({ recordar: e.target.checked })} />
          <span>Usar siempre {category?.name ?? "esta categoría"} para «{comercio}»</span>
        </label>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}
