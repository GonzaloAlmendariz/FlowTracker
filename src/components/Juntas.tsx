/* Juntas (ADR-0017; Gonzalo, 2026-12-25). Viven en Plan › Ahorro.
 *
 * Una tarjeta por junta: cuánto hay a favor o por pagar, sus cuotas una por una
 * y lo que falta del pozo. Tocar el nombre abre su historial y lo demás: editar,
 * cerrar, eliminar un registro. La acción a la vista es una sola: la cuota, o
 * el pozo cuando ya pasó la fecha del turno. */
import { Fragment, useId, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { compareISO, isValidISODate, todayISO } from "../data/dates";
import { dayMonthLabel, sinPuntoFinal } from "../data/format";
import { JUNTA_MAX_CUOTAS, juntaDates, juntaDays, juntaHasMovements, juntaPayments, juntaReading, juntaReceipts, juntasOf, type JuntaCuota, type JuntaReading } from "../data/juntas";
import type { Junta, JuntaDeduct, ProfileDocument } from "../data/model";
import { formatMoney, montoEditable, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { IconDelete, IconOpen } from "../visual-kit/icons";
import { publishAviso } from "../account/session";
import { pedirFicha, useFichaPedida } from "../state/fichaPedida";
import { motivoDelRechazo, store } from "../state/useStore";
import { accountViews } from "../state/views";
import { categoryOptions, feesCategoryId } from "./CardStatementForm";
import { Cifra } from "./Cifra";
import { DateField } from "./DateField";
import { useEnElSaldo } from "./EnElSaldo";
import { EstadoTag } from "./EstadoTag";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Glifo } from "./Glifo";
import { HojaPie } from "./HojaPie";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { SwitchRow } from "./ProductPrimitives";
import { Select } from "./Select";
import { DetailSheet, ProgressRow } from "./TaskPrimitives";

const EMOJI = "🤝";
const HISTORY_ROWS = 6;
const avisar = (message: string) => publishAviso({ message, undo: true });

/** «15 mar.», y con el año si no es el de hoy. */
const cuando = (iso: string) => iso.slice(0, 4) === todayISO().slice(0, 4) ? dayMonthLabel(iso) : `${dayMonthLabel(iso)} ${iso.slice(0, 4)}`;
const cuotaDe = (reading: Pick<JuntaReading, "cuotas">, date?: string) => reading.cuotas.find((cuota) => cuota.date === date);

const diasDe = (junta: Junta) => {
  const days = juntaDays(junta.dates);
  return days.length > 3 ? `${junta.dates.length} fechas` : days.length === 1 ? `el día ${days[0]}` : `los días ${days.slice(0, -1).join(", ")} y ${days.at(-1)}`;
};
/** Cuántas cuotas van en cada fila: filas parejas, de `max` como máximo. */
const porFila = (count: number, max: number) => Math.ceil(count / Math.ceil(count / max));

const STATE_LABEL = { pagada: "pagada", descontada: "descontada del pozo", pendiente: "pendiente", "por-venir": "por venir" } as const;

function Cuotas({ reading }: { reading: JuntaReading }) {
  const { cuotas } = reading;
  const has = (state: JuntaCuota["state"]) => cuotas.some((cuota) => cuota.state === state);
  return (
    <div className="junta-cuotas">
      <ol style={{ "--por-fila": porFila(cuotas.length, 8), "--por-fila-pc": porFila(cuotas.length, 10) } as CSSProperties} aria-label="Cuotas">
        {cuotas.map((cuota, index) => {
          const [day, month] = dayMonthLabel(cuota.date).split(" ");
          return (
            <li key={cuota.date} aria-label={`Cuota ${cuota.number}, ${dayMonthLabel(cuota.date)} ${STATE_LABEL[cuota.state]}${cuota.turn ? ", tu turno" : ""}`}>
              <b className={`is-${cuota.state} ${cuota.turn ? "is-turn" : ""}`.trim()} aria-hidden="true">{cuota.number}</b>
              <small aria-hidden="true">{day}<i>{index === 0 || cuotas[index - 1]!.date.slice(0, 7) !== cuota.date.slice(0, 7) ? month : " "}</i></small>
            </li>
          );
        })}
      </ol>
      <ul className="junta-leyenda" aria-hidden="true">
        {has("pagada") && <li><i className="is-pagada" />Pagada</li>}
        {has("descontada") && <li><i className="is-descontada" />Descontada</li>}
        {has("pendiente") && <li><i className="is-pendiente" />Pendiente</li>}
        {reading.junta.turnOn && <li><i className="is-turn" />Tu turno</li>}
        {has("por-venir") && <li><i className="is-por-venir" />Por venir</li>}
      </ul>
    </div>
  );
}

const estadoTexto = (reading: JuntaReading) =>
  reading.status === "completa" ? "Completado" : reading.status === "cerrada" ? "Cerrada" : reading.status === "recibida" ? "Pozo recibido" : reading.status === "por-recibir" ? "Por recibir"
    : reading.junta.turnOn ? `Turno ${cuando(reading.junta.turnOn)}` : "Turno por definir";

function Estado({ reading }: { reading: JuntaReading }) {
  if (reading.status === "completa") return <EstadoTag estado="completado" />;
  return <span className={`junta-estado ${reading.status === "por-recibir" ? "is-late" : ""}`.trim()}>{estadoTexto(reading)}</span>;
}

function Datos({ reading }: { reading: JuntaReading }) {
  const { junta } = reading;
  const pending = reading.cuotas.filter((cuota) => cuota.state === "pendiente").length;
  const m = (minor: number) => formatMoney(minor, junta.currency);
  return (
    <dl className="goal-card-facts junta-datos">
      <div><dt>Cuotas cubiertas</dt><dd>{reading.coveredCount} de {reading.cuotas.length}</dd></div>
      {reading.nextDue && <div><dt>{pending > 1 ? "Cuotas pendientes" : pending === 1 ? "Cuota pendiente" : "Próxima cuota"}</dt><dd>{pending > 1 ? `${pending}, desde el ${cuando(reading.nextDue.date)}` : cuando(reading.nextDue.date)}</dd></div>}
      <div><dt>Pozo completo</dt><dd>{m(reading.potMinor)}</dd></div>
      {!reading.potDone && <div><dt>{reading.potLate ? "Por recibir desde" : "Fecha prevista"}</dt><dd>{junta.turnOn ? cuando(junta.turnOn) : "Por definir"}</dd></div>}
      {reading.receivedMinor > 0 && !junta.closedOn && <div><dt>{reading.potDone ? "Fecha recibida" : `Recibido el ${cuando(reading.receivedOn!)}`}</dt><dd>{reading.potDone ? cuando(reading.receivedOn!) : m(reading.receivedMinor)}</dd></div>}
      {!reading.potDone && <div><dt>Monto por recibir</dt><dd>{m(reading.expectedMinor)}</dd></div>}
      {junta.closedOn && <div><dt>Fecha de cierre</dt><dd>{cuando(junta.closedOn)}</dd></div>}
    </dl>
  );
}

function Saldo({ reading }: { reading: JuntaReading }) {
  const { balanceMinor, junta } = reading;
  return (
    <div className="junta-saldo">
      <span>{balanceMinor > 0 ? "A favor" : balanceMinor < 0 ? "Por pagar" : "Saldo"}</span>
      <strong><Cifra texto={formatMoney(Math.abs(balanceMinor), junta.currency)} /></strong>
    </div>
  );
}

/** El pozo que falta: punteado, porque ese dinero todavía no está (Gonzalo). */
export function JuntaPotsAhead({ readings, named = false }: { readings: JuntaReading[]; /** Bajo el título «Por recibir», la fila dice de qué junta es. */ named?: boolean }) {
  return (
    <ul className="junta-por-recibir" aria-label="Monto por recibir de juntas">
      {readings.map((reading) => {
        const { junta } = reading;
        const turn = cuotaDe(reading, junta.turnOn);
        const when = !junta.turnOn ? "Fecha por definir" : reading.potLate ? `Desde el ${cuando(junta.turnOn)}` : cuando(junta.turnOn);
        return (
          <li key={junta.id}>
            <span>{named || readings.length > 1 ? junta.name : "Monto por recibir"}<small>{when}, {reading.receivedMinor > 0 ? "resto del pozo" : turn?.fromPot ? `pozo menos la cuota ${turn.number}` : "pozo completo"}</small></span>
            <b>{formatMoney(reading.expectedMinor, junta.currency)}</b>
          </li>
        );
      })}
    </ul>
  );
}

/** Inicio › Resumen: cada junta con saldo, para leerla sin ir a Ahorro. */
export function JuntasResumen({ doc }: { doc: ProfileDocument }) {
  const readings = juntasOf(doc).map((junta) => juntaReading(doc, junta.id)!).filter((reading) => reading.balanceMinor !== 0);
  return (
    <>
      {readings.map((reading) => (
        <section key={reading.junta.id} className="house-card fondo-detalle junta-detalle junta-resumen" aria-label={reading.junta.name}>
          {readings.length > 1 && <h3>{reading.junta.name}</h3>}
          <Saldo reading={reading} />
          <Cuotas reading={reading} />
          <Datos reading={reading} />
        </section>
      ))}
    </>
  );
}

/** Deudas › Préstamos: lo que falta después de recibir el pozo. Cada fila abre
 *  la misma junta de Ahorro, para no tener dos sitios donde pagarla. */
export function JuntasPorPagar({ doc }: { doc: ProfileDocument }) {
  const readings = juntasOf(doc).map((junta) => juntaReading(doc, junta.id)!).filter((reading) => reading.balanceMinor < 0);
  if (readings.length === 0) return null;
  return (
    <section className="house-card deuda-lista juntas-por-pagar" aria-label="Juntas por pagar">
      <header><h2>Juntas por pagar</h2></header>
      <ul className="task-row-list">
        {readings.map((reading) => {
          const percent = Math.round((reading.coveredCount / reading.cuotas.length) * 100);
          return <ProgressRow key={reading.junta.id} glyph={<Glifo emoji={reading.junta.emoji ?? EMOJI} />} name={reading.junta.name} amount={formatMoney(-reading.balanceMinor, reading.junta.currency)}
            percent={percent} barLabel={`${reading.coveredCount} de ${reading.cuotas.length} cuotas cubiertas`}
            meta={[`${reading.coveredCount} de ${reading.cuotas.length} cuotas`, ...(reading.nextDue ? [`${formatMoney(reading.nextDue.pendingMinor, reading.junta.currency)} ${reading.nextDue.state === "pendiente" ? "pendiente del" : "el"} ${cuando(reading.nextDue.date)}`] : [])]}
            onOpen={() => { pedirFicha(reading.junta.id); window.location.hash = "plan/metas"; }} />;
        })}
      </ul>
    </section>
  );
}

// ---- la sección -------------------------------------------------------------------

export function JuntasSection({ doc, solo }: { doc: ProfileDocument; /** Sin él, las abiertas y las completas. */ solo?: "abiertas" | "completas" }) {
  const today = todayISO();
  const readings = juntasOf(doc).map((junta) => juntaReading(doc, junta.id, today)!);
  const done = (reading: JuntaReading) => reading.status === "completa" || reading.status === "cerrada";
  const open = solo === "completas" ? [] : readings.filter((reading) => !done(reading));
  const past = solo === "abiertas" ? [] : readings.filter(done);
  return (
    <>
      {open.map((reading) => <JuntaCard key={reading.junta.id} doc={doc} reading={reading} />)}
      {past.length > 0 && (
        <section className="house-card fondos-usados" aria-label="Juntas completas">
          <h2>Juntas completas</h2>
          <ul>{past.map((reading) => <JuntaPast key={reading.junta.id} doc={doc} reading={reading} />)}</ul>
        </section>
      )}
    </>
  );
}

type Hoja = "detalle" | "cuota" | "pozo" | "editar" | "cerrar";

function JuntaCard({ doc, reading }: { doc: ProfileDocument; reading: JuntaReading }) {
  const [sheet, setSheet] = useState<{ hoja: Hoja; desde: "tarjeta" | "detalle" } | null>(null);
  const { junta } = reading;
  const pot = reading.potLate || !reading.nextDue;
  return (
    <article className="house-card junta-card">
      <button type="button" className="goal-card-open junta-card-open" onClick={() => setSheet({ hoja: "detalle", desde: "detalle" })} aria-label={`Ver ${junta.name}: ${formatMoney(junta.quotaMinor, junta.currency)}, ${diasDe(junta)}. ${estadoTexto(reading)}`} aria-haspopup="dialog">
        <span className="house-glyph" aria-hidden="true"><Glifo emoji={junta.emoji ?? EMOJI} /></span>
        <span className="goal-card-name"><strong>{junta.name}</strong><small>{formatMoney(junta.quotaMinor, junta.currency)}, {diasDe(junta)}</small></span>
        <span className="junta-abrir"><Estado reading={reading} /><IconOpen size={14} aria-hidden="true" /></span>
      </button>
      <div className="junta-cuerpo">
        <div className="junta-lado"><Saldo reading={reading} /><Cuotas reading={reading} /></div>
        <div className="junta-lado">
          <Datos reading={reading} />
          <div className="junta-acciones">
            {reading.potLate && reading.nextDue && <button type="button" className="button-secondary" aria-haspopup="dialog" onClick={() => setSheet({ hoja: "cuota", desde: "tarjeta" })}>Registrar cuota</button>}
            <button type="button" className="button-primary" aria-haspopup="dialog" onClick={() => setSheet({ hoja: pot ? "pozo" : "cuota", desde: "tarjeta" })}>{pot ? "Registrar pozo" : "Registrar cuota"}</button>
          </div>
        </div>
      </div>
      <JuntaSheet doc={doc} reading={reading} sheet={sheet} onSheet={setSheet} />
    </article>
  );
}

function JuntaPast({ doc, reading }: { doc: ProfileDocument; reading: JuntaReading }) {
  const [sheet, setSheet] = useState<{ hoja: Hoja; desde: "tarjeta" | "detalle" } | null>(null);
  const { junta } = reading;
  return (
    <li>
      <span className="house-glyph" aria-hidden="true"><Glifo emoji={junta.emoji ?? EMOJI} /></span>
      <span className="goal-card-name"><strong>{junta.name}</strong><small>{junta.closedOn ? `Cerrada el ${cuando(junta.closedOn)}` : `${reading.cuotas.length} cuotas, pozo de ${formatMoney(reading.potMinor, junta.currency)}`}</small></span>
      <button type="button" className="pill-button" aria-label={`Ver historial de ${junta.name}`} aria-haspopup="dialog" onClick={() => setSheet({ hoja: "detalle", desde: "detalle" })}>Ver historial</button>
      <JuntaSheet doc={doc} reading={reading} sheet={sheet} onSheet={setSheet} />
    </li>
  );
}

function JuntaSheet({ doc, reading, sheet, onSheet }: { doc: ProfileDocument; reading: JuntaReading; sheet: { hoja: Hoja; desde: "tarjeta" | "detalle" } | null; onSheet: (sheet: { hoja: Hoja; desde: "tarjeta" | "detalle" } | null) => void }) {
  const { junta } = reading;
  useFichaPedida((id) => id === junta.id, () => onSheet({ hoja: "detalle", desde: "detalle" }));
  const go = (hoja: Hoja) => onSheet({ hoja, desde: "detalle" });
  const hoja = sheet?.hoja;
  const close = () => (sheet?.desde === "detalle" && hoja !== "detalle" ? go("detalle") : onSheet(null));
  const title = hoja === "cuota" ? "Registrar cuota" : hoja === "pozo" ? "Registrar pozo" : hoja === "editar" ? `Editar ${junta.name}` : hoja === "cerrar" ? `Cerrar ${junta.name}` : junta.name;
  return (
    <DetailSheet open={sheet != null} title={title} onClose={close}>
      {hoja === "detalle" && (
        <div className="fondo-detalle junta-detalle">
          <Saldo reading={reading} />
          <Cuotas reading={reading} />
          <Datos reading={reading} />
          <HojaPie>
            {!reading.potDone && <button type="button" className={reading.potLate || !reading.nextDue ? "button-primary" : "button-secondary"} onClick={() => go("pozo")}>Registrar pozo</button>}
            {reading.nextDue && <button type="button" className={reading.potLate ? "button-secondary" : "button-primary"} onClick={() => go("cuota")}>Registrar cuota</button>}
            <button type="button" className="button-secondary" onClick={() => go("editar")}>Editar</button>
          </HojaPie>
          <Historial doc={doc} reading={reading} />
          {!reading.potDone && reading.balanceMinor > 0 && <button type="button" className="button-secondary" onClick={() => go("cerrar")}>Cerrar sin recibir el pozo</button>}
        </div>
      )}
      {hoja === "cuota" && <CuotaForm doc={doc} reading={reading} onDone={close} />}
      {hoja === "pozo" && <PozoForm doc={doc} reading={reading} onDone={close} />}
      {hoja === "cerrar" && <CierreForm doc={doc} reading={reading} onDone={() => onSheet(null)} />}
      {hoja === "editar" && <JuntaForm doc={doc} junta={junta} onDone={close} onRemoved={() => onSheet(null)} />}
    </DetailSheet>
  );
}

function Historial({ doc, reading }: { doc: ProfileDocument; reading: JuntaReading }) {
  const { junta } = reading;
  const [all, setAll] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const accounts = accountViews(doc);
  const nameOf = (id: string) => accounts.find((account) => account.id === id)?.name ?? "otra cuenta";
  const numberOf = (date?: string) => cuotaDe(reading, date)?.number;
  const m = (minor: number) => formatMoney(minor, junta.currency);
  const sinLasCuotas = (deducts: JuntaDeduct[] = []) => {
    const numbers = deducts.flatMap((one) => numberOf(one.date) ?? []).sort((a, b) => a - b);
    return numbers.length === 0 ? "" : numbers.length === 1 ? `, menos la cuota ${numbers[0]}` : `, menos las cuotas ${numbers.slice(0, -1).join(", ")} y ${numbers.at(-1)}`;
  };
  const entries = useMemo(() => {
    const fees = new Map(doc.movements.flatMap((move) => move.deletedAt == null && move.kind === "expense" && move.juntaFeeOf ? [[move.juntaFeeOf, move.amountMinor] as const] : []));
    return [
      ...(junta.openingPaid ?? []).map((one) => ({ id: "", key: `antes-${one.date}`, date: one.date, title: `Cuota ${numberOf(one.date)}`, detail: "Antes de registrar la junta", minor: one.amountMinor, inn: false })),
      ...(junta.openingPot ? [{ id: "", key: "antes-pozo", date: junta.openingPot.on, title: "Pozo", detail: `Antes de registrar la junta${sinLasCuotas(junta.openingPot.deducts)}`, minor: junta.openingPot.amountMinor, inn: true }] : []),
      ...juntaPayments(doc, junta.id).map((move) => ({ id: move.id, key: move.id, date: move.date, title: `Cuota ${numberOf(move.juntaDue)}`, detail: `De ${nameOf(move.from.id)}`, minor: move.amountMinor, inn: false })),
      ...juntaReceipts(doc, junta.id).map((move) => {
        const fee = fees.get(move.id) ?? 0;
        return { id: move.id, key: move.id, date: move.date, title: junta.closedOn && fee === move.amountMinor ? "Cierre" : "Pozo", detail: fee === move.amountMinor ? `Gasto en ${nameOf(move.to.id)}` : `A ${nameOf(move.to.id)}${sinLasCuotas(move.juntaDeducts)}${fee > 0 ? `, descuento de ${m(fee)}` : ""}`, minor: move.amountMinor - (fee < move.amountMinor ? fee : 0), inn: true };
      })
    ].sort((a, b) => compareISO(b.date, a.date) || b.key.localeCompare(a.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, junta]);
  if (entries.length === 0) return null;
  const target = entries.find((entry) => entry.id && entry.id === removing);
  return (
    <section className="fondo-historial junta-historial" aria-label="Historial">
      <h3>Historial</h3>
      <ul>
        {(all ? entries : entries.slice(0, HISTORY_ROWS)).map((entry) => (
          <Fragment key={entry.key}>
          <li>
            <span><b>{entry.title}, {cuando(entry.date)}</b><small>{entry.detail}</small></span>
            <strong>{entry.inn ? "+" : "−"}{m(entry.minor)}</strong>
            {entry.id && <button type="button" className="row-action danger" aria-label={`Eliminar ${entry.title}, ${cuando(entry.date)}`} onClick={() => setRemoving(entry.id)}><IconDelete size={16} aria-hidden="true" /></button>}
          </li>
          {target === entry && (
            <li className="junta-confirmar">
        <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${target.title}`} title={`¿Eliminar ${target.title.toLowerCase()} del ${sinPuntoFinal(cuando(target.date))}?`}
          detail={target.title === "Cierre" ? "La junta se vuelve a abrir." : "El saldo de la cuenta y el de la junta vuelven a como estaban."} confirmLabel="Eliminar" onCancel={() => setRemoving(undefined)}
          onConfirm={() => { if (!store.removeMovement(target.id)) return motivoDelRechazo("No se pudo eliminar."); setRemoving(undefined); avisar(`${junta.name}: ${target.title.toLowerCase()} eliminad${target.title.startsWith("Cuota") ? "a" : "o"}.`); }} />
                  </li>
          )}
          </Fragment>
        ))}
      </ul>
      {!all && entries.length > HISTORY_ROWS && <button type="button" className="button-secondary" onClick={() => setAll(true)}>Ver más</button>}
    </section>
  );
}

// ---- registrar --------------------------------------------------------------------

/** Las cuentas en la moneda de la junta, con la última que se usó primero. */
const cuentasDe = (doc: ProfileDocument, junta: Junta) => {
  const accounts = accountViews(doc).filter((account) => account.currency === junta.currency);
  const last = doc.movements.find((move) => move.deletedAt == null && move.kind === "transfer" && ((move.to.kind === "junta" && move.to.id === junta.id) || (move.from.kind === "junta" && move.from.id === junta.id)));
  const used = last?.kind === "transfer" ? (last.from.kind === "account" ? last.from.id : last.to.id) : undefined;
  return { accounts, initial: accounts.find((account) => account.id === used)?.id ?? accounts[0]?.id ?? "" };
};
const faltaCuenta = (junta: Junta) => `Crea primero una cuenta en ${junta.currency === "USD" ? "dólares" : "soles"}.`;

function CuentaYFecha({ accounts, accountId, onAccount, date, onDate, error }: { accounts: { id: string; name: string }[]; accountId: string; onAccount: (id: string) => void; date: string; onDate: (iso: string) => void; error?: string }) {
  const id = useId();
  return (
    <div className="hoja-par">
      <div className={`field ${error ? "is-error" : ""}`.trim()}><span>Fecha</span><DateField value={date} onChange={onDate} ariaLabel="Fecha" invalid={Boolean(error)} describedBy={error ? id : undefined} /><FieldError id={id}>{error}</FieldError></div>
      <label className="field"><span>Cuenta</span><Select value={accountId} onChange={onAccount} ariaLabel="Cuenta" options={accounts.map((account) => ({ value: account.id, label: account.name }))} /></label>
    </div>
  );
}
const errorDeFecha = (date: string) => !isValidISODate(date) ? "Elige la fecha." : compareISO(date, todayISO()) > 0 ? "La fecha no puede ser futura." : undefined;

function Monto({ label, currency, value, onChange, error, autoFocus, optional }: { label: string; currency: string; value: string; onChange: (value: string) => void; error?: string; autoFocus?: boolean; optional?: boolean }) {
  const id = useId();
  return (
    <label className={`field ${error ? "is-error" : ""}`.trim()}><span>{label}{optional && <small> opcional</small>}</span>
      <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} placeholder="0.00" autoFocus={autoFocus} aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined} /></span>
      <FieldError id={id}>{error}</FieldError>
    </label>
  );
}

function Chips<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  const id = useId();
  return (
    <div className="field"><span id={id}>{label}</span>
      <div className="scope-chips rule-when" role="radiogroup" aria-labelledby={id}>
        {options.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={value === key} className={`scope-chip ${value === key ? "is-on" : ""}`.trim()} onClick={() => onPick(key)}>{text}</button>)}
      </div>
    </div>
  );
}

function CuotaForm({ doc, reading, onDone }: { doc: ProfileDocument; reading: JuntaReading; onDone: () => void }) {
  const { junta } = reading;
  const { accounts, initial } = cuentasDe(doc, junta);
  const open = reading.cuotas.filter((cuota) => cuota.pendingMinor > 0 && !cuota.fromPot);
  const [due, setDue] = useState(reading.nextDue?.date ?? open[0]?.date ?? "");
  const [amount, setAmount] = useState(((cuotaDe(reading, due)?.pendingMinor ?? 0) / 100).toFixed(2));
  const [accountId, setAccountId] = useState(initial);
  const [date, setDate] = useState(todayISO());
  const [errors, setErrors] = useState<{ amount?: string; date?: string; form?: string }>({});
  const formId = useId();
  const enSaldo = useEnElSaldo(doc, accountId, date);
  const cuota = cuotaDe(reading, due);
  const minor = parseMoneyToMinor(amount, junta.currency) ?? 0;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cuota) return;
    const next = {
      amount: minor <= 0 ? "Ingresa un monto mayor que cero." : minor > cuota.pendingMinor ? `El saldo de esta cuota es ${formatMoney(cuota.pendingMinor, junta.currency)}.` : undefined,
      date: errorDeFecha(date), form: accountId ? undefined : faltaCuenta(junta)
    };
    if (next.amount || next.date || next.form) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    if (!store.payJunta({ juntaId: junta.id, due, amountMinor: minor, date, accountId, inBalance: enSaldo.inBalance })) { setErrors({ form: motivoDelRechazo("No se pudo registrar la cuota.") }); return; }
    onDone();
    avisar(`${junta.name}: cuota ${cuota.number} registrada.`);
  };
  return (
    <form className="fondo-form" onSubmit={submit}>
      <label className="field"><span>Cuota</span><Select value={due} onChange={(value) => { setDue(value); setAmount(((cuotaDe(reading, value)?.pendingMinor ?? 0) / 100).toFixed(2)); setErrors({}); }} ariaLabel="Cuota" options={open.map((one) => ({ value: one.date, label: `Cuota ${one.number}, ${one.state === "pendiente" ? "pendiente del " : ""}${cuando(one.date)}` }))} /></label>
      <Monto label="Monto" currency={junta.currency} value={amount} onChange={(value) => { setAmount(value); setErrors({}); }} error={errors.amount} />
      <CuentaYFecha accounts={accounts} accountId={accountId} onAccount={(id) => { setAccountId(id); setErrors({}); }} date={date} onDate={(iso) => { setDate(iso); setErrors({}); }} error={errors.date} />
      {enSaldo.campo}
      <FieldError id={`${formId}-form`}>{errors.form}</FieldError>
      <HojaPie><button type="submit" className="button-primary">Registrar cuota</button></HojaPie>
    </form>
  );
}

const cuotaTexto = (cuota: JuntaCuota, turn: boolean) => `Cuota ${cuota.number}, ${turn ? "tu turno" : "pendiente"}`;

function PozoForm({ doc, reading, onDone }: { doc: ProfileDocument; reading: JuntaReading; onDone: () => void }) {
  const { junta } = reading;
  const m = (minor: number) => formatMoney(minor, junta.currency);
  const { accounts, initial } = cuentasDe(doc, junta);
  const today = todayISO();
  const [entrega, setEntrega] = useState<"completa" | "parte">("completa");
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState(initial);
  /* Con el turno por definir, se propone la fecha más cercana ya cumplida. */
  const [turnOn, setTurnOn] = useState(junta.turnOn ?? [...junta.dates].reverse().find((one) => compareISO(one, today) <= 0) ?? junta.dates[0]!);
  /* Lo que se cambió a mano. Sin tocar, el pozo completo descuenta solo la cuota del
   * turno, como «Monto por recibir»: si se descontó una pendiente, lo dice la persona. */
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [other, setOther] = useState("");
  const [categoryId, setCategoryId] = useState(feesCategoryId(doc));
  const [part, setPart] = useState("");
  const [errors, setErrors] = useState<{ date?: string; other?: string; part?: string; form?: string }>({});
  const formId = useId();
  const enSaldo = useEnElSaldo(doc, accountId, date);
  const options = reading.cuotas.filter((cuota) => cuota.pendingMinor > 0 && (cuota.date === turnOn || cuota.state === "pendiente"))
    .sort((a, b) => Number(b.date === turnOn) - Number(a.date === turnOn));
  const isOn = (cuota: JuntaCuota) => touched[cuota.date] ?? (entrega === "completa" && cuota.date === turnOn && junta.turnPaid !== "aparte");
  const deducts = options.filter(isOn);
  const deductedMinor = deducts.reduce((sum, cuota) => sum + cuota.pendingMinor, 0);
  const otherMinor = parseMoneyToMinor(other || "0", junta.currency) ?? -1;
  const partMinor = parseMoneyToMinor(part || "0", junta.currency) ?? 0;
  const roomMinor = reading.potLeftMinor - deductedMinor - Math.max(0, otherMinor);
  const receivedMinor = entrega === "completa" ? roomMinor : partMinor;
  const restMinor = roomMinor - receivedMinor;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = {
      date: errorDeFecha(date),
      other: otherMinor < 0 ? "Ingresa un monto válido." : roomMinor <= 0 ? "Los descuentos no pueden cubrir todo el pozo." : undefined,
      part: entrega === "parte" ? (partMinor <= 0 ? "Ingresa un monto mayor que cero." : partMinor > roomMinor ? `El saldo del pozo es ${m(Math.max(0, roomMinor))}.` : undefined) : undefined,
      form: accountId ? undefined : faltaCuenta(junta)
    };
    if (next.date || next.other || next.part || next.form) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    if (!store.receiveJuntaPot({ juntaId: junta.id, accountId, date, receivedMinor, feeMinor: otherMinor, categoryId, deducts: deducts.map((cuota) => cuota.date), turnOn, inBalance: enSaldo.inBalance })) { setErrors({ form: motivoDelRechazo("No se pudo registrar el pozo.") }); return; }
    onDone();
    avisar(`${junta.name}: ${m(receivedMinor)} del pozo registrados.`);
  };
  return (
    <form className="fondo-form" onSubmit={submit}>
      <Chips label="Entrega" value={entrega} options={[["completa", reading.receivedMinor > 0 ? "Todo el resto" : "Pozo completo"], ["parte", "Una parte"]]} onPick={(value) => { setEntrega(value); setErrors({}); }} />
      {!junta.turnOn && <label className="field"><span>Fecha de tu turno</span><Select value={turnOn} onChange={setTurnOn} ariaLabel="Fecha de tu turno" options={reading.cuotas.map((cuota) => ({ value: cuota.date, label: `${cuando(cuota.date)}, cuota ${cuota.number}` }))} /></label>}
      <CuentaYFecha accounts={accounts} accountId={accountId} onAccount={(id) => { setAccountId(id); setErrors({}); }} date={date} onDate={(iso) => { setDate(iso); setErrors({}); }} error={errors.date} />
      {enSaldo.campo}
      {entrega === "parte" && <Monto label="Monto recibido" currency={junta.currency} value={part} onChange={(value) => { setPart(value); setErrors({}); }} error={errors.part} />}
      {options.length > 0 && (
        <section className="junta-descuentos" aria-label="Descuentos">
          <h3>Descuentos</h3>
          {options.map((cuota) => <SwitchRow key={cuota.date} checked={isOn(cuota)} label={cuotaTexto(cuota, cuota.date === turnOn)} detail={cuando(cuota.date)} value={`−${m(cuota.pendingMinor)}`} onChange={(on) => { setTouched((current) => ({ ...current, [cuota.date]: on })); setErrors({}); }} />)}
        </section>
      )}
      <Monto label="Otro descuento" optional currency={junta.currency} value={other} onChange={(value) => { setOther(value); setErrors({}); }} error={errors.other} />
      {otherMinor > 0 && <label className="field"><span>Categoría del gasto</span><Select value={categoryId} onChange={setCategoryId} ariaLabel="Categoría del gasto" options={categoryOptions(doc)} /></label>}
      <dl className="goal-card-facts fondo-despues">
        <div><dt>{reading.receivedMinor > 0 ? "Resto del pozo" : "Pozo"}</dt><dd>{m(reading.potLeftMinor)}</dd></div>
        {deductedMinor + Math.max(0, otherMinor) > 0 && <div><dt>Descuentos</dt><dd>−{m(deductedMinor + Math.max(0, otherMinor))}</dd></div>}
        <div><dt>Monto recibido</dt><dd><b>{m(Math.max(0, receivedMinor))}</b></dd></div>
        {entrega === "parte" && restMinor > 0 && <div><dt>Por recibir</dt><dd>{m(restMinor)}</dd></div>}
      </dl>
      <FieldError id={`${formId}-form`}>{errors.form}</FieldError>
      <HojaPie><button type="submit" className="button-primary">Registrar pozo</button></HojaPie>
    </form>
  );
}

function CierreForm({ doc, reading, onDone }: { doc: ProfileDocument; reading: JuntaReading; onDone: () => void }) {
  const { junta } = reading;
  const { accounts, initial } = cuentasDe(doc, junta);
  const [accountId, setAccountId] = useState(initial);
  const [date, setDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState(feesCategoryId(doc));
  const [errors, setErrors] = useState<{ date?: string; form?: string }>({});
  const formId = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = { date: errorDeFecha(date), form: accountId ? undefined : faltaCuenta(junta) };
    if (next.date || next.form) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    if (!store.closeJunta({ juntaId: junta.id, accountId, date, categoryId })) { setErrors({ form: motivoDelRechazo("No se pudo cerrar la junta.") }); return; }
    onDone();
    avisar(`${junta.name}: junta cerrada.`);
  };
  return (
    <form className="fondo-form" onSubmit={submit}>
      <dl className="goal-card-facts fondo-despues"><div><dt>Aporte no recuperado</dt><dd><b>{formatMoney(reading.balanceMinor, junta.currency)}</b></dd></div></dl>
      <p className="detail-note">Se registra como gasto. El saldo de la cuenta no cambia.</p>
      <CuentaYFecha accounts={accounts} accountId={accountId} onAccount={(id) => { setAccountId(id); setErrors({}); }} date={date} onDate={(iso) => { setDate(iso); setErrors({}); }} error={errors.date} />
      <label className="field"><span>Categoría del gasto</span><Select value={categoryId} onChange={setCategoryId} ariaLabel="Categoría del gasto" options={categoryOptions(doc)} /></label>
      <FieldError id={`${formId}-form`}>{errors.form}</FieldError>
      <HojaPie><button type="submit" className="button-primary">Cerrar junta</button></HojaPie>
    </form>
  );
}

// ---- crear y editar ---------------------------------------------------------------

const DIAS = Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${index + 1}` }));

export function JuntaForm({ doc, junta, onDone, onRemoved }: { doc: ProfileDocument; junta?: Junta; onDone: () => void; onRemoved?: () => void }) {
  const today = todayISO();
  const moved = junta != null && juntaHasMovements(doc, junta.id);
  const reading = junta && juntaReading(doc, junta.id, today);
  const currencies = [...new Set(accountViews(doc).map((account) => account.currency))];
  const [currency, setCurrency] = useState(junta?.currency ?? (currencies.includes("PEN") ? "PEN" : currencies[0] ?? "PEN"));
  const [name, setName] = useState(junta?.name ?? "");
  const [quota, setQuota] = useState(junta ? montoEditable(junta.quotaMinor / 100) : "");
  const storedDays = junta ? juntaDays(junta.dates) : [15, 30];
  const [dayA, setDayA] = useState(String(storedDays[0]));
  const [dayB, setDayB] = useState(storedDays[1] ? String(storedDays[1]) : "");
  const [first, setFirst] = useState(junta?.dates[0] ?? "");
  const [last, setLast] = useState(junta?.dates.at(-1) ?? "");
  const [turnOn, setTurnOn] = useState(junta?.turnOn ?? "");
  const [turnPaid, setTurnPaid] = useState<"pozo" | "aparte">(junta?.turnPaid ?? "pozo");
  /* Las cuotas anteriores a la junta: pagadas, salvo que se diga otra cosa. */
  const [unpaid, setUnpaid] = useState<ReadonlySet<string>>(() => new Set(junta?.dates.filter((date) => !junta.openingPaid?.some((one) => one.date === date))));
  const [potBefore, setPotBefore] = useState(junta?.openingPot != null);
  const [potOn, setPotOn] = useState(junta?.openingPot?.on ?? today);
  const [potAmount, setPotAmount] = useState(junta?.openingPot ? montoEditable(junta.openingPot.amountMinor / 100) : "");
  const [potTyped, setPotTyped] = useState(junta?.openingPot != null);
  const [discounted, setDiscounted] = useState<Record<string, boolean>>(() => Object.fromEntries((junta?.openingPot?.deducts ?? []).map((one) => [one.date, true])));
  const [removing, setRemoving] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; quota?: string; first?: string; last?: string; pot?: string; potOn?: string; form?: string }>({});
  const formId = useId();
  const m = (minor: number) => formatMoney(minor, currency);
  const clear = () => setErrors({});

  const quotaMinor = parseMoneyToMinor(quota, currency) ?? 0;
  const custom = moved || storedDays.length > 2;
  const dates = useMemo(() => {
    if (custom && junta) return junta.dates;
    return isValidISODate(first) && isValidISODate(last) && compareISO(first, last) <= 0 ? juntaDates([Number(dayA), ...(dayB ? [Number(dayB)] : [])], first, last) : [];
  }, [custom, junta, dayA, dayB, first, last]);
  const potMinor = quotaMinor * dates.length;
  const turn = dates.includes(turnOn) ? turnOn : "";
  const numberOf = (date: string) => dates.indexOf(date) + 1;

  /* Lo de antes: solo lo anterior al día en que se registró, y sin lo que ya
   * tiene su movimiento. */
  const cutoff = junta?.openingAsOf ?? today;
  const registered = new Set(junta ? juntaPayments(doc, junta.id).map((move) => move.juntaDue) : []);
  const before = dates.filter((date) => compareISO(date, cutoff) < 0 && !registered.has(date) && !(date === turn && turnPaid === "pozo"));
  const canHavePot = turn !== "" && compareISO(turn, cutoff) <= 0 && !(junta && juntaReceipts(doc, junta.id).length > 0);
  const hadPot = canHavePot && potBefore;
  const couldDiscount = hadPot ? before.filter((date) => unpaid.has(date)) : [];
  const deducts = hadPot ? [...(turnPaid === "pozo" ? [turn] : []), ...couldDiscount.filter((date) => discounted[date] ?? false)] : [];
  /* Al corregir la cuota, las de antes que estaban completas siguen completas. */
  const conCuota = (amountMinor?: number) => amountMinor == null || amountMinor === junta?.quotaMinor ? quotaMinor : amountMinor;
  /* «Empezar de nuevo» puede dejar aquí una cuota pagada en parte y descontada en el resto. */
  const deductMinorOf = (date: string) => conCuota(junta?.openingPot?.deducts?.find((one) => one.date === date)?.amountMinor);
  const potRoomMinor = potMinor - deducts.reduce((sum, date) => sum + deductMinorOf(date), 0);
  const potReceivedMinor = potTyped ? parseMoneyToMinor(potAmount, currency) ?? 0 : potRoomMinor;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = {
      name: name.trim() ? undefined : "Escribe un nombre para la junta.",
      quota: quotaMinor > 0 ? undefined : "Ingresa un monto mayor que cero.",
      first: isValidISODate(first) ? undefined : "Elige la primera fecha.",
      last: !isValidISODate(last) ? "Elige la última fecha." : dates.length < 2 ? "Entre las dos fechas debe haber al menos 2 cuotas." : dates.length > JUNTA_MAX_CUOTAS ? `Una junta tiene hasta ${JUNTA_MAX_CUOTAS} cuotas.` : undefined,
      pot: hadPot && (potReceivedMinor <= 0 ? "Ingresa un monto mayor que cero." : potReceivedMinor > potRoomMinor ? `El monto supera los ${m(potRoomMinor)} del pozo.` : undefined) || undefined,
      potOn: hadPot ? errorDeFecha(potOn) : undefined
    };
    if (Object.values(next).some(Boolean)) { setErrors(next); focusFirstInvalid(event.currentTarget); return; }
    const openingPaid = before.filter((date) => !unpaid.has(date)).map((date) => ({ date, amountMinor: conCuota(junta?.openingPaid?.find((one) => one.date === date)?.amountMinor) }));
    const saved = store.upsertJunta({
      ...(junta ? { id: junta.id } : {}), name: name.trim(), currency, quotaMinor, dates, turnOn: turn || undefined, turnPaid: turnPaid === "aparte" ? "aparte" : undefined,
      openingPaid: openingPaid.length ? openingPaid : undefined,
      openingPot: hadPot ? { on: potOn, amountMinor: potReceivedMinor, ...(deducts.length ? { deducts: deducts.map((date) => ({ date, amountMinor: deductMinorOf(date) })) } : {}) } : junta?.openingPot && !canHavePot ? junta.openingPot : undefined
    });
    if (!saved) { setErrors({ form: motivoDelRechazo("No se pudo guardar la junta.") }); return; }
    onDone();
    avisar(`${name.trim()}: ${junta ? "cambios guardados" : "junta registrada"}.`);
  };

  return (
    <form className="fondo-form" onSubmit={submit}>
      <label className={`field ${errors.name ? "is-error" : ""}`.trim()}><span>Nombre</span><input value={name} onChange={(event) => { setName(event.target.value); clear(); }} placeholder="Ej. Junta del trabajo" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${formId}-name` : undefined} /><FieldError id={`${formId}-name`}>{errors.name}</FieldError></label>
      {!moved && currencies.length > 1 && <Chips label="Moneda" value={currency} options={currencies.map((code) => [code, code === "PEN" ? "Soles" : code === "USD" ? "Dólares" : code] as const)} onPick={setCurrency} />}
      {moved && junta ? (
        <dl className="goal-card-facts fondo-despues">
          <div><dt>Cuota</dt><dd>{m(junta.quotaMinor)}</dd></div>
          <div><dt>Fechas</dt><dd>{cuando(junta.dates[0]!)} al {cuando(junta.dates.at(-1)!)}</dd></div>
        </dl>
      ) : (
        <>
          <Monto label="Cuota" currency={currency} value={quota} onChange={(value) => { setQuota(value); clear(); }} error={errors.quota} />
          {!custom && <div className="hoja-par">
            <label className="field"><span>Día de pago</span><Select value={dayA} onChange={setDayA} ariaLabel="Día de pago" options={DIAS} /></label>
            <label className="field"><span>Segundo día</span><Select value={dayB} onChange={setDayB} ariaLabel="Segundo día" options={[{ value: "", label: "Ninguno" }, ...DIAS.filter((day) => day.value !== dayA)]} /></label>
          </div>}
          {!custom && <div className="hoja-par">
            <div className={`field ${errors.first ? "is-error" : ""}`.trim()}><span>Primera cuota</span><DateField value={first} onChange={(iso) => { setFirst(iso); clear(); }} ariaLabel="Primera cuota" invalid={Boolean(errors.first)} describedBy={errors.first ? `${formId}-first` : undefined} /><FieldError id={`${formId}-first`}>{errors.first}</FieldError></div>
            <div className={`field ${errors.last ? "is-error" : ""}`.trim()}><span>Última cuota</span><DateField value={last} onChange={(iso) => { setLast(iso); clear(); }} ariaLabel="Última cuota" invalid={Boolean(errors.last)} describedBy={errors.last ? `${formId}-last` : undefined} /><FieldError id={`${formId}-last`}>{errors.last}</FieldError></div>
          </div>}
          {dates.length > 1 && <dl className="goal-card-facts fondo-despues">
            <div><dt>Cuotas</dt><dd>{dates.length}, del {sinPuntoFinal(cuando(dates[0]!))} al {cuando(dates.at(-1)!)}</dd></div>
            {quotaMinor > 0 && <div><dt>Pozo calculado</dt><dd><b>{m(potMinor)}</b></dd></div>}
          </dl>}
        </>
      )}
      {dates.length > 1 && (!reading?.potDone || junta?.openingPot) && (
        <>
          <label className="field"><span>Fecha de tu turno</span><Select value={turn} onChange={(value) => { setTurnOn(value); clear(); }} ariaLabel="Fecha de tu turno" options={[{ value: "", label: "Por definir" }, ...dates.map((date, index) => ({ value: date, label: `${cuando(date)}, cuota ${index + 1}` }))]} /></label>
          <Chips label="Cuota de tu turno" value={turnPaid} options={[["pozo", "Descontada"], ["aparte", "Pago aparte"]]} onPick={(value) => { setTurnPaid(value); clear(); }} />
        </>
      )}
      {quotaMinor > 0 && (before.length > 0 || canHavePot) && (
        <section className="junta-descuentos" aria-label="Pagos anteriores">
          <h3>Pagos anteriores</h3>
          <p className="detail-note">Ya están en el saldo de tus cuentas, así que no lo cambian.</p>
          {before.map((date) => <SwitchRow key={date} checked={!unpaid.has(date)} label={`Cuota ${numberOf(date)} pagada`} detail={cuando(date)} onChange={(on) => { setUnpaid((current) => { const nextSet = new Set(current); if (on) nextSet.delete(date); else nextSet.add(date); return nextSet; }); clear(); }} />)}
          {canHavePot && <SwitchRow checked={potBefore} label="Pozo recibido" onChange={(on) => { setPotBefore(on); clear(); }} />}
          {couldDiscount.map((date) => <SwitchRow key={`d-${date}`} checked={discounted[date] ?? false} label={`Cuota ${numberOf(date)} descontada del pozo`} detail={cuando(date)} onChange={(on) => { setDiscounted((current) => ({ ...current, [date]: on })); clear(); }} />)}
        </section>
      )}
      {hadPot && <div className="hoja-par">
        <Monto label="Monto recibido" currency={currency} value={potTyped ? potAmount : montoEditable(potRoomMinor / 100)} onChange={(value) => { setPotTyped(true); setPotAmount(value); clear(); }} error={errors.pot} />
        <div className={`field ${errors.potOn ? "is-error" : ""}`.trim()}><span>Fecha recibida</span><DateField value={potOn} onChange={(iso) => { setPotOn(iso); clear(); }} ariaLabel="Fecha recibida" invalid={Boolean(errors.potOn)} describedBy={errors.potOn ? `${formId}-pot-on` : undefined} /><FieldError id={`${formId}-pot-on`}>{errors.potOn}</FieldError></div>
      </div>}
      <FieldError id={`${formId}-form`}>{errors.form}</FieldError>
      <HojaPie>
        {junta && reading?.balanceMinor === 0 && !removing && <button type="button" className="button-secondary" onClick={() => setRemoving(true)}>Eliminar junta</button>}
        <button type="submit" className="button-primary">{junta ? "Guardar" : "Registrar junta"}</button>
      </HojaPie>
      {junta && removing && (
        <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${junta.name}`} title={`¿Eliminar ${junta.name}?`} detail={moved ? "Sus movimientos se conservan en tus cuentas." : "No tiene movimientos registrados."} confirmLabel="Eliminar junta" onCancel={() => setRemoving(false)}
          onConfirm={() => { if (!store.removeJunta(junta.id)) return motivoDelRechazo("No se pudo eliminar la junta."); onRemoved?.(); avisar(`${junta.name}: junta eliminada.`); }} />
      )}
    </form>
  );
}

export function NuevaJunta({ doc, open, onClose }: { doc: ProfileDocument; open: boolean; onClose: () => void }) {
  return <DetailSheet open={open} title="Nueva junta" onClose={onClose}>{open && <JuntaForm doc={doc} onDone={onClose} />}</DetailSheet>;
}
