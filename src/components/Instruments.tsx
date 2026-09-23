import { DetailSheet } from "./TaskPrimitives";
// Cuentas › Medios. A payment instrument is HOW money moves, not WHERE it lives.
// Yape and Llave are wallets operated by a bank; Plin is an interbank rail you use
// from your own account. None of them is a bank, and none is an account — so the app
// ships no fixed catalogue: the user declares which instrument draws from which
// account, and every breakdown reads that relation instead of assuming it.

import { useId, useState } from "react";
import { store } from "../state/useStore";
import { accountViews } from "../state/views";
import type { InstrumentKind, PaymentInstrument, ProfileDocument } from "../data/model";
import { IconAdd, IconDelete, IconTune } from "../visual-kit/icons";
import { KpiTile } from "./KpiTile";
import { Select } from "./Select";
import { EmojiField } from "./EmojiField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { namesOfCounted } from "../data/format";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T) => r.deletedAt == null && !r.archived;

const KIND_LABEL: Record<InstrumentKind, string> = {
  wallet: "Billetera digital",
  transfer: "Transferencia",
  card: "Tarjeta de débito",
  cash: "Efectivo",
  other: "Otro"
};
const KIND_OPTIONS = (Object.keys(KIND_LABEL) as InstrumentKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));

export function InstrumentsView({ doc }: { doc: ProfileDocument }) {
  const instruments = (doc.paymentInstruments ?? []).filter(live);
  const accounts = accountViews(doc);
  const [adding, setAdding] = useState(false);
  /* El efectivo NO sale de una cuenta, y nunca va a salir: contarlo entre los
     que «saben de qué cuenta sale el dinero» convierte una imposibilidad en un
     pendiente. Medido con el libro de prueba de la demo: «2 de 6» con seis medios,
     de los que Efectivo es uno — sólo cuatro pueden tener cuenta, así que la
     cifra pedía dos declaraciones que no existen. */
  const puedenTenerCuenta = instruments.filter((instrument) => instrument.kind !== "cash");
  const linked = puedenTenerCuenta.filter((instrument) => instrument.accountId).length;
  const billeteras = instruments.filter((instrument) => instrument.kind === "wallet");

  return (
    <div className="domain-view" id="accounts-panel" role="tabpanel" aria-label="Medios de pago de Cuentas">
      <div className="domain-kpis">
        <KpiTile label="Medios activos" value={String(instruments.length)} detail={namesOfCounted(instruments.map((instrument) => instrument.name), "Todavía no declaras ningún medio")} />
        <KpiTile label="Con cuenta asociada" value={`${linked} de ${puedenTenerCuenta.length}`} detail="Saben de qué cuenta sale el dinero. El efectivo no cuenta: no sale de ninguna." />
        <KpiTile label="Billeteras" value={String(billeteras.length)} detail={namesOfCounted(billeteras.map((wallet) => wallet.name), "Todavía no declaras ninguna billetera")} />
      </div>

      <DomainPanel>
        <PanelHeading title="Cómo pagas">
          <div className="panel-actions">
            <button id="new-instrument" className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(true)}>
              {<><IconAdd size={15} /> Nuevo medio</>}
            </button>
          </div>
        </PanelHeading>
        <DetailSheet open={adding} title="Nuevo medio de pago" onClose={() => setAdding(false)}><InstrumentForm accounts={accounts} onDone={() => setAdding(false)} /></DetailSheet>
        <div className="panel-body">
          {instruments.length ? (
            <div className="instrument-list">
              {instruments.map((instrument) => (
                <InstrumentRow key={instrument.id} instrument={instrument} accounts={accounts} />
              ))}
            </div>
          ) : (
            <div className="panel-empty">
              <strong>Aún no hay medios de pago</strong>
              <span>Agrega Yape, Plin, tu tarjeta de débito o efectivo, y di de qué cuenta sale el dinero de cada uno.</span>
            </div>
          )}
        </div>
      </DomainPanel>
    </div>
  );
}

