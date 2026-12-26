/* Un gasto de la casa que alguien adelantó, editable entero (2026-10-03).
 *
 * Son tres piernas en dos libros —el gasto contra la caja, la reposición y la
 * salida de quien pagó—, así que no abre el diálogo común, que editaba una
 * sola: aquí monto, fecha, hora y nota cambian en las tres a la vez
 * (`editHouseholdAdvance`). El medio y la categoría no se tocan aquí; borrar
 * retira las tres (`removeMovement`). */
import { useId, useMemo, useState } from "react";
import { store } from "../state/useStore";
import { parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { todayISO } from "../data/dates";
import { DetailSheet } from "./TaskPrimitives";
import { DateField } from "./DateField";
import { TimeField } from "./TimeField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { AttachmentField } from "./AttachmentField";
import { sitioDelVoucher } from "./voucherDatos";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { HojaPie } from "./HojaPie";

export function HouseAdvanceSheet({ movementId, currency = "PEN", onClose, onDone }: { movementId: string | null; currency?: string; onClose: () => void; onDone: (message: string, removedVouchers?: readonly string[]) => void }) {
  return (
    <DetailSheet open={Boolean(movementId)} title="Gasto de la casa" onClose={onClose}>
      {movementId && <HouseAdvanceForm key={movementId} movementId={movementId} currency={currency} onDone={onDone} />}
    </DetailSheet>
  );
}

function HouseAdvanceForm({ movementId, currency, onDone }: { movementId: string; currency: string; onDone: (message: string, removedVouchers?: readonly string[]) => void }) {
  const formId = useId();
  const leg = store.getSnapshot().document.movements.find((movement) => movement.id === movementId);
  const [amount, setAmount] = useState(leg ? (leg.amountMinor / 100).toFixed(2) : "");
  const [date, setDate] = useState(leg?.date ?? todayISO());
  const [time, setTime] = useState(leg?.time ?? "");
  const [note, setNote] = useState(leg?.note ?? "");
  const [error, setError] = useState<string>();
  const [removed, setRemoved] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sitio = useMemo(() => sitioDelVoucher(store.getSnapshot().document.profileId, movementId), [movementId]);
  const enLosDos = store.houseIsOpen(movementId);
  if (!leg) return null;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (!minor || minor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    if (store.editHouseholdAdvance({ movementId, amountMinor: minor, date, time: time || undefined, note })) onDone(`Gasto de la casa actualizado en ${enLosDos ? "los dos perfiles" : "tu perfil"}.`, removed);
    else setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el gasto.");
  };

  return (
    <form className="panel-form house-detail" onSubmit={submit}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
      </label>
      <div className="field">
        <span>Fecha</span>
        <DateField value={date} onChange={setDate} ariaLabel="Fecha del gasto" />
      </div>
      <div className="field">
        <span>Hora <small>opcional</small></span>
        <TimeField value={time} onChange={setTime} ariaLabel="Hora del gasto" />
      </div>
      <label className="field">
        <span>Nota <small>opcional</small></span>
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={72} placeholder="Ej. mercado" />
      </label>
      <AttachmentField profileId={sitio.profileId} movementId={sitio.movementId} pending={[]} onPendingChange={() => {}} removed={removed} onRemove={(id) => setRemoved((ids) => [...ids, id])} />
      <FieldError id={`${formId}-error`}>{error}</FieldError>
      {confirmDelete ? (
        <InlineDeleteConfirmation ariaLabel="Confirmar eliminación del gasto de la casa" title="¿Eliminar este gasto de la casa?" detail="Se elimina de la casa y de tu perfil personal."
          confirmLabel="Eliminar" onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { if (store.removeMovement(movementId)) onDone(`Gasto de la casa eliminado de ${enLosDos ? "los dos perfiles" : "tu perfil"}.`); else setError(store.getSnapshot().notice?.message ?? "No se pudo eliminar el gasto."); }} />
      ) : (
        <>
          <div className="house-actions"><button type="button" className="button-danger" onClick={() => setConfirmDelete(true)}>Eliminar gasto</button></div>
          <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
        </>
      )}
    </form>
  );
}
