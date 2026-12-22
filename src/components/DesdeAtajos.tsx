/* Inicio › Por revisar › «Por anotar» (ADR-0012).
 *
 * Lo que dejó un atajo del iPhone —Apple Pay, al cerrar Yape o Plin— espera
 * aquí como propuesta. La fila ya trae con qué se pagó y la categoría cuando
 * se pudo saber (lo que elegiste la última vez para esa tarjeta, la tarjeta
 * que dijo Wallet, el Yape que sale de tal cuenta, una regla que reconoce al
 * comercio); un toque en «Anotar» lo pasa al libro.
 *
 * Nada de esto mueve un saldo hasta ese toque: Wallet a veces avisa de un pago
 * que el banco rechazó, o dos veces del mismo, y «Descartar» es la salida. Si
 * el libro ya tiene un gasto igual, la fila lo dice antes de anotarlo.
 *
 * La forma (2026-12-22): todas las filas miden lo mismo y se leen igual —qué
 * fue, su categoría, con qué se pagó—, con el monto y «Anotar» en una columna
 * a la derecha. Si falta un dato, la fila ofrece las respuestas más probables
 * a un toque. Lo demás (corregir, cuotas, descartar) aparece al tocar la fila,
 * de a una. El único botón oscuro es el de anotar todo lo que está listo. */

import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { todayISO } from "../data/dates";
import { categoryRuleFor } from "../data/selectors";
import { posibleRepetido, proponerGasto, seBorraPronto, type CapturaDelAtajo, type PropuestaDeGasto } from "../data/captures";
import { nombreDeComercio } from "../data/comercios";
import type { DisplayCategory } from "../state/display";
import { buzon, categoriasFrecuentes, CUOTAS_POSIBLES, pagosRecordados, type BuzonSnapshot, type Eleccion } from "../account/buzon";
import { store } from "../state/useStore";
import { Select } from "./Select";
import { IconConfirmed, IconDisclosure, IconOtherCategory, IconWarning } from "../visual-kit/icons";
import { Toggle } from "./ProductPrimitives";

const VISIBLES = 5;
/** Cuántas respuestas a un toque ofrece una fila a la que le falta un dato,
 *  sin contar «Otra»: con ella son cuatro, dos por renglón en el teléfono. */
const RESPUESTAS = 3;
/** Lo que tarda la fila en irse (--motion-fast): el gasto se anota después. */
const SALIDA_MS = 160;
const MONEDA_EN_PALABRAS: Record<string, string> = { PEN: "soles", USD: "dólares", EUR: "euros" };
const OPCIONES_DE_CUOTAS = [{ value: "1", label: "Sin cuotas" }, ...CUOTAS_POSIBLES.map((n) => ({ value: String(n), label: `${n} cuotas` }))];

const sinMovimiento = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Al irse una fila, las de abajo suben deslizándose en vez de saltar. Sólo
 *  `transform`; con movimiento reducido no hace nada. */