function InstrumentRow({ instrument, accounts }: { instrument: PaymentInstrument; accounts: ReturnType<typeof accountViews> }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const account = accounts.find((candidate) => candidate.id === instrument.accountId);

  return (
    <article className="instrument-row">
      <header>
        <span className="instrument-name">
          {instrument.emoji && <span aria-hidden="true">{instrument.emoji} </span>}
          <strong>{instrument.name}</strong>
        </span>
        <span className="instrument-kind">{KIND_LABEL[instrument.kind]}</span>
      </header>
      <footer className="instrument-meta">
        {/* «Sin cuenta asociada» en el efectivo se lee como algo por declarar,
            y no lo es: la plata en la mano no sale de ninguna cuenta. */}
        {account
          ? <span className="instrument-account">Sale de {account.name}</span>
          : instrument.kind === "cash"
            ? <span className="instrument-account">No sale de ninguna cuenta</span>
            : <span className="instrument-unlinked">Sin cuenta asociada</span>}
        {instrument.issuerName && <span>{instrument.issuerName}</span>}
        <button
          className="row-action"
          onClick={() => setEditing(true)}
          aria-haspopup="dialog"
          aria-label={`Editar ${instrument.name}`}
        ><IconTune size={15} /></button>
        <button
          id={`remove-instrument-${instrument.id}`}
          className="row-action"
          onClick={() => setConfirming(true)}
          aria-label={`Retirar ${instrument.name}`}
        ><IconDelete size={15} /></button>
      </footer>
      <DetailSheet open={editing} title={`Editar ${instrument.name}`} onClose={() => setEditing(false)}><InstrumentForm accounts={accounts} instrument={instrument} onDone={() => setEditing(false)} /></DetailSheet>
      {confirming && (
        <InlineDeleteConfirmation
          ariaLabel={`Confirmar retiro de ${instrument.name}`}
          title="¿Retirar este medio?"
          detail="Solo puede retirarse si ningún movimiento lo usa todavía."
          confirmLabel="Retirar medio"
          onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => document.getElementById(`remove-instrument-${instrument.id}`)?.focus()); }}
          onConfirm={() => {
            const removed = store.removeInstrument(instrument.id);
            if (removed) setConfirming(false);
            window.requestAnimationFrame(() => document.getElementById(removed ? "new-instrument" : `remove-instrument-${instrument.id}`)?.focus());
          }}
        />
      )}
    </article>
  );
}

function InstrumentForm({ accounts, instrument, onDone }: {
  accounts: ReturnType<typeof accountViews>;
  instrument?: PaymentInstrument;
  onDone: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(instrument?.name ?? "");
  const [kind, setKind] = useState<InstrumentKind>(instrument?.kind ?? "wallet");
  const [accountId, setAccountId] = useState(instrument?.accountId ?? "");
  const [issuer, setIssuer] = useState(instrument?.issuerName ?? "");
  const [emoji, setEmoji] = useState(instrument?.emoji ?? "📲");
  const [error, setError] = useState<string | undefined>(undefined);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Escribe un nombre para el medio.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertInstrument({
      id: instrument?.id,
      name: name.trim(),
      kind,
      accountId: accountId || undefined,
      issuerName: issuer.trim() || undefined,
      legacyMedium: instrument?.legacyMedium,
      colorRole: instrument?.colorRole,
      iconKey: instrument?.iconKey,
      emoji: emoji || undefined
    });
    if (!saved) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el medio.");
      return;
    }
    setError(undefined);
    onDone();
  };

  return (
    <form className="inline-category-form panel-form instrument-form" onSubmit={submit}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Nombre</span>
        <input
          autoFocus
          value={name}
          onChange={(event) => { setName(event.target.value); setError(undefined); }}
          placeholder="Ej. Yape, Llave, Plin"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${formId}-error` : undefined}
        />
        <FieldError id={`${formId}-error`}>{error}</FieldError>
      </label>
      <label className="field">
        <span>Tipo</span>
        <Select value={kind} onChange={(value) => setKind(value as InstrumentKind)} ariaLabel="Tipo de medio de pago" options={KIND_OPTIONS} />
      </label>
      <label className="field">
        <span>Sale de la cuenta <small>opcional</small></span>
        <Select
          value={accountId}
          onChange={setAccountId}
          ariaLabel={`Cuenta que fondea ${name || "el medio"}`}
          options={[{ value: "", label: "Sin asociar" }, ...accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currency}`, emoji: account.emoji }))]}
        />
      </label>
      <label className="field">
        <span>Operado por <small>opcional</small></span>
        <input value={issuer} onChange={(event) => setIssuer(event.target.value)} placeholder="Ej. BCP, Interbank" aria-label="Banco o entidad que opera el medio" />
      </label>
      <EmojiField label="Emoji" value={emoji} onChange={setEmoji} />
      <button className="button-primary" type="submit">{instrument ? "Guardar medio" : "Crear medio"}</button>
    </form>
  );
}
