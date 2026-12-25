/* Lo que se lee antes de volver a un día anterior: cuánto vuelve, cuánto se
 * quita y cuánto cambia, y debajo cada movimiento por su nombre. Vive aparte
 * de la hoja para poder dibujarse también en el respaldo en archivo. */
import { useMemo, useState } from "react";
import { Glifo } from "../components/Glifo";
import { dayMonthMaybeYear } from "../data/format";
import type { Movement, ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { ledgerCurrency } from "../data/selectors";
import { dayChanges, sinCambios } from "../state/dayChanges";
import { store, useStore } from "../state/useStore";
import { displayCategoriesForReading, displayTransactions } from "../state/display";
import { IconTransfer } from "../visual-kit/icons";
import { HojaPie } from "../components/HojaPie";

/** Filas a la vista por grupo; con un borrado de miles, el resto se pide. */
const FILAS = 4;
const TANDA = 30;
const MENOS = "\u2212";

const lector = (doc: ProfileDocument) => {
  const filas = new Map(displayTransactions(doc).map((tx) => [tx.id, tx]));
  const categorias = new Map(displayCategoriesForReading(doc).map((c) => [c.id, c]));
  return (m: Movement) => {
    const tx = filas.get(m.id);
    const categoria = tx ? categorias.get(tx.categoryId) : undefined;
    const moneda = tx?.currency ?? (m.kind === "transfer" ? ledgerCurrency(doc, m.from) : undefined) ?? "PEN";
    const signo = !tx ? "" : tx.type === "income" || tx.refund ? "+" : MENOS;
    return {
      nombre: tx?.description ?? m.note ?? "Entre tus cuentas",
      emoji: categoria?.emoji ?? tx?.householdEmoji,
      Icono: categoria?.icon ?? IconTransfer,
      monto: `${signo}${formatMoney(m.amountMinor, moneda)}`
    };
  };
};

interface Fila { id: string; nombre: string; detalle: string; emoji?: string; Icono: typeof IconTransfer; monto: string; quitada?: boolean }

function Grupo({ titulo, filas }: { titulo: string; filas: Fila[] }) {
  const [visibles, setVisibles] = useState(FILAS);
  if (!filas.length) return null;
  const quedan = filas.length - visibles;
  return (
    <section className="day-group">
      <h3>{titulo} <span>{filas.length.toLocaleString("es-PE")}</span></h3>
      <ul>
        {filas.slice(0, visibles).map(({ id, nombre, detalle, emoji, Icono, monto, quitada }) => (
          <li key={id} className={quitada ? "is-out" : undefined}>
            <span className="ficha" aria-hidden="true"><Glifo emoji={emoji} fallback={<Icono size={16} />} /></span>
            <span className="day-group-copy"><strong>{nombre}</strong><small>{detalle}</small></span>
            <span className="day-group-amount">{monto}</span>
          </li>
        ))}
      </ul>
      {quedan > 0 && <button className="button-secondary" type="button" onClick={() => setVisibles((n) => n + TANDA)}>{quedan === 1 ? "Ver 1 más" : `Ver ${Math.min(quedan, TANDA)} más`}</button>}
    </section>
  );
}

const enLista = (partes: string[]) => partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;

/** La misma lectura contra el libro abierto, con lo de la casa como está hoy. */
export function DayReturnToday({ antes, ...resto }: { antes: ProfileDocument; shared?: boolean; accion?: string; onAccion?: () => void }) {
  const { document: ahora } = useStore();
  const vuelta = useMemo(() => ({ ahora, ...store.afterRestoring(antes) }), [ahora, antes]);
  return <DayReturn {...resto} ahora={vuelta.ahora} antes={vuelta.document} deLaCasa={vuelta.conservados} />;
}

const NADA: Movement[] = [];

export function DayReturn({ ahora, antes, deLaCasa = NADA, shared = false, accion, onAccion }: {
  ahora: ProfileDocument;
  antes: ProfileDocument;
  /** Lo que ese día era distinto y no cambia, porque también está en la casa. */
  deLaCasa?: Movement[];
  shared?: boolean;
  /** El botón que lo hace. Sin él, sólo se lee (el respaldo trae los suyos). */
  accion?: string;
  onAccion?: () => void;
}) {
  const cambios = useMemo(() => dayChanges(ahora, antes), [ahora, antes]);
  const grupos = useMemo(() => {
    const deAntes = lector(antes);
    const deAhora = lector(ahora);
    const fila = (leer: ReturnType<typeof lector>, m: Movement): Fila => ({ id: m.id, detalle: dayMonthMaybeYear(m.date), ...leer(m) });
    return {
      deLaCasa: deLaCasa.map((m) => fila(m.deletedAt == null ? deAhora : deAntes, m)),
      vuelven: cambios.vuelven.map((m) => fila(deAntes, m)),
      seQuitan: cambios.seQuitan.map((m) => ({ ...fila(deAhora, m), quitada: true })),
      cambian: cambios.cambian.map(({ antes: previo, ahora: actual }) => {
        const f = fila(deAntes, previo);
        const hoy = deAhora(actual);
        const detalle = hoy.monto !== f.monto ? `Ahora dice ${hoy.monto}`
          : hoy.nombre !== f.nombre ? `Ahora se llama "${hoy.nombre}"`
          : previo.date !== actual.date ? `Ahora está el ${dayMonthMaybeYear(actual.date)}`
          : `${f.detalle}, con otros datos`;
        return { ...f, detalle };
      })
    };
  }, [cambios, ahora, antes, deLaCasa]);

  const n = deLaCasa.length;
  const notaDeLaCasa = n > 0 && (
    <p className="day-return-note">{n === 1 ? "1 registro de la casa sigue como está. Para incluirlo" : `${n.toLocaleString("es-PE")} registros de la casa siguen como están. Para incluirlos`}, haz lo mismo desde la casa.</p>
  );
  if (sinCambios(cambios)) return (
    <div className="day-return">
      <p className="day-return-same"><strong>Está igual que ahora</strong><span>Sin cambios que recuperar.</span></p>
      {notaDeLaCasa}
      <Grupo titulo="De la casa, sin cambios" filas={grupos.deLaCasa} />
    </div>
  );
  /* Tres ceros no dicen nada: si sólo cambia lo demás, se dice con palabras. */
  const hayMovimientos = cambios.vuelven.length + cambios.seQuitan.length + cambios.cambian.length > 0;
  return (
    <div className="day-return">
      {hayMovimientos && <dl className="day-return-figures">
        <div><dt>Vuelven</dt><dd>{cambios.vuelven.length.toLocaleString("es-PE")}</dd></div>
        <div><dt>Se quitan</dt><dd>{cambios.seQuitan.length.toLocaleString("es-PE")}</dd></div>
        <div><dt>Cambian</dt><dd>{cambios.cambian.length.toLocaleString("es-PE")}</dd></div>
      </dl>}
      {(cambios.otros.length > 0 || shared) && (
        <p className="day-return-note">
          {cambios.otros.length > 0 && `${hayMovimientos ? "Además de los movimientos" : "Sin cambios en los movimientos. Otros cambios"}: ${enLista(cambios.otros)}.`}
          {cambios.otros.length > 0 && shared && " "}
          {shared && "El cambio llega a quienes comparten la casa."}
        </p>
      )}
      {notaDeLaCasa}
      {accion && <HojaPie><button className="button-primary day-return-action" type="button" onClick={onAccion}>{accion}</button></HojaPie>}
      <Grupo titulo="Vuelven" filas={grupos.vuelven} />
      <Grupo titulo="Se quitan" filas={grupos.seQuitan} />
      <Grupo titulo="Cambian" filas={grupos.cambian} />
      <Grupo titulo="De la casa, sin cambios" filas={grupos.deLaCasa} />
    </div>
  );
}