function useFilasQueSuben(ids: string) {
  const lista = useRef<HTMLUListElement>(null);
  const antes = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const ahora = new Map<string, number>();
    for (const fila of lista.current?.querySelectorAll<HTMLElement>(":scope > li") ?? []) {
      const id = fila.dataset.id ?? "";
      ahora.set(id, fila.offsetTop);
      const previo = antes.current.get(id);
      if (previo != null && previo > fila.offsetTop && !sinMovimiento()) {
        fila.animate([{ transform: `translateY(${previo - fila.offsetTop}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.23, 1, .32, 1)" });
      }
    }
    antes.current = ahora;
  }, [ids]);
  return lista;
}

type Opcion = { value: string; label: string; emoji?: string };

/** Lo que falta elegir en una fila, en el orden en que se pregunta. Un ingreso
 *  tiene fuente en vez de categoría, y un traslado, la cuenta a la que llegó. */
function loQueFalta(captura: CapturaDelAtajo, eleccion: Eleccion): "que" | "pago" | null {
  const que = captura.tipo === "ingreso" ? eleccion.sourceId : captura.tipo === "traslado" ? eleccion.destinoKey : eleccion.categoryId;
  return !que ? "que" : !eleccion.pagoKey ? "pago" : null;
}

export function DesdeAtajos({ doc, categories, estado, onNotify, abiertas = false, vista = false }: {
  doc: ProfileDocument;
  categories: DisplayCategory[];
  estado: BuzonSnapshot;
  onNotify?: (message: string, undoable?: boolean) => void;
  /** Dibujar las filas con sus campos abiertos (pruebas y vista previa). */
  abiertas?: boolean;
  /** En Movimientos › Por anotar: la bandeja entera, en dos grupos. */
  vista?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  /* Lo elegido en cada fila vive aquí y no en la fila: «Anotar todos» tiene
     que anotar lo que se ve, incluido lo que la persona cambió. */
  const [cambios, setCambios] = useState<Record<string, Partial<Eleccion>>>({});
  const [errorLote, setErrorLote] = useState<string | null>(null);
  const [enLote, setEnLote] = useState(false);
  /* Una fila abierta a la vez: abrir otra cierra la anterior. */
  const [filaAbierta, setFilaAbierta] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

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
      sourceId: cambio.sourceId,
      destinoKey: cambio.destinoKey,
      recordar: cambio.recordar,
      fijo: cambio.fijo,
      monto: cambio.monto,
      cuotas: cambio.cuotas
    };
    const repetido = posibleRepetido(doc, efectiva, { pagoKey: eleccion.pagoKey });
    return { captura, propuesta, eleccion, repetido };
  }), [doc, estado.items, cambios, recordados]);

  const frecuentes = useMemo(() => categoriasFrecuentes(doc), [doc]);
  const listaFaltan = useFilasQueSuben(vista ? filas.map((f) => f.captura.id).join() : "");
  const lista = useFilasQueSuben((abierto ? filas : filas.slice(0, VISIBLES)).map((f) => f.captura.id).join());

  if (!estado.items.length) return null;
  const visibles = abierto ? filas : filas.slice(0, VISIBLES);
  const categoryOptions: Opcion[] = categories.filter((c) => !c.isIncome).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }));
  const gastables = categories.filter((c) => !c.isIncome);
  const probables: Opcion[] = [...frecuentes.map((id) => gastables.find((c) => c.id === id)).filter((c): c is DisplayCategory => Boolean(c)), ...gastables.filter((c) => !frecuentes.includes(c.id))]
    .slice(0, RESPUESTAS).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }));
  const cuentasVivas = doc.accounts.filter((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja");
  /* La moneda en el nombre sólo si hay cuentas en más de una: si no, sobra y
     corta el nombre en el teléfono. */
  const variasMonedas = new Set(cuentasVivas.map((a) => a.currency)).size > 1;
  const pagoOptions: Opcion[] = [
    ...cuentasVivas.map((a) => ({ value: `acc:${a.id}`, label: variasMonedas ? `${a.name} (${MONEDA_EN_PALABRAS[a.currency] ?? a.currency})` : a.name, emoji: a.emoji })),
    ...doc.creditCards.filter((c) => c.deletedAt == null && !c.archived).map((c) => ({ value: `card:${c.id}`, label: c.name, emoji: c.emoji }))
  ];
  const fuentes: Opcion[] = categories.filter((c) => c.isIncome).map((c) => ({ value: c.id, label: c.name, emoji: c.emoji }));
  /* «Anotar todos» sólo con lo que ya está completo y no se parece a algo
     anotado: lo dudoso se decide fila por fila. */
  const listas = filas.filter((f) => !loQueFalta(f.captura, f.eleccion) && !f.repetido && !estado.ocupados.has(f.captura.id));
  const cambiar = (id: string, parte: Partial<Eleccion>) => setCambios((actual) => ({ ...actual, [id]: { ...actual[id], ...parte } }));

  const soloGastos = filas.every((f) => !f.captura.tipo);

  const anotarTodos = async () => {
    setErrorLote(null);
    setEnLote(true);
    const { anotados, error } = await buzon.anotarVarios(() => store.getSnapshot().document, listas.map(({ captura, eleccion }) => ({ captura, eleccion })));
    setEnLote(false);
    if (error) setErrorLote(anotados ? `Se anotaron ${anotados}. ${error}` : error);
    else onNotify?.(`${anotados} ${soloGastos ? (anotados === 1 ? "gasto anotado" : "gastos anotados") : (anotados === 1 ? "movimiento anotado" : "movimientos anotados")}.`);
  };

  const dibujar = (grupo: typeof filas) => grupo.map(({ captura, propuesta, eleccion, repetido }) => (
      <FilaDeAtajo key={captura.id} doc={doc} captura={captura} propuesta={propuesta} eleccion={eleccion} repetido={repetido}
        categories={categories} categoryOptions={categoryOptions} pagoOptions={captura.tipo ? pagoOptions.filter((o) => o.value.startsWith("acc:")) : pagoOptions} probables={captura.tipo === "ingreso" ? fuentes.slice(0, RESPUESTAS) : probables} fuentes={fuentes}
        ocupado={enLote || estado.ocupados.has(captura.id)} onCambio={(parte) => cambiar(captura.id, parte)} onNotify={onNotify}
        abierta={abiertas || filaAbierta === captura.id} onAbrir={(abrir) => setFilaAbierta(abrir ? captura.id : null)}
        /* La fila se fue con el botón que tenía el foco: vuelve al título. */
        onIda={() => requestAnimationFrame(() => { if (document.activeElement === document.body) titulo.current?.focus({ preventScroll: true }); })} />
      ));

  if (vista) {
    const lista_ = new Set(listas.map((f) => f.captura.id));
    const faltan = filas.filter((f) => !lista_.has(f.captura.id));
    return (
      <>
        {errorLote && <p className="form-error" role="alert">{errorLote}</p>}
        {listas.length > 0 && (
          <section className="paper-section desde-atajos" aria-labelledby="por-anotar-listos" aria-busy={enLote || undefined}>
            <header className="section-heading">
              <h2 id="por-anotar-listos" ref={titulo} tabIndex={-1}>Listos <span className="por-resolver-count">{listas.length}</span></h2>
              {listas.length > 1 && <button type="button" className={filaAbierta ? "button-secondary" : "button-primary"} disabled={enLote} onClick={() => void anotarTodos()}>Anotar todos</button>}
            </header>
            <ul className="llego-lista" ref={lista}>{dibujar(listas)}</ul>
          </section>
        )}
        {faltan.length > 0 && (
          <section className="paper-section desde-atajos" aria-labelledby="por-anotar-faltan">
            <header className="section-heading"><h2 id="por-anotar-faltan">Por completar <span className="por-resolver-count">{faltan.length}</span></h2></header>
            <ul className="llego-lista" ref={listaFaltan}>{dibujar(faltan)}</ul>
          </section>
        )}
      </>
    );
  }

  return (
    <section className="paper-section por-revisar desde-atajos" aria-labelledby="desde-atajos-title" aria-busy={enLote || undefined}>
      <header className="section-heading">
        {/* La cuenta va en la misma pastilla que «Por resolver», no tras un punto medio (guía, sección 8). */}
        <h2 id="desde-atajos-title" ref={titulo} tabIndex={-1}>Por anotar <span className="por-resolver-count" aria-label={`${estado.items.length} ${soloGastos ? "gasto" : "movimiento"}${estado.items.length === 1 ? "" : "s"}`}>{estado.items.length}</span></h2>
      </header>
      {errorLote && <p className="form-error" role="alert">{errorLote}</p>}
      <ul className="llego-lista" ref={lista}>
        {dibujar(visibles)}
      </ul>
      {(listas.length > 1 || filas.length > VISIBLES) && (
        <footer className="llego-pie">
          {filas.length > VISIBLES && (
            <button type="button" className="button-secondary" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
              {abierto ? "Ver menos" : `Ver ${filas.length - VISIBLES} más`}
            </button>
          )}
          {/* La acción principal del bloque. Con una fila abierta, la principal
              es la de esa fila y ésta baja a secundaria (guía, sección 2). */}
          {listas.length > 1 && (
            <button type="button" className={filaAbierta ? "button-secondary" : "button-primary"} disabled={enLote} onClick={() => void anotarTodos()}>
              {listas.length === filas.length ? "Anotar todos" : `Anotar los ${listas.length} listos`}
            </button>
          )}
        </footer>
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

function FilaDeAtajo({ doc, captura, propuesta, eleccion, repetido, categories, categoryOptions, pagoOptions, probables, fuentes, ocupado, onCambio, onNotify, abierta, onAbrir, onIda }: {
  doc: ProfileDocument;
  captura: CapturaDelAtajo;
  propuesta: PropuestaDeGasto;
  eleccion: Eleccion;
  repetido?: ReturnType<typeof posibleRepetido>;
  categories: DisplayCategory[];
  categoryOptions: Opcion[];
  pagoOptions: Opcion[];
  /** Las categorías que más usa, para elegir de un toque. */
  probables: Opcion[];
  /** De dónde puede llegar un ingreso. */
  fuentes: Opcion[];
  ocupado: boolean;
  onCambio: (parte: Partial<Eleccion>) => void;
  onNotify?: (message: string, undoable?: boolean) => void;
  abierta: boolean;
  onAbrir: (abrir: boolean) => void;
  onIda: () => void;
}) {
  const today = todayISO();
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  /* El monto mientras se escribe; `null` es el que ya vale. */
  const [montoEscrito, setMontoEscrito] = useState<string | null>(null);
  const botonAnotar = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { pagoKey, categoryId } = eleccion;
  const conTarjeta = pagoKey.startsWith("card:");
  const falta = loQueFalta(captura, eleccion);
  const { tipo } = captura;
  const destino = tipo === "traslado" ? pagoOptions.find((o) => o.value === eleccion.destinoKey) : undefined;

  const category = categories.find((c) => c.id === (tipo === "ingreso" ? eleccion.sourceId : tipo ? "" : categoryId) && c.isIncome === (tipo === "ingreso"));
  /* La misma fila para los tres: qué se pregunta y qué se escribe al elegir. */
  const pregunta = tipo === "ingreso"
    ? { rotulo: "Fuente", valor: eleccion.sourceId ?? "", opciones: fuentes, parte: (v: string): Partial<Eleccion> => ({ sourceId: v }) }
    : tipo === "traslado"
      ? { rotulo: "Llegó a", valor: eleccion.destinoKey ?? "", opciones: pagoOptions.filter((o) => o.value !== pagoKey), parte: (v: string): Partial<Eleccion> => ({ destinoKey: v }) }
      : { rotulo: "Categoría", valor: categoryId, opciones: categoryOptions, parte: (v: string): Partial<Eleccion> => ({ categoryId: v }) };
  const rotuloCuenta = tipo === "ingreso" ? "Llegó a" : tipo === "traslado" ? "Salió de" : "Pagado con";
  const faltaQue = tipo === "ingreso" ? "Falta la fuente" : tipo === "traslado" ? "Falta a qué cuenta llegó" : "Falta la categoría";
  const faltaCuenta = tipo === "ingreso" ? "Falta a qué cuenta llegó" : tipo === "traslado" ? "Falta de qué cuenta salió" : "Falta con qué se pagó";
  const pago = pagoKey.startsWith("acc:")
    ? doc.accounts.find((a) => `acc:${a.id}` === pagoKey)
    : doc.creditCards.find((c) => `card:${c.id}` === pagoKey);
  const moneda = captura.moneda ?? pago?.currency ?? "PEN";
  const montoActual = eleccion.monto ?? captura.monto;
  const minor = parseMoneyToMinor(montoActual, moneda);
  const monto = minor != null ? formatMoney(minor, moneda) : `${captura.moneda ?? ""} ${montoActual}`.trim();
  const comercio = nombreDeComercio(captura.comercio);
  const titulo = comercio ?? category?.name ?? (tipo === "ingreso" ? "Ingreso" : tipo === "traslado" ? "Entre mis cuentas" : captura.medio ? `Gasto con ${captura.medio}` : "Gasto rápido");
  const nombreDeLaPregunta = tipo ? `${pregunta.rotulo}: ${titulo}` : `Categoría de ${titulo}`;
  const nombreDeLaCuenta = tipo ? `${rotuloCuenta}: ${titulo}` : `Con qué se pagó ${titulo}`;
  const esHoy = propuesta.date === today;
  const dia = dayMonthMaybeYear(propuesta.date, today);
  /* «Siempre así» sólo tiene sentido con un comercio y si la regla de hoy no
     dice ya esa categoría. */
  const reglaActual = captura.comercio && !tipo ? categoryRuleFor(doc, captura.comercio, "expense")?.categoryId : undefined;
  const puedeRecordar = Boolean(!tipo && captura.comercio && categoryId && reglaActual !== categoryId);
  /* La base de comercios sólo adivina por el nombre: se dice, para que nadie
     anote «Comer fuera» sin mirarlo. */
  const sugerida = propuesta.categoriaPorque === "comercio" && categoryId === propuesta.categoryId;
  const fijo = propuesta.fijo && eleccion.fijo !== false ? propuesta.fijo : undefined;
  /* Las dos líneas bajo el nombre. La primera, qué es; si el nombre ya es la
     categoría (un Yape sin comercio), de dónde llegó. */
  const queEs = falta === "que" ? faltaQue
    : destino ? `A ${destino.label}`
    : !category ? origenDe(captura)
    : tipo === "ingreso" ? "Ingreso"
    : !comercio ? origenDe(captura)
    : `${category.name}${fijo ? ", tu fijo" : sugerida ? ", sugerida" : ""}`;
  const cuotas = eleccion.cuotas ?? 1;
  const conQue = [pago ? `${pago.name}${cuotas > 1 ? ` en ${cuotas} cuotas` : ""}` : faltaCuenta, esHoy ? propuesta.time ?? "hoy" : dia.replace(" ", "\u00a0")].join(", ");
  /* «del 19 dic.» ya termina en punto: no se le pone otro. */
  /* Lo que lleva casi dos meses sin anotarse se borra solo: se avisa antes. */
  const borrado = seBorraPronto(captura);
  const repetidoTexto = repetido
    ? `Ya hay un ${tipo ? "movimiento" : "gasto"} igual${repetido.note ? `, "${repetido.note}",` : ""} ${repetido.date === today ? "de hoy" : `del ${dayMonthMaybeYear(repetido.date, today)}`}`.replace(/\.?$/, ". Si es el mismo, descártalo.")
    : null;

  /** Deja escrito el monto corregido. `false` si no se entiende. */
  const guardarMonto = (): string | undefined | false => {
    if (montoEscrito == null) return eleccion.monto;
    const limpio = montoEscrito.trim();
    if (!limpio || limpio === montoActual) { setMontoEscrito(null); return eleccion.monto; }
    const leido = parseMoneyToMinor(limpio, moneda);
    if (leido == null || leido <= 0) { setError("Escribe el monto como 12.50."); return false; }
    onCambio({ monto: limpio });
    setMontoEscrito(null);
    setError(null);
    return limpio;
  };
  const alternar = () => {
    if (abierta && guardarMonto() === false) return;
    setConfirmando(false);
    onAbrir(!abierta);
  };
  /** Primero la fila se va y después se escribe: si algo falla, vuelve. */
  const salir = async () => {
    setSaliendo(true);
    if (!sinMovimiento()) await new Promise((listo) => setTimeout(listo, SALIDA_MS));
  };

  const anotar = async () => {
    if (saliendo) return;
    setError(null);
    const montoFinal = guardarMonto();
    if (montoFinal === false) return;
    if (falta) { setError(`${falta === "que" ? faltaQue : faltaCuenta}.`); return; }
    await salir();
    const fallo = await buzon.anotar(store.getSnapshot().document.profileId === doc.profileId ? store.getSnapshot().document : doc, captura, { ...eleccion, monto: montoFinal, recordar: puedeRecordar && eleccion.recordar });
    if (fallo) { setSaliendo(false); setError(fallo); return; }
    /* Si se cambió de perfil mientras se anotaba, el gasto se escribió en el
       otro libro y el «Deshacer» de aquí ya no lo alcanza: no se ofrece. */
    onNotify?.(`${titulo}: anotado.`, store.getSnapshot().document.profileId === doc.profileId);
    onAbrir(false);
    onIda();
  };
  const descartar = async () => {
    setError(null);
    const fallo = await buzon.descartar(captura);
    if (fallo) { setError(fallo); setConfirmando(false); return; }
    onNotify?.(`${titulo}: descartado.`);
    onAbrir(false);
    onIda();
  };
  /** Una respuesta de un toque: la fila queda lista y el foco en «Anotar». */
  const responder = (parte: Partial<Eleccion>) => {
    onCambio(parte);
    setError(null);
    requestAnimationFrame(() => botonAnotar.current?.focus({ preventScroll: true }));
  };
  const respuestas = falta === "que" ? (tipo === "traslado" ? pregunta.opciones.slice(0, RESPUESTAS) : probables) : falta === "pago" ? pagoOptions.slice(0, RESPUESTAS) : [];

  const campoDePregunta = (
    <div className="llego-campo">
      <span>{pregunta.rotulo}</span>
      <Select quiet value={pregunta.valor} placeholder="Elegir" ariaLabel={nombreDeLaPregunta} options={pregunta.opciones}
        onChange={(value) => { onCambio(pregunta.parte(value)); setError(null); }} />
    </div>
  );
  /* Un medio declarado sale siempre de su cuenta: se cambia en Cuentas y
     medios, no en cada fila (Gonzalo, 22 dic.). Un traslado puede ir al revés. */
  const cuentaFija = tipo !== "traslado" && propuesta.pagoPorque === "medio" && pagoKey === propuesta.pago?.key ? pago : undefined;
  const campoDeCuenta = cuentaFija ? (
    <div className="llego-campo">
      <span>{rotuloCuenta}</span>
      <strong className="llego-fijo">{cuentaFija.name}</strong>
    </div>
  ) : (
    <div className="llego-campo">
      <span>{rotuloCuenta}</span>
      <Select quiet value={pagoKey} placeholder="Elegir" ariaLabel={nombreDeLaCuenta} options={pagoOptions}
        onChange={(value) => { onCambio(value.startsWith("card:") ? { pagoKey: value } : { pagoKey: value, cuotas: undefined }); setError(null); }} />
    </div>
  );

  return (
    <li className={`llego-fila${saliendo ? " is-saliendo" : ""}`} data-id={captura.id} data-abierta={abierta || undefined} aria-busy={ocupado || saliendo || undefined}>
      <div className="llego-cabeza">
        {/* Toda la fila abre sus datos; «Anotar» va encima, no adentro. */}
        <button type="button" className="llego-abrir" aria-expanded={abierta} aria-controls={abierta ? panelId : undefined} aria-label={`${titulo}, ${monto}. ${queEs}. ${conQue}. ${abierta ? "Cerrar" : "Ver y cambiar"}`} onClick={alternar}>
          <span className={category ? "llego-icono" : "llego-icono is-vacio"} style={category ? { "--llego-cat": category.color } as CSSProperties : undefined} aria-hidden="true">{category?.emoji ?? <IconOtherCategory size={16} />}</span>
          <span className="llego-copia">
            <strong>{titulo}<IconDisclosure size={14} aria-hidden="true" /></strong>
            <small>{queEs}</small>
            <small>{conQue}</small>
          </span>
        </button>
        <div className="llego-lado">
          <b>{monto}</b>
          {!abierta && !falta && !repetido && (
            <button type="button" ref={botonAnotar} className="button-secondary" disabled={ocupado || saliendo} aria-label={`Anotar ${titulo}, ${monto}`} onClick={() => void anotar()}>Anotar</button>
          )}
        </div>
      </div>

      {repetidoTexto && (
        <div className="llego-aviso">
          <p><IconWarning size={16} aria-hidden="true" /><span>{repetidoTexto}</span></p>
          {!abierta && !confirmando && (
            <div className="llego-botones">
              <button type="button" className="button-secondary" disabled={ocupado} onClick={() => setConfirmando(true)}>Descartar</button>
              {!falta && <button type="button" className="button-secondary" disabled={ocupado || saliendo} onClick={() => void anotar()}>Es otro, anotar</button>}
            </div>
          )}
        </div>
      )}
      {borrado && <p className="llego-nota">{`Si no lo anotas, se borra solo ${borrado === today ? "hoy" : `el ${dayMonthMaybeYear(borrado, today)}`}`.replace(/\.?$/, ".")}</p>}

      {!abierta && falta && respuestas.length > 0 && (
        <div className="llego-respuestas" role="group" aria-label={falta === "que" ? nombreDeLaPregunta : nombreDeLaCuenta}>
          {respuestas.map((o) => (
            <button type="button" className="chip" key={o.value} disabled={ocupado} onClick={() => responder(falta === "que" ? pregunta.parte(o.value) : { pagoKey: o.value })}>
              {o.emoji && <span aria-hidden="true">{o.emoji}</span>}<span>{o.label}</span>
            </button>
          ))}
          <button type="button" className="chip" disabled={ocupado} onClick={() => onAbrir(true)}>{falta === "que" || tipo ? "Otra" : "Otro"}</button>
        </div>
      )}

      {abierta && (
        <div className="llego-panel" id={panelId}>
          <div className="llego-campos">
            <div className="llego-campo">
              <span>Monto</span>
              <span className="llego-monto"><b>{simboloDeMoneda(moneda)}</b>
                <input inputMode="decimal" value={montoEscrito ?? montoActual} size={Math.max(4, (montoEscrito ?? montoActual).length)} disabled={ocupado} aria-label={`Monto de ${titulo}`}
                  onChange={(e) => { setMontoEscrito(e.target.value); setError(null); }} onBlur={guardarMonto}
                  onKeyDown={(e) => { if (e.key === "Enter") guardarMonto(); if (e.key === "Escape") { setMontoEscrito(null); setError(null); } }} />
              </span>
            </div>
            {/* De un traslado se lee primero de dónde salió. */}
            {tipo === "traslado" ? <>{campoDeCuenta}{campoDePregunta}</> : <>{campoDePregunta}{campoDeCuenta}</>}
            {/* Con tarjeta de crédito, en cuántas cuotas: las mismas opciones que
                el registro a mano, y «Sin cuotas» de entrada. */}
            {conTarjeta && (
              <div className="llego-campo">
                <span>Cuotas</span>
                <Select quiet value={String(cuotas)} ariaLabel={`En cuántas cuotas se pagó ${titulo}`} options={OPCIONES_DE_CUOTAS}
                  onChange={(value) => { onCambio({ cuotas: Number(value) > 1 ? Number(value) : undefined }); setError(null); }} />
              </div>
            )}
            {/* Las opciones con el interruptor de la app (Toggle), como en Plan y
                en la casa: nunca una casilla del navegador. */}
            {propuesta.fijo && (
              <div className="llego-campo">
                <span>Es mi fijo "{propuesta.fijo.label}", {propuesta.fijo.dueOn === today ? "vence hoy" : `${propuesta.fijo.dueOn < today ? "venció" : "vence"} el ${dayMonthMaybeYear(propuesta.fijo.dueOn, today)}`}</span>
                <Toggle checked={eleccion.fijo !== false} disabled={ocupado} onChange={(valor) => onCambio({ fijo: valor })}
                  label={`Contar como el fijo ${propuesta.fijo.label}`} />
              </div>
            )}
            {puedeRecordar && (
              <div className="llego-campo">
                <span>Usar siempre {category?.name ?? "esta categoría"} para "{comercio}"</span>
                <Toggle checked={Boolean(eleccion.recordar)} disabled={ocupado} onChange={(valor) => onCambio({ recordar: valor })}
                  label={`Usar siempre ${category?.name ?? "esta categoría"} para ${comercio}`} />
              </div>
            )}
          </div>
          {/* Al descartar, sólo la pregunta: dos notas seguidas se leían como un bloque. */}
          {!confirmando && <p className="llego-nota">
            {[
              `${origenDe(captura)}, ${esHoy ? "hoy" : dia}${propuesta.time ? ` ${propuesta.time}` : ""}`.replace(/\.?$/, "."),
              eleccion.monto ? `Monto corregido: llegó como ${captura.monto}.` : null,
              sugerida ? "Categoría sugerida por el tipo de comercio." : null,
              conTarjeta && cuotas > 1 && minor != null ? `${cuotas} cuotas de ${minor % cuotas === 0 ? "" : "unos "}${formatMoney(Math.ceil(minor / cuotas), moneda)}. Si tienen intereses, agrégalos después en el gasto.` : null
            ].filter(Boolean).join(" ")}
          </p>}
          {!confirmando && (
            <div className="llego-botones">
              <button type="button" className="button-secondary" disabled={ocupado || saliendo} onClick={() => setConfirmando(true)}>Descartar</button>
              <button type="button" className="button-primary" disabled={ocupado || saliendo} onClick={() => void anotar()}>
                <IconConfirmed size={14} aria-hidden="true" /> Anotar
              </button>
            </div>
          )}
        </div>
      )}

      {confirmando && (
        <div className="llego-confirmar">
          <p className="llego-nota">No se registra y no se puede recuperar.</p>
          <div className="llego-botones">
            <button type="button" className="button-secondary" autoFocus disabled={ocupado} onClick={() => setConfirmando(false)}>Cancelar</button>
            <button type="button" className="button-secondary" disabled={ocupado} onClick={() => void descartar()}>Sí, descartar</button>
          </div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}
