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
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { todayISO } from "../data/dates";
import { categoryRuleFor } from "../data/selectors";
import { posibleRepetido, proponerGasto, seBorraPronto, type CapturaDelAtajo, type PropuestaDeGasto } from "../data/captures";
import { nombreDeComercio } from "../data/comercios";
import type { DisplayCategory } from "../state/display";
import { buzon, CUOTAS_POSIBLES, pagosRecordados, type BuzonSnapshot, type Eleccion } from "../account/buzon";
import { store } from "../state/useStore";
import { Select } from "./Select";
import { IconConfirmed, IconEdit, IconOtherCategory } from "../visual-kit/icons";
import { Toggle } from "./ProductPrimitives";

const VISIBLES = 5;
const MONEDA_EN_PALABRAS: Record<string, string> = { PEN: "soles", USD: "dólares", EUR: "euros" };
const OPCIONES_DE_CUOTAS = [{ value: "1", label: "Sin cuotas" }, ...CUOTAS_POSIBLES.map((n) => ({ value: String(n), label: `${n} cuotas` }))];

type Opcion = { value: string; label: string; emoji?: string };

export function DesdeAtajos({ doc, categories, estado, onNotify, abiertas = false }: {
  doc: ProfileDocument;
  categories: DisplayCategory[];
  estado: BuzonSnapshot;
  onNotify?: (message: string, undoable?: boolean) => void;
  /** Dibujar las filas con sus campos abiertos (pruebas y vista previa). */
  abiertas?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  /* Lo elegido en cada fila vive aquí y no en la fila: «Anotar todos» tiene
     que anotar lo que se ve, incluido lo que la persona cambió. */
  const [cambios, setCambios] = useState<Record<string, Partial<Eleccion>>>({});
  const [errorLote, setErrorLote] = useState<string | null>(null);
  const [enLote, setEnLote] = useState(false);

  const recordados = useMemo(() => pagosRecordados(), [estado.items]);
  const filas = useMemo(() => estado.items.map((captura) => {
    const cambio = cambios[captura.id] ?? {};
    /* Con el monto corregido se busca otra vez el fijo y el repetido: el
       reconocimiento de texto pudo leer 25 donde decía 2.50. */
    const efectiva = cambio.monto ? { ...captura, monto: cambio.monto } : captura;
    const propuesta = proponerGasto(doc, efectiva, recordados);
    const eleccion: Eleccion = {
      pagoKey: cambio.pagoKey ?? propuesta.pago?.key ?? "",
      categoryId: cambio.categoryId ?? propuesta.categoryId ?? "",
      recordar: cambio.recordar,
      fijo: cambio.fijo,
      monto: cambio.monto,
      cuotas: cambio.cuotas
    };
    const repetido = posibleRepetido(doc, efectiva, { pagoKey: eleccion.pagoKey });
    return { captura, propuesta, eleccion, repetido };
  }), [doc, estado.items, cambios, recordados]);

  if (!estado.items.length) return null;
  const visibles = abierto ? filas : filas.slice(0, VISIBLES);
  const categoryOptions: Opcion[] = categories.filter((c) => !c.isIncome).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }));
  const cuentasVivas = doc.accounts.filter((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja");
  /* La moneda en el nombre sólo si hay cuentas en más de una: si no, sobra y
     corta el nombre en el teléfono. */
  const variasMonedas = new Set(cuentasVivas.map((a) => a.currency)).size > 1;
  const pagoOptions: Opcion[] = [
    ...cuentasVivas.map((a) => ({ value: `acc:${a.id}`, label: variasMonedas ? `${a.name} (${MONEDA_EN_PALABRAS[a.currency] ?? a.currency})` : a.name, emoji: a.emoji })),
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
        {/* La cuenta va en la misma pastilla que «Por resolver», no tras un punto medio (guía, sección 8). */}
        <div><span className="eyebrow">DE TUS ATAJOS</span><h2 id="desde-atajos-title">Llegó del iPhone <span className="por-resolver-count" aria-label={`${estado.items.length} ${estado.items.length === 1 ? "gasto" : "gastos"}`}>{estado.items.length}</span></h2></div>
      </header>
      {errorLote && <p className="form-error" role="alert">{errorLote}</p>}
      <ul className="revisar-list">
        {visibles.map(({ captura, propuesta, eleccion, repetido }) => (
          <FilaDeAtajo key={captura.id} doc={doc} captura={captura} propuesta={propuesta} eleccion={eleccion} repetido={repetido}
            categories={categories} categoryOptions={categoryOptions} pagoOptions={pagoOptions}
            ocupado={enLote || estado.ocupados.has(captura.id)} onCambio={(parte) => cambiar(captura.id, parte)} onNotify={onNotify} abiertaAlEmpezar={abiertas} />
        ))}
      </ul>
      {/* «Anotar todos» como botón del kit al pie, no como texto en la cabecera. */}
      {listas.length > 1 && (
        <button type="button" className="button-secondary desde-atajos-todos" disabled={enLote} onClick={() => void anotarTodos()}>
          {listas.length === filas.length ? "Anotar todos" : `Anotar los ${listas.length} listos`}
        </button>
      )}
      {filas.length > VISIBLES && (
        <button type="button" className="button-secondary revisar-more" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
          {abierto ? "Ver menos" : `Ver ${filas.length - VISIBLES} más`}
        </button>
      )}
    </section>
  );
}

/** De dónde llegó, en una palabra o dos: la tarjeta o cuenta ya se ve en el
 *  menú de abajo, así que no se repite aquí. */
function origenDe(captura: CapturaDelAtajo): string {
  if (captura.tarjeta) return "Apple Pay";
  if (captura.operacion) return `Constancia de ${captura.medio ?? "pago"}`;
  if (captura.medio) return captura.medio;
  return "Gasto rápido";
}

function FilaDeAtajo({ doc, captura, propuesta, eleccion, repetido, categories, categoryOptions, pagoOptions, ocupado, onCambio, onNotify, abiertaAlEmpezar = false }: {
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
  abiertaAlEmpezar?: boolean;
}) {
  const today = todayISO();
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [montoEscrito, setMontoEscrito] = useState("");
  const { pagoKey, categoryId } = eleccion;
  const conTarjeta = pagoKey.startsWith("card:");
  /* Corta: con qué se pagó y la categoría ya están, nada pide mirarlo de
     cerca y la persona no abrió los campos. */
  const [abierta, setAbierta] = useState(abiertaAlEmpezar);
  const corta = !abierta && Boolean(pagoKey && categoryId) && !repetido;
  const nombreDelPago = pagoOptions.find((o) => o.value === pagoKey)?.label;

  const category = categories.find((c) => c.id === categoryId);
  const monedaDelPago = pagoKey.startsWith("acc:")
    ? doc.accounts.find((a) => `acc:${a.id}` === pagoKey)?.currency
    : doc.creditCards.find((c) => `card:${c.id}` === pagoKey)?.currency;
  const moneda = captura.moneda ?? monedaDelPago ?? "PEN";
  const montoActual = eleccion.monto ?? captura.monto;
  const minor = parseMoneyToMinor(montoActual, moneda);
  const monto = minor != null ? formatMoney(minor, moneda) : `${captura.moneda ?? ""} ${montoActual}`.trim();
  const comercio = nombreDeComercio(captura.comercio);
  const titulo = comercio ?? category?.name ?? "Gasto del atajo";
  /* Hoy basta la hora; otro día, la fecha y la hora. */
  const cuando = propuesta.date === today ? (propuesta.time ?? "hoy") : `${dayMonthMaybeYear(propuesta.date, today)}${propuesta.time ? ` ${propuesta.time}` : ""}`;
  const resumen = [nombreDelPago, category?.name, (eleccion.cuotas ?? 1) > 1 ? `${eleccion.cuotas} cuotas` : null, propuesta.date === today ? null : dayMonthMaybeYear(propuesta.date, today)]
    .filter(Boolean).join(", ");
  /* «Siempre así» sólo tiene sentido con un comercio y si la regla de hoy no
     dice ya esa categoría. */
  const reglaActual = captura.comercio ? categoryRuleFor(doc, captura.comercio, "expense")?.categoryId : undefined;
  const puedeRecordar = Boolean(captura.comercio && categoryId && reglaActual !== categoryId);
  /* La base de comercios sólo adivina por el nombre: se dice, para que nadie
     anote «Comer fuera» sin mirarlo. */
  const sugerida = propuesta.categoriaPorque === "comercio" && categoryId === propuesta.categoryId;
  /* «del 19 dic.» ya termina en punto: no se le pone otro. */
  /* Lo que lleva casi dos meses sin anotarse se borra solo: se avisa antes. */
  const borrado = seBorraPronto(captura);
  const repetidoTexto = repetido
    ? `Ya hay un gasto igual${repetido.note ? `, "${repetido.note}",` : ""} ${repetido.date === today ? "de hoy" : `del ${dayMonthMaybeYear(repetido.date, today)}`}`.replace(/\.?$/, ". Si es el mismo, descártalo.")
    : null;

  const guardarMonto = () => {
    const limpio = montoEscrito.trim();
    if (!limpio) { setCorrigiendo(false); return; }
    const leido = parseMoneyToMinor(limpio, moneda);
    if (leido == null || leido <= 0) { setError("Escribe el monto como 12.50."); return; }
    onCambio({ monto: limpio });
    setCorrigiendo(false);
    setError(null);
  };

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
    <li className="desde-atajos-fila" aria-busy={ocupado || undefined}>
      <div className="revisar-main" role="group" aria-label={`${titulo}, ${monto}`}>
        {/* Sin categoría todavía, el icono neutro de la app («Otros»), no un punto suelto. */}
        <span className="revisar-emoji" aria-hidden="true">{category?.emoji ?? <IconOtherCategory size={16} />}</span>
        <span className="revisar-copy"><strong>{titulo}</strong><small>{corta ? resumen : `${origenDe(captura)}, ${cuando}`}</small></span>
        <b>{monto}</b>
        {/* Corregir el monto es un botón de solo icono, como pide la guía
            (sección 2): sin caja en reposo, con nombre y globo de ayuda. */}
        {/* En la fila corta no va: el monto se corrige con «Cambiar», y así el
            resumen tiene espacio para leerse en una línea. */}
        {!corta && !corrigiendo && !confirmando && (
          <button type="button" className="icon-button desde-atajos-lapiz" disabled={ocupado} aria-label={`Cambiar el monto de ${titulo}`} title="Cambiar el monto"
            onClick={() => { setMontoEscrito(montoActual); setCorrigiendo(true); setError(null); }}>
            <IconEdit size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {corrigiendo && (
        <div className="desde-atajos-corregir">
          <span className="input-affix"><b>{simboloDeMoneda(moneda)}</b>
            <input inputMode="decimal" autoFocus value={montoEscrito} aria-label={`Monto de ${titulo}`}
              onChange={(e) => { setMontoEscrito(e.target.value); setError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") guardarMonto(); if (e.key === "Escape") setCorrigiendo(false); }} />
          </span>
          <button type="button" className="button-secondary" onClick={guardarMonto}>Guardar monto</button>
          <button type="button" className="button-secondary" onClick={() => { setCorrigiendo(false); setError(null); }}>Cancelar</button>
        </div>
      )}

      {repetidoTexto && <p className="desde-atajos-nota">{repetidoTexto}</p>}
      {borrado && <p className="desde-atajos-nota">{`Si no lo anotas, se borra solo ${borrado === today ? "hoy" : `el ${dayMonthMaybeYear(borrado, today)}`}`.replace(/\.?$/, ".")}</p>}

      {confirmando ? (
        <>
          <p className="desde-atajos-nota">Se quita de la lista sin anotarse.</p>
          <div className="desde-atajos-botones">
            <button type="button" className="button-secondary" disabled={ocupado} onClick={() => void descartar()}>Sí, descartar</button>
            <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(false)}>Cancelar</button>
          </div>
        </>
      ) : corta ? (
        <>
          {/* Lo que ya viene resuelto se lee en una línea y se anota con un
              toque. Los campos se abren sólo para corregir. */}
          {propuesta.fijo && eleccion.fijo !== false && <p className="desde-atajos-nota">{`Cuenta como tu fijo "${propuesta.fijo.label}".`}</p>}
          {sugerida && <p className="desde-atajos-nota">Categoría sugerida por el tipo de comercio.</p>}
          <div className="desde-atajos-botones es-corta">
            <button type="button" className="button-primary" disabled={ocupado} onClick={() => void anotar()}>
              <IconConfirmed size={14} aria-hidden="true" /> Anotar
            </button>
            <button type="button" className="button-secondary" disabled={ocupado} aria-expanded={false} onClick={() => setAbierta(true)}>Cambiar</button>
            <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(true)}>Descartar</button>
          </div>
        </>
      ) : (
        <>
          {/* Cada elección en su fila, con su nombre a la izquierda: en dos
              columnas el teléfono cortaba «Comer fuera» y «BCP Ahorros». */}
          <div className="desde-atajos-campo">
            <span>Pagado con</span>
            <Select quiet value={pagoKey} placeholder="Elegir" ariaLabel={`Con qué se pagó ${titulo}`} options={pagoOptions}
              onChange={(value) => { onCambio(value.startsWith("card:") ? { pagoKey: value } : { pagoKey: value, cuotas: undefined }); setError(null); }} />
          </div>
          <div className="desde-atajos-campo">
            <span>Categoría</span>
            <Select quiet value={categoryId} placeholder="Elegir" ariaLabel={`Categoría de ${titulo}`} options={categoryOptions}
              onChange={(value) => { onCambio({ categoryId: value }); setError(null); }} />
          </div>

          {/* Con tarjeta de crédito, en cuántas cuotas: las mismas opciones que
              el registro a mano, y «Sin cuotas» de entrada. */}
          {conTarjeta && (
            <div className="desde-atajos-campo">
              <span>Cuotas</span>
              <Select quiet value={String(eleccion.cuotas ?? 1)} ariaLabel={`En cuántas cuotas se pagó ${titulo}`} options={OPCIONES_DE_CUOTAS}
                onChange={(value) => { onCambio({ cuotas: Number(value) > 1 ? Number(value) : undefined }); setError(null); }} />
            </div>
          )}
          {conTarjeta && (eleccion.cuotas ?? 1) > 1 && minor != null && (
            <p className="desde-atajos-nota">{`${eleccion.cuotas} cuotas de ${minor % eleccion.cuotas! === 0 ? "" : "unos "}${formatMoney(Math.ceil(minor / eleccion.cuotas!), moneda)}. Si tienen intereses, agrégalos después en el gasto.`}</p>
          )}

          {eleccion.monto && <p className="desde-atajos-nota">Monto corregido: llegó como {captura.monto}.</p>}
          {sugerida && <p className="desde-atajos-nota">Categoría sugerida por el tipo de comercio.</p>}

          {/* Las opciones de la fila con el interruptor de la app (Toggle), como
              en Plan y en la casa: nunca una casilla del navegador. */}
          {propuesta.fijo && (
            <div className="desde-atajos-opcion">
              <span>Es mi fijo "{propuesta.fijo.label}", {propuesta.fijo.dueOn === today ? "vence hoy" : `${propuesta.fijo.dueOn < today ? "venció" : "vence"} el ${dayMonthMaybeYear(propuesta.fijo.dueOn, today)}`}</span>
              <Toggle checked={eleccion.fijo !== false} disabled={ocupado} onChange={(valor) => onCambio({ fijo: valor })}
                label={`Contar como el fijo ${propuesta.fijo.label}`} />
            </div>
          )}
          {puedeRecordar && (
            <div className="desde-atajos-opcion">
              <span>Usar siempre {category?.name ?? "esta categoría"} para "{comercio}"</span>
              <Toggle checked={Boolean(eleccion.recordar)} disabled={ocupado} onChange={(valor) => onCambio({ recordar: valor })}
                label={`Usar siempre ${category?.name ?? "esta categoría"} para ${comercio}`} />
            </div>
          )}

          <div className="desde-atajos-botones">
            <button type="button" className="button-primary" disabled={ocupado} onClick={() => void anotar()}>
              <IconConfirmed size={14} aria-hidden="true" /> Anotar
            </button>
            <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(true)}>Descartar</button>
          </div>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}
