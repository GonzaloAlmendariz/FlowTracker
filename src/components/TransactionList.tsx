import { Fragment, useState, type CSSProperties } from "react";
import { IconConfirmed, IconDelete, IconEdit, IconHousingCategory, IconOpen, IconReceipt, IconRefund, IconTransfer } from "../visual-kit/icons";
import { categoriaDeLaFila, estaPorCobrar, dateLabel, HOUSE_SPEND_COLOR, type DisplayCategory, type DisplayTx } from "../state/display";
import { formatMoney } from "../data/money";
import { dayNet, highlightParts } from "../state/movementSearch";
import { addDays, localNoon, todayISO } from "../data/dates";
import { Cifra } from "./Cifra";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { dayMonthLabel, withDate } from "../data/format";
import { DetailSheet } from "./TaskPrimitives";
import { CommentThread, commentCountLabel, useHouseComments } from "./HouseComments";
import { Glifo } from "./Glifo";
import { Vacio } from "./Vacio";

interface TransactionListProps {
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  emptyAction?: () => void;
  emptyLabel?: string;
  emptyDetail?: string;
  emptyKind?: EmptyStateKind;
  emptyActionLabel?: string;
  showDate?: boolean;
  onEdit?: (transaction: DisplayTx) => void;
  onDelete?: (id: string) => boolean;
  /** Modo selección (edición de varios): la fila entera se toca para elegirla y
   *  lo elegido lleva su marca, en lugar de editar/borrar. */
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (id: string, range?: boolean) => void;
  /** Escritorio ancho (fase 3 del plan 2027): la lista es una tabla —categoría
   *  y cuenta en columnas propias— y tocar una fila la abre en el panel del
   *  costado en lugar de ir directo a editar. */
  table?: boolean;
  activeId?: string;
  onActivate?: (id: string) => void;
  /** Los que tienen voucher en este dispositivo. */
  attachedIds?: ReadonlySet<string>;
  /** La lista completa cuando ésta es sólo un trozo (los cinco últimos): el
   *  total de un día cuenta el día entero, no las filas que alcanzaron a entrar. */
  dayTotalsFrom?: readonly DisplayTx[];
  /** En la casa: el nombre de quien pagó cada gasto, por su perfil. */
  people?: ReadonlyMap<string, string>;
  /** Lo que se buscó: se marca en el nombre de cada fila. */
  highlight?: readonly string[];
  /** Sin encabezado por día, cada fila dice su fecha: para una lista corta. */
  byDay?: boolean;
}

