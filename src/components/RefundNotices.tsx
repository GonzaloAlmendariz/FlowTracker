/* Devoluciones entre contactos (Gonzalo, 2026-12-24): lo que alguien dice haber
 * recibido de mí y espera mi respuesta, y lo que envié y se rechazó. Va arriba de
 * Inicio, en mi perfil y en el de la casa. Nada se registra hasta aceptarlo. */
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { account } from "../account/controller";
import { todayISO } from "../data/dates";
import { dayMonthMaybeYear } from "../data/format";
import type { ProfileDocument, RefundNotice } from "../data/model";
import { formatMoney } from "../data/money";
import { deviceOwnerId, houseOf } from "../data/ownership";
import { refundNoticesFor, rejectedRefundNotices } from "../data/refundNotices";
import { accountOptions, displayCategories } from "../state/display";
import { conMoneda } from "../state/paymentChoices";
import { store, useStore } from "../state/useStore";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { Select } from "./Select";
import { DetailSheet } from "./TaskPrimitives";

export function RefundNotices({ onNotify, onOpenRefund }: { onNotify: (message: string) => void; /** Abrir el reembolso rechazado, en el perfil personal. */ onOpenRefund?: (movementId: string) => void }) {
  const { registry, document: doc } = useStore();
  // Lo que llega de la otra persona se guarda en la casa aunque esté abierto mi perfil.
  const synced = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot).lastSyncedAt;
  const [openId, setOpenId] = useState<string>();
  const me = deviceOwnerId(registry);
  const { pending, rejected } = useMemo(() => {
    void synced;
    const shared = me ? houseOf(registry, me) : undefined;
    const house = !shared ? undefined : shared.id === doc.profileId ? doc : store.documentOf(shared.id);
    return me && house ? { pending: refundNoticesFor(house, me), rejected: rejectedRefundNotices(house, me) } : { pending: [], rejected: [] };
  }, [me, registry, doc, synced]);
  const nameOf = (id: string) => registry.profiles.find((profile) => profile.id === id)?.name.trim() || "Tu contacto";
  const [shown, setShown] = useState<RefundNotice>();
  const open = pending.find((notice) => notice.id === openId);
  if (open && open !== shown) setShown(open);
  const mine = me ? (me === doc.profileId ? doc : store.documentOf(me)) : undefined;
  return (
    <>
      {pending.map((notice) => (
        <section key={notice.id} className="por-anotar-aviso" aria-label="Devolución por aceptar">
          <p><strong>Devolución por aceptar</strong><span>{formatMoney(notice.amountMinor, notice.currency)} a {nameOf(notice.fromProfileId)} por {notice.label}</span></p>
          <button type="button" className="button-secondary" aria-haspopup="dialog" onClick={() => setOpenId(notice.id)}>Revisar</button>
        </section>
      ))}
      {rejected.map((notice) => {
        const refund = onOpenRefund && doc.movements.find((movement) => movement.kind === "expense" && movement.refundNoticeId === notice.id && movement.deletedAt == null);
        return (
        <section key={notice.id} className="por-anotar-aviso" aria-label="Devolución rechazada">
          <p><strong>Devolución rechazada</strong><span>{formatMoney(notice.amountMinor, notice.currency)} de {nameOf(notice.toProfileId)} por {notice.label}</span></p>
          <button type="button" className="button-secondary" onClick={() => { if (store.closeRefundNotice(notice.id) && refund) onOpenRefund(refund.id); }}>{refund ? "Revisar" : "Entendido"}</button>
        </section>
        );
      })}
      <DetailSheet full open={Boolean(open)} title="Devolución por aceptar" onClose={() => setOpenId(undefined)}>
        {shown && mine && <AnswerForm key={shown.id} notice={shown} doc={mine} from={nameOf(shown.fromProfileId)} onDone={(message) => { setOpenId(undefined); onNotify(message); }} />}
      </DetailSheet>
    </>
  );
}

