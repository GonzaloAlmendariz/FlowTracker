/* Inicio › Por revisar (2026-12-12, «registrar en tres toques»).
 *
 * El formulario corto guarda monto y categoría y nada más; lo demás se ordena
 * aquí, con calma, una vez por semana:
 *
 *   · cada gasto rápido sin revisar, con su categoría a un toque, «De la casa»
 *     (lo pasa al libro compartido con sus piernas) y «Listo»;
 *   · lo «sin registrar» de un punto de partida (Retomar desde hoy), que se
 *     reparte en gastos fechados la víspera: la diferencia se achica y el
 *     saldo de hoy no se mueve.
 *
 * Referencia: la tarjeta To Review de Copilot Money, que muestra hasta 25
 * movimientos a la vez. Aquí se ven 5 y el resto a un toque, hasta 25. */

import { useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { todayISO } from "../data/dates";
import { cardDebt, loanBalance, quickCaptureInbox, gapsToReview, type UnrecordedGap } from "../data/selectors";
import { llegoTarde, type LlegoTarde } from "../data/llegoTarde";
import type { DisplayCategory } from "../state/display";
import { copyAttachments } from "../data/attachments";
import { store } from "../state/useStore";
import { Select } from "./Select";
import { IconConfirmed } from "../visual-kit/icons";
import { Glifo } from "./Glifo";

const VISIBLES = 5;
const TOPE = 25;

export interface PorRevisarHousehold {
  id: string;
  name: string;
  categories: DisplayCategory[];
}

export function PorRevisar({ doc, categories, household, onEdit, onNotify }: {
  doc: ProfileDocument;
  /** Las categorías de gasto de este libro. */
  categories: DisplayCategory[];
  /** La casa de esta persona, vista desde su perfil personal, con SUS categorías. */
  household?: PorRevisarHousehold;
  onEdit?: (movementId: string) => void;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const today = todayISO();
  const items = useMemo(() => quickCaptureInbox(doc), [doc]);
  const gaps = useMemo(() => gapsToReview(doc), [doc]);
  const late = useMemo(() => llegoTarde(doc), [doc]);
  const [open, setOpen] = useState(false);
  const [toHouse, setToHouse] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!items.length && !gaps.length && !late.length) return null;

  const expenseCategories = categories.filter((category) => !category.isIncome);
  const categoryOptions = expenseCategories.map((category) => ({ value: category.id, label: category.name, emoji: category.emoji }));
  const houseOptions = (household?.categories ?? []).filter((category) => !category.isIncome).map((category) => ({ value: category.id, label: category.name, emoji: category.emoji }));
  const shown = items.slice(0, open ? TOPE : VISIBLES);
  const ledgerName = (id: string | undefined, kind: "account" | "card") =>
    (kind === "card" ? doc.creditCards.find((card) => card.id === id) : doc.accounts.find((account) => account.id === id))?.name;
  const fail = () => setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.");

  const review = (ids: string[], message: string) => {
    setError(null);
    if (store.markReviewed(ids)) onNotify?.(message, true); else fail();
  };

  return (
    <section className="paper-section por-revisar" aria-labelledby="por-revisar-title">
      <header className="section-heading">
        <div><h2 id="por-revisar-title">Por revisar{items.length ? <> <span className="por-resolver-count" aria-label={`${items.length} por revisar`}>{items.length}</span></> : null}</h2></div>
        {shown.length > 1 && (
          <button type="button" onClick={() => review(shown.map((m) => m.id), `${shown.length} gastos revisados.`)}>
            {items.length > shown.length ? `Confirmar ${shown.length}` : "Confirmar todos"}
          </button>
        )}
      </header>
      {error && <p className="form-error" role="alert">{error}</p>}

      {shown.length > 0 && (
        <ul className="revisar-list">
          {shown.map((m) => {
            const category = expenseCategories.find((item) => item.id === m.categoryId);
            const currency = m.paymentMethod === "credit" ? m.cardCurrency ?? doc.creditCards.find((card) => card.id === m.cardId)?.currency ?? "PEN" : doc.accounts.find((account) => account.id === m.accountId)?.currency ?? "PEN";
            const where = m.paymentMethod === "credit" ? ledgerName(m.cardId, "card") : ledgerName(m.accountId, "account");
            const when = `${m.date === today ? "hoy" : dayMonthMaybeYear(m.date, today)}${m.time ? `, ${m.time}` : ""}`;
            const title = m.note?.trim() || category?.name || "Gasto";
            return (
              <li key={m.id}>
                <button type="button" className="revisar-main" onClick={() => onEdit?.(m.id)} aria-label={`Completar ${title}, ${formatMoney(m.amountMinor, currency)}`}>
                  <span className="revisar-emoji" aria-hidden="true"><Glifo emoji={category?.emoji} fallback="•" /></span>
                  <span className="revisar-copy"><strong>{title}</strong><small>{when}{where ? ` · ${where}` : ""}</small></span>
                  <b>{formatMoney(m.amountMinor, currency)}</b>
                </button>
                {toHouse === m.id && household ? (
                  <div className="revisar-actions">
                    <Select value="" placeholder={`Subcategoría de ${household.name}`} ariaLabel={`Subcategoría de ${household.name} para ${title}`} options={houseOptions}
                      onChange={(value) => {
                        setError(null);
                        if (store.moveExpenseToHousehold(m.id, { sharedProfileId: household.id, sharedCategoryId: value })) { void copyAttachments(doc.profileId, [m.id], store.getSnapshot().document.movements[0]!.id); setToHouse(null); onNotify?.(`${title} pasó a ${household.name}.`, true); }
                        else fail();
                      }} />
                    <button type="button" className="button-secondary" onClick={() => setToHouse(null)}>Cancelar</button>
                  </div>
                ) : (
                  <div className="revisar-actions">
                    <Select quiet value={category ? m.categoryId : ""} placeholder="Subcategoría" ariaLabel={`Subcategoría de ${title}`} options={categoryOptions}
                      onChange={(value) => {
                        setError(null);
                        /* Elegir la categoría ES confirmarla: cambia y queda revisado. */
                        if (store.recategorizeMovement(m.id, value, { review: true })) onNotify?.(`${title}: subcategoría confirmada.`, true);
                        else fail();
                      }} />
                    {household && houseOptions.length > 0 && !m.splits?.length && !m.reimbursable && (
                      <button type="button" className="button-secondary" onClick={() => { setError(null); setToHouse(m.id); }}>De la casa</button>
                    )}
                    <button type="button" className="button-secondary revisar-ok" onClick={() => review([m.id], `${title}: revisado.`)}>
                      <IconConfirmed size={14} aria-hidden="true" /> Listo
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > VISIBLES && (
        <button type="button" className="button-secondary revisar-more" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
          {open ? "Ver menos" : `Ver ${Math.min(items.length, TOPE) - VISIBLES} más`}
        </button>
      )}
      {open && items.length > TOPE && <p className="field-note">{items.length - TOPE} pendientes más.</p>}

      {late.map((item) => <LateRow key={`${item.id} ${item.currency}`} doc={doc} item={item} onDone={(message) => onNotify?.(message, true)} />)}

      {gaps.map((gap) => (
        <GapRow key={gap.id} gap={gap} today={today} options={categoryOptions} onDone={(message, undoable) => onNotify?.(message, undoable)} />
      ))}
    </section>
  );
}

/** Un pago o una compra que otro aparato registró antes de «Empezar de nuevo» y subió
 *  después. La deuda pudo escribirse ya con eso, así que se pregunta. */
function LateRow({ doc, item, onDone }: { doc: ProfileDocument; item: LlegoTarde; onDone: (message: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const paid = item.changeMinor < 0;
  const debt = item.kind === "card" ? cardDebt(doc, item.id, undefined, item.currency) : loanBalance(doc, item.id);
  const money = (minor: number) => formatMoney(minor, item.currency);
  const next = Math.max(0, debt + item.changeMinor);
  const answer = (include: boolean) => {
    if (store.answerLate(item, include)) onDone(include ? `Deuda de ${item.name}: ${money(next)}.` : `Deuda de ${item.name} sin cambios.`);
    else setError(store.getSnapshot().notice?.message ?? "No se pudo guardar.");
  };
  return (
    <div className="revisar-gap">
      <p>
        <strong>{paid ? `Pago de ${item.name} sin descontar` : `Compras con ${item.name} sin sumar`}, {money(Math.abs(item.changeMinor))}</strong>
        <small>{item.movementIds.length > 1 ? "Se registraron" : "Se registró"} en otro aparato antes de empezar de nuevo. Deuda actual: {money(debt)}.</small>
      </p>
      {error && <small className="due-post-error" role="alert">{error}</small>}
      <div className="revisar-actions">
        <button type="button" className="button-secondary" onClick={() => answer(true)}>{paid ? "Descontar" : "Sumar"}</button>
        <button type="button" className="button-secondary" onClick={() => answer(false)}>{paid ? "Ya descontado" : "Ya incluido"}</button>
      </div>
    </div>
  );
}

function GapRow({ gap, today, options, onDone }: {
  gap: UnrecordedGap;
  today: string;
  options: { value: string; label: string; emoji?: string }[];
  onDone: (message: string, undoable?: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const resto = formatMoney(gap.amountMinor, gap.currency);
  const save = () => {
    const minor = amount.trim() ? parseMoneyToMinor(amount, gap.currency) : gap.amountMinor;
    if (minor == null || minor <= 0) { setError("Escribe un monto mayor que cero."); return; }
    if (!categoryId) { setError("Elige una subcategoría."); return; }
    if (!store.distributeUnrecorded(gap.id, [{ categoryId, amountMinor: minor, note }])) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return; }
    setAmount(""); setNote(""); setError(null);
    if (minor >= gap.amountMinor) setEditing(false);
    onDone(`${formatMoney(minor, gap.currency)} repartidos de ${gap.name}.`, true);
  };
  return (
    <div className="revisar-gap">
      <p>
        <strong>{resto} sin registrar</strong>
        <small>{gap.kind === "card" ? `Alza de la deuda de ${gap.name}` : `Salidas de ${gap.name}`} antes del {dayMonthMaybeYear(gap.date, today)}, fecha del ajuste de saldo.</small>
      </p>
      {editing ? (
        <div className="revisar-gap-form">
          <label className="field">
            <span>Monto</span>
            <span className="input-affix"><b>{simboloDeMoneda(gap.currency)}</b>
              <input inputMode="decimal" value={amount} placeholder={(gap.amountMinor / 100).toFixed(2)} onChange={(event) => { setAmount(event.target.value); setError(null); }} aria-label={`Monto a repartir de ${gap.name}`} />
            </span>
          </label>
          <div className="field">
            <span>Subcategoría</span>
            <Select value={categoryId} placeholder="Elegir" ariaLabel="Subcategoría del gasto repartido" options={options} onChange={(value) => { setCategoryId(value); setError(null); }} />
          </div>
          <label className="field field-wide">
            <span>Nota <small>opcional</small></span>
            <input value={note} maxLength={72} placeholder="Ej. mercado de noviembre" onChange={(event) => setNote(event.target.value)} />
          </label>
          {error && <small className="due-post-error" role="alert">{error}</small>}
          <div className="revisar-actions">
            <button type="button" className="button-primary" onClick={save}>Guardar gasto</button>
            <button type="button" className="button-secondary" onClick={() => { setEditing(false); setError(null); }}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="revisar-actions">
          <button type="button" className="button-secondary" onClick={() => setEditing(true)}>Repartir</button>
          <button type="button" className="button-secondary" onClick={() => {
            if (store.settleUnrecorded(gap.checkpointId)) onDone(`Diferencia de ${gap.name} sin repartir.`, true);
            else setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.");
          }}>No repartir</button>
        </div>
      )}
    </div>
  );
}