const sinTildes = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-PE").trim();
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** «Hoy», «Ayer» o «Domingo 20 dic.»: un día se recuerda por su nombre antes que por su número. */
export const dayHeading = (date: string, today: string = todayISO()): string => {
  const label = dayMonthLabel(date);
  const name = date === today ? "Hoy" : date === addDays(today, -1) ? "Ayer" : WEEKDAYS[localNoon(date).getDay()];
  return `${name}${date === today || date === addDays(today, -1) ? "," : ""} ${label}${date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`}`;
};

export type EmptyStateKind = "movements" | "income" | "fixed" | "variable" | "search";

export function TransactionList({ transactions, categories, emptyAction, emptyLabel, emptyDetail, emptyKind = "movements", emptyActionLabel = "Añadir movimiento", showDate = true, onEdit, onDelete, selectedIds, onToggleSelect, attachedIds, people, dayTotalsFrom, highlight, byDay = true, table = false, activeId, onActivate }: TransactionListProps) {
  const selecting = Boolean(onToggleSelect);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  /* Una fila que no se edita desde aquí —la pierna de un gasto de la casa—
     se abre en su propia hoja al tocarla, y ahí está «Retirar». El tacho ya
     no queda suelto bajo la fila (Gonzalo, 2026-09-26: «¿no debería estar
     sólo cuando quiero borrar?»). */
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [confirmingView, setConfirmingView] = useState(false);
  const viewing = transactions.find((transaction) => transaction.id === viewingId);
  /* En el libro de la casa cada gasto se abre para ver y dejar comentarios
     (Gonzalo, 2026-12-12). Fuera de la casa esto es null y nada cambia. */
  const houseComments = useHouseComments();
  const [commentingId, setCommentingId] = useState<string | null>(null);
  const commenting = houseComments ? transactions.find((transaction) => transaction.id === commentingId) : undefined;
  const cancelDelete = (id: string) => {
    setPendingDeleteId(null);
    window.requestAnimationFrame(() => document.getElementById(`delete-${id}`)?.focus());
  };
  const confirmDelete = (id: string) => {
    const index = transactions.findIndex((transaction) => transaction.id === id);
    const neighbor = transactions[index + 1] ?? transactions[index - 1];
    const removed = onDelete?.(id) ?? false;
    if (!removed) {
      window.requestAnimationFrame(() => document.getElementById(`delete-${id}`)?.focus());
      return;
    }
    setPendingDeleteId(null);
    window.requestAnimationFrame(() => {
      /* Primero la fila vecina: quien borra sigue en el mismo punto de la
         lista. La búsqueda iba antes y, desde que Movimientos la tiene
         siempre, el foco saltaba arriba del todo después de cada borrado. */
      const target = (neighbor ? document.getElementById(`edit-${neighbor.id}`) : null)
        ?? document.querySelector<HTMLElement>(".empty-state .button-primary")
        ?? document.getElementById("transaction-search")
        ?? document.querySelector<HTMLElement>(".add-command");
      target?.focus();
    });
  };
  if (!transactions.length) {
    return <Vacio className="empty-state" dibujo={emptyKind === "search" ? "buscar" : emptyKind === "fixed" ? "calendario" : "lista"}
      title={emptyLabel ?? "Sin movimientos"} detail={emptyDetail ?? "Los movimientos registrados aparecen aquí."}
      actionLabel={emptyActionLabel} onAction={emptyAction} />;
  }
  /* Por día, con su subtotal (Apple Card, Monarch; investigación de
     referentes y de distribución): en la lista —no en la tabla de
     escritorio, que ya tiene la columna Fecha— cada día abre con su
     encabezado y la fila deja de repetir la fecha. Sólo si la lista viene
     ordenada por fecha; un día que mezcla monedas va sin total. */
  const ordenada = transactions.every((tx, i) => i === 0 || transactions[i - 1].date >= tx.date);
  const porDia = byDay && showDate && !table && ordenada && transactions.length > 3;
  return (
    <div className={`transaction-list ${table ? "is-table" : ""} ${porDia ? "is-by-day" : ""} ${byDay ? "" : "is-short"}`.replace(/\s+/g, " ").trim()}>
      {transactions.map((transaction, index) => {
        const abreDia = porDia && (index === 0 || transactions[index - 1].date !== transaction.date);
        /* El total del día sólo si junta dos o más: con uno, repetía la misma
           cifra de la fila justo debajo. Y si el día no entró completo, lo dice. */
        const delDia = abreDia ? dayNet(dayTotalsFrom ?? transactions, transaction.date) : null;
        const neto = delDia && delDia.count > 1 ? delDia.minor : 0;
        const diaCortado = delDia != null && transactions.filter((tx) => tx.type !== "transfer" && tx.date === transaction.date).length < delDia.count;
        // A household leg has no category of THIS book — its kind lives in the house's
        // categories, and the fallback would have pinned somebody else's name and
        // colour on it.
        /* «Es de la casa» no es un tipo de fila, es una propiedad del movimiento:
         * la pierna de débito llega como transferencia y la de tarjeta como gasto
         * propio, y las dos deben leerse igual. Mirar sólo el tipo dejaba a la
         * mitad de los adelantos sin su etiqueta ni su insignia. */
        const household = transaction.type === "household" || Boolean(transaction.householdLabel);
        const transfer = transaction.type === "transfer";
        const category = household || transfer
          ? undefined
          : categoriaDeLaFila(categories, transaction);
        const Icon = category?.icon;
        /* Una línea dividida entre categorías: el libro guarda el reparto y los
         * selectores de análisis lo reparten —«Mercado semanal» ponía S/ 235.60
         * en Alimentación y S/ 49.00 en Servicios—, pero la fila nombraba una
         * sola categoría y el monto entero. Los S/ 49.00 no aparecían en
         * ninguna fila de la lista: el gasto existía en Análisis y no tenía de
         * dónde venir en Gastos. La fila dice el reparto con sus cifras, y el
         * rótulo deja de atribuirle el total a una categoría. */
        const splitParts = household ? undefined : (transaction.splits?.length ?? 0) >= 2 ? transaction.splits!.map((part) => ({
          name: categories.find((item) => item.id === part.categoryId)?.name ?? "Sin categoría",
          amount: formatMoney(part.amountMinor, transaction.currency)
        })) : undefined;
        const pendingDelete = pendingDeleteId === transaction.id;
        /* Editar una pierna de la casa sigue rechazado arriba, y un botón que no
         * hace nada es peor que ninguno. BORRAR ya no: `removeMovement` deshace
         * el acto ENTERO por su `linkId` en los dos libros, así que la caja no
         * se queda con el gasto sin su reposición. Lo que faltaba era que
         * deshacer devolviera también los dos, y eso es lo que se acaba de
         * arreglar: sin ello, el «Deshacer» del aviso traía el acto a medias. */
        /* Un adelanto a la casa ya se edita entero (sus tres piernas, en su
           ventana); el abono no, se corrige en Casita › Aportes. */
        const canEdit = Boolean(onEdit) && (transfer ? Boolean(transaction.transferEdit) : !household || Boolean(transaction.houseAdvance)) && !selecting;
        const canDelete = Boolean(onDelete) && !selecting;
        const commentable = Boolean(houseComments) && !selecting && transaction.type === "expense";
        const commentCount = commentable ? houseComments!.of(transaction.id).length : 0;
        const commentNew = commentable && houseComments!.unseen(transaction.id);
        const commentButton = (commentCount > 0 || (commentable && canEdit)) && (
          <button type="button" className={`tx-comments ${commentCount === 0 ? "is-empty" : ""}`.trim()} onClick={() => setCommentingId(transaction.id)} aria-haspopup="dialog"
            aria-label={`${commentCount > 0 ? commentCountLabel(commentCount) : "Comentar"}${!table && commentNew ? ", nuevo" : ""}: ${transaction.description}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /></svg>
            {/* En el teléfono «Nuevo» va aquí: al final de la línea de datos se cortaba. */}
            {!table && commentNew ? <span className="tx-comments-new">Nuevo</span> : commentCount > 0 && <span>{commentCount}</span>}
          </button>
        );
        const actionable = canEdit || canDelete || selecting || commentable;
        const selected = selectedIds?.has(transaction.id) ?? false;
        const positiveAmount = transaction.type === "income" || transaction.refund;
        /* «Devolución de Taxi» ya dice de qué gasto es: no se repite. */
        const refundFrom = transaction.refundOfLabel && !sinTildes(transaction.description).includes(sinTildes(transaction.refundOfLabel)) ? transaction.refundOfLabel : "";
        const refundedLabel = !transaction.refundedMinor ? "" : transaction.refundedMinor >= Math.round(transaction.amount * 100) ? "Reembolsado" : `Reembolsado ${formatMoney(transaction.refundedMinor, transaction.currency)}`;
        const paymentPrefix = transaction.paymentMethod === "credit" ? "Crédito · " : "";
        // «Otro» no dice con qué se pagó: no gasta sitio en la fila.
        const distinctMedium = transaction.mediumLabel && transaction.mediumLabel !== "Otro" && transaction.mediumLabel !== transaction.paymentLabel ? transaction.mediumLabel : undefined;
        return (
          <Fragment key={transaction.id}>
          {abreDia && (
            <div className="tx-day-head" role="presentation">
              <span>{dayHeading(transaction.date)}</span>
              {neto !== 0 && <span className="tx-day-total">{diaCortado ? "Todo el día " : ""}{neto > 0 ? "+" : "−"}{formatMoney(Math.abs(neto), delDia!.currency)}</span>}
            </div>
          )}
          <div className="transaction-group">
            <article id={`tx-${transaction.id}`} className={`transaction-row ${actionable ? "actionable" : ""} ${selecting ? "selectable" : ""} ${selected ? "is-selected" : ""} ${table && activeId === transaction.id ? "is-active" : ""} ${table && onActivate ? "is-openable" : ""}`.replace(/\s+/g, " ").trim()} style={{ ["--row-hue" as string]: household ? HOUSE_SPEND_COLOR : category?.color } as CSSProperties}
              aria-current={table && activeId === transaction.id ? "true" : undefined}
              onClick={selecting
                ? (event) => onToggleSelect?.(transaction.id, event.shiftKey)
                : table && onActivate ? (event) => { if (!(event.target as HTMLElement).closest("button, a, input")) onActivate(transaction.id); } : undefined}>
              {showDate && <time dateTime={transaction.date}>{withDate(dateLabel, transaction.date)}</time>}
              {/* La fila de la casa no resuelve ninguna categoría propia —el
                  respaldo pondría el nombre y el color de otra—, y el disco
                  quedaba GRIS Y VACÍO donde toda otra fila lleva su emoji. El
                  emoji de la categoría de la casa viaja con su etiqueta; los
                  gastos ya registrados no lo traen y caen al icono de vivienda,
                  que es lo que la fila ya dice en palabras. */}
              <span className="transaction-icon" style={{ color: household ? HOUSE_SPEND_COLOR : category?.color }}>
                {transfer ? <IconTransfer aria-hidden="true" /> : category?.emoji ? <span aria-hidden="true"><Glifo emoji={category.emoji} /></span>
                  : transaction.householdEmoji ? <Glifo emoji={transaction.householdEmoji} />
                  : Icon ? <Icon aria-hidden="true" />
                  : household ? <IconHousingCategory aria-hidden="true" />
                  : null}
                {transaction.refund && <span className="tx-refund-mark" aria-hidden="true"><IconRefund /></span>}
              </span>
              <div className="transaction-copy">
                <strong className="tx-nombre">{highlight?.length ? highlightParts(transaction.description, highlight).map((part, index) => part.hit ? <mark key={index} className="tx-hit">{part.text}</mark> : part.text) : transaction.description}</strong>
                {/* Cada dato va con su «·» delante en un solo trozo que no se parte:
                    con los puntos sueltos entre spans, el teléfono cortaba la línea
                    justo después del punto y lo dejaba colgando («Variable ·»). */}
                <span className="tx-meta">
                  {[
                    /* Va primero: en el teléfono la línea se corta por el final. */
                    transaction.refund && <span key="refund" className="pay-badge refund">Reembolso{refundFrom && ` de ${refundFrom}`}</span>,
                    /* Si el movimiento se llama como su categoría («Comida» ·
                       [Comida]), el chip sólo repetía el título: se omite. */
                    (() => {
                      const label = household ? transaction.householdLabel : splitParts ? `Repartido en ${splitParts.length} subcategorías` : category?.name;
                      const same = label && label.trim().toLocaleLowerCase("es-PE") === transaction.description.trim().toLocaleLowerCase("es-PE");
                      /* En la tabla la categoría tiene su columna. */
                      return same || table || transfer ? null : <span key="cat" className="tx-category">{label}</span>;
                    })(),
                    refundedLabel && <span key="refunded" className="pay-badge refund">{refundedLabel}</span>,
                    transfer && table && <span key="to" className="pay-badge">A {transaction.transferTo}</span>,
                    transfer && !table && <span key="route" className="pay-badge tx-pay">{transaction.paymentLabel} → {transaction.transferTo}</span>,
                    household && <span key="casa" className="pay-badge household">Para la casa</span>,
                    !table && !transfer && transaction.paymentLabel && <span key="pay" className="pay-badge tx-pay">{(transaction.paidBy && people?.get(transaction.paidBy)) || <>{paymentPrefix}{transaction.paymentLabel}</>}</span>,
                    /* En la tabla la cuenta tiene su columna y ahí «Crédito · Visa Sig…» se cortaba. */
                    table && transaction.paymentMethod === "credit" && <span key="credit" className="pay-badge">Crédito</span>,
                    /* Después de la cuenta: en el teléfono la línea se corta por el
                       final, y de dónde salió importa más que si es variable. */
                    table && transaction.paidBy && people?.get(transaction.paidBy) && <span key="who" className="pay-badge tx-who">{people.get(transaction.paidBy)}</span>,
                    /* Casi todo es variable: sólo se señala lo que no lo es. */
                    transaction.behavior === "fixed" && <em key="beh">Fijo</em>,
                    distinctMedium && <span key="med" className="pay-badge medium">{distinctMedium}</span>,
                    /* Una compra en cuotas lo dice donde se registra. El plan ya viajaba
                       hasta `DisplayTx` y ninguna fila lo pintaba: la lavadora de la casa
                       en doce se leía «Crédito · Visa · S/ 1,800.00», idéntica a un cargo
                       único, y había que irse a Crédito › Compromisos para saberlo. */
                    (transaction.installmentCount ?? 0) >= 2 && <span key="cuotas" className="pay-badge">{transaction.installmentCount} cuotas</span>,
                    transaction.extraordinary && <span key="extra" className="pay-badge extra">Extraordinario</span>,
                    estaPorCobrar(transaction) && <span key="recv" className="pay-badge receivable">{transaction.owedBy ? `Por cobrar a ${transaction.owedBy}` : "Por cobrar"}</span>,
                    ...(transaction.tags ?? []).map((tag) => <span key={`tag-${tag}`} className="pay-badge tag">#{tag}</span>),
                    attachedIds?.has(transaction.id) && <span key="voucher" className="pay-badge con-voucher"><IconReceipt aria-hidden="true" />Voucher</span>,
                    table && commentNew && <span key="cmt-new" className="pay-badge comment-new">Nuevo</span>
                  ].filter(Boolean).map((part, index) => (
                    /* El espacio va FUERA del trozo: es ahí donde la línea puede
                       partirse, y el texto que lee el lector de pantalla sigue
                       siendo «Alimentación · Variable». */
                    <Fragment key={index}>{index > 0 && " "}<span className="tx-meta-item">{index > 0 && "· "}{part}</span></Fragment>
                  ))}
                </span>
                {table && commentCount > 0 && commentButton}
                {splitParts && <span className="tx-split">{splitParts.map((part) => `${part.name} ${part.amount}`).join(" · ")}</span>}
              </div>
              {table && <span className="tx-col tx-col-cat">{transfer ? "Transferencia" : household ? transaction.householdLabel : splitParts ? `${splitParts.length} subcategorías` : category?.name ?? "Sin categoría"}</span>}
              {table && <span className="tx-col tx-col-acct">{transaction.paymentLabel || "—"}</span>}
              <strong className={`signed-amount ${transfer ? "is-transfer" : positiveAmount ? "income" : "expense"}`}>{transfer ? "" : positiveAmount ? "+" : "−"}{formatMoney(Math.round(transaction.amount * 100), transaction.currency).replace("-", "")}</strong>
              {/* Bajo el monto, no en la línea de datos: ahí el teléfono la recortaba y
                  la acción quedaba fuera de la vista. La tabla sí la lleva ahí. */}
              {!table && commentButton}
              {selecting && (
                <div className="transaction-actions transaction-select">
                  {/* La marca de la app, no la casilla del navegador: sólo aparece en lo elegido. */}
                  <button type="button" id={`select-${transaction.id}`} className="tx-pick" aria-pressed={selected} aria-label={`Elegir ${transaction.description}`}
                    onClick={(event) => { event.stopPropagation(); onToggleSelect?.(transaction.id, event.shiftKey); }}>{selected && <IconConfirmed size={16} aria-hidden="true" />}</button>
                </div>
              )}
              {actionable && !selecting && (
                <div className="transaction-actions" role="group" aria-label={`Acciones para ${transaction.description}`}>
                  {commentable && <button id={`comments-${transaction.id}`} className="row-action comments" onClick={() => setCommentingId(transaction.id)} aria-label={`Ver y comentar ${transaction.description}`} aria-haspopup="dialog"><IconOpen /></button>}
                  {canEdit && <button id={`edit-${transaction.id}`} className="row-action" onClick={() => onEdit?.(transaction)} aria-label={`Editar ${transaction.description}`}><IconEdit /></button>}
                  {!canEdit && canDelete && <button id={`view-${transaction.id}`} className="row-action" onClick={() => { setConfirmingView(false); setViewingId(transaction.id); }} aria-label={`Ver ${transaction.description}`} aria-haspopup="dialog"><IconOpen /></button>}
                  {canDelete && <button id={`delete-${transaction.id}`} className="row-action danger" onClick={() => setPendingDeleteId(pendingDelete ? null : transaction.id)} aria-label={`Eliminar ${transaction.description}`} aria-expanded={pendingDelete}><IconDelete /></button>}
                </div>
              )}
            </article>
            {pendingDelete && (
              <InlineDeleteConfirmation
                ariaLabel={`Confirmar eliminación de ${transaction.description}`}
                title={household ? "¿Eliminar este gasto de la casa?" : "¿Eliminar este movimiento?"}
                /* Se dice que son las dos mitades: quien borra desde su libro
                   está tocando también el de la casa, y eso no puede ser una
                   sorpresa. */
                detail={household
                  ? "Se elimina de tu perfil y de la casa."
                  : transaction.withCharge ? "También se eliminan sus intereses y comisiones."
                  : "Se recalculan los saldos y las categorías."}
                confirmLabel="Eliminar"
                onCancel={() => cancelDelete(transaction.id)}
                onConfirm={() => confirmDelete(transaction.id)}
              />
            )}
          </div>
          </Fragment>
        );
      })}
      <DetailSheet open={Boolean(viewing)} title={viewing?.description ?? ""} onClose={() => setViewingId(null)}>
        {viewing && (
          <div className="panel-form house-detail tx-detail">
            <p className="tx-detail-amount"><strong className={`signed-amount ${viewing.type === "transfer" ? "is-transfer" : viewing.type === "income" || viewing.refund ? "income" : "expense"}`}><Cifra texto={`${viewing.type === "transfer" ? "" : viewing.type === "income" || viewing.refund ? "+" : "−"}${formatMoney(Math.round(viewing.amount * 100), viewing.currency).replace("-", "")}`} /></strong><span>{dayMonthLabel(viewing.date)}</span></p>
            <dl className="tx-detail-facts">
              {viewing.householdLabel && <div><dt>Subcategoría de la casa</dt><dd>{viewing.householdLabel}</dd></div>}
              {viewing.paymentLabel && <div><dt>{viewing.refund ? "Entró a" : "Salió de"}</dt><dd>{viewing.paymentLabel}</dd></div>}
              {viewing.transferTo && <div><dt>Destino</dt><dd>{viewing.transferTo}</dd></div>}
            </dl>
            {viewing.type !== "transfer" && <p className="tx-detail-note">{viewing.refund ? "Devolución de la casa. Se descuenta de tus aportes." : "Gasto de la casa. Se corrige desde el perfil de la casa."}</p>}
            {confirmingView
              ? <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${viewing.description}`} title={viewing.type === "transfer" ? "¿Eliminar este movimiento?" : viewing.refund ? "¿Eliminar esta devolución de la casa?" : "¿Eliminar este gasto de la casa?"}
                  detail={viewing.type === "transfer" ? viewing.withCharge ? "También se eliminan sus intereses y comisiones." : "Se recalculan los saldos y las deudas." : "Se elimina de tu perfil y de la casa."} confirmLabel="Eliminar"
                  onCancel={() => setConfirmingView(false)} onConfirm={() => { if (onDelete?.(viewing.id)) setViewingId(null); }} />
              : <button id={`delete-${viewing.id}`} type="button" className="button-secondary" onClick={() => setConfirmingView(true)}>{viewing.type === "transfer" ? "Eliminar" : viewing.refund ? "Eliminar devolución" : "Eliminar gasto"}</button>}
          </div>
        )}
      </DetailSheet>
      {houseComments && (
        <DetailSheet open={Boolean(commenting)} title={commenting?.description ?? ""} onClose={() => setCommentingId(null)}>
          {commenting && (
            <div className="panel-form house-detail tx-detail">
              <p className="tx-detail-amount"><strong className={`signed-amount ${commenting.refund ? "income" : "expense"}`}><Cifra texto={`${commenting.refund ? "+" : "−"}${formatMoney(Math.round(commenting.amount * 100), commenting.currency).replace("-", "")}`} /></strong><span>{dayMonthLabel(commenting.date)}</span></p>
              <dl className="tx-detail-facts">
                {(commenting.householdLabel ?? commenting.categoryName) && <div><dt>Subcategoría</dt><dd>{commenting.householdLabel ?? commenting.categoryName}</dd></div>}
                {commenting.paidBy && <div><dt>Pagó</dt><dd>{people?.get(commenting.paidBy) ?? houseComments.nameOf(commenting.paidBy)}</dd></div>}
                {commenting.paymentLabel && <div><dt>Salió de</dt><dd>{commenting.paymentLabel}</dd></div>}
              </dl>
              <CommentThread movementId={commenting.id} comments={houseComments} />
            </div>
          )}
        </DetailSheet>
      )}
    </div>
  );
}