function AnswerForm({ notice, doc, from, onDone }: { notice: RefundNotice; doc: ProfileDocument; from: string; onDone: (message: string) => void }) {
  const formId = useId();
  const accounts = accountOptions(doc).filter((option) => option.currency === notice.currency);
  const categories = displayCategories(doc).filter((category) => !category.isIncome);
  const [recorded, setRecorded] = useState(false);
  const [accountId, setAccountId] = useState(accounts.length === 1 ? accounts[0]!.id : "");
  const [categoryId, setCategoryId] = useState("");
  const [errors, setErrors] = useState<{ account?: string; category?: string; save?: string }>({});
  const failed = () => setErrors({ save: store.getSnapshot().notice?.message ?? "No se pudo guardar la respuesta." });
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const missing = recorded ? {} : { ...(accountId ? {} : { account: "Elige la cuenta de salida." }), ...(categoryId ? {} : { category: "Elige una subcategoría." }) };
    setErrors(missing);
    if (Object.keys(missing).length) { window.requestAnimationFrame(() => focusFirstInvalid(form)); return; }
    if (store.answerRefundNotice(notice.id, recorded ? { accept: true } : { accept: true, accountId, categoryId })) onDone(recorded ? "Devolución aceptada." : "Devolución aceptada y registrada en tu perfil."); else failed();
  };
  const facts: [string, string][] = [["Devuelto a", from], ["Gasto", notice.label], ["Fecha", dayMonthMaybeYear(notice.date, todayISO())]];
  return (
    <form className="limit-sheet refund-notice" onSubmit={submit} noValidate>
      <p className="refund-notice-amount">{formatMoney(notice.amountMinor, notice.currency)}</p>
      <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="field">
        <span id={`${formId}-record`}>Registro en tu perfil</span>
        <div className="house-seg household-part-mode" role="group" aria-labelledby={`${formId}-record`}>
          {([["Nuevo gasto", false], ["Ya registrado", true]] as const).map(([label, value]) => (
            <button key={label} type="button" aria-pressed={recorded === value} onClick={() => { setRecorded(value); setErrors({}); }}>{label}</button>
          ))}
        </div>
      </div>
      {!recorded && <>
        <div className={`field ${errors.account ? "is-error" : ""}`.trim()}>
          <span>Cuenta de salida</span>
          <Select value={accountId} onChange={(id) => { setAccountId(id); setErrors({ ...errors, account: undefined }); }} ariaLabel="Cuenta de salida" placeholder="Elegir" invalid={Boolean(errors.account)} describedBy={errors.account ? `${formId}-account` : undefined}
            options={accounts.map((option) => ({ value: option.id, label: conMoneda(option.name, option.currency), emoji: option.emoji }))} />
          <FieldError id={`${formId}-account`}>{errors.account}</FieldError>
        </div>
        <div className={`field ${errors.category ? "is-error" : ""}`.trim()}>
          <span>Subcategoría</span>
          <Select value={categoryId} onChange={(id) => { setCategoryId(id); setErrors({ ...errors, category: undefined }); }} ariaLabel="Subcategoría" placeholder="Elegir" invalid={Boolean(errors.category)} describedBy={errors.category ? `${formId}-category` : undefined}
            options={categories.map((category) => ({ value: category.id, label: category.name, emoji: category.emoji }))} />
          <FieldError id={`${formId}-category`}>{errors.category}</FieldError>
        </div>
      </>}
      {errors.save && <p className="form-error" role="alert">{errors.save}</p>}
      <div className="detail-actions limit-actions">
        <button type="button" className="button-secondary" onClick={() => { if (store.answerRefundNotice(notice.id, { accept: false })) onDone("Devolución rechazada."); else failed(); }}>Rechazar</button>
        <button type="submit" className="button-primary">Aceptar</button>
      </div>
    </form>
  );
}
