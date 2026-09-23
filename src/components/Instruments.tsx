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
import { IconAdd, IconDelete } from "../visual-kit/icons";
import { Select } from "./Select";
import { EmojiField } from "./EmojiField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T) => r.deletedAt == null && !r.archived;

const KIND_LABEL: Record<InstrumentKind, string> = {
  wallet: "Billetera digital",
  transfer: "Transferencia",
  card: "Tarjeta de débito",
  cash: "Efectivo",
  other: "Otro"
};
const KIND_OPTIONS = (Object.keys(KIND_LABEL) as InstrumentKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));

/* Revamp F6: tres fichas de conteo y filas con dos íconos sueltos. Ahora la
 * LISTA dice de qué cuenta sale cada medio, y tocarlo abre su pantalla para
 * editarlo o retirarlo. Los que no saben de qué cuenta salen lo dicen en su
 * fila, en vez de un «2 de 5» que había que descifrar. */
export function InstrumentsView({ doc }: { doc: ProfileDocument }) {
  const instruments = (doc.paymentInstruments ?? []).filter(live);
  const accounts = accountViews(doc);
  const [adding, setAdding] = useState(false);
  const [screen, setScreen] = useState<{ id: string; confirming: boolean } | null>(null);
  const open = instruments.find((instrument) => instrument.id === screen?.id);

  return (
    <div className="domain-view accounts-view" id="accounts-panel" role="tabpanel" aria-label="Medios de pago">
      <DomainPanel>
        <PanelHeading title="Medios de pago">
          <div className="panel-actions">
            <button id="new-instrument" className="pill-button primary" onClick={() => setAdding(true)} aria-haspopup="dialog">
              <IconAdd size={15} /> Nuevo medio
            </button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          {instruments.length ? (
            <ul className="task-row-list instrument-list">
              {instruments.map((instrument) => {
                const account = accounts.find((candidate) => candidate.id === instrument.accountId);
                return (
                  <li key={instrument.id} className="task-row-item">
                    <button type="button" className="task-row category-row instrument-row" onClick={() => setScreen({ id: instrument.id, confirming: false })}>
                      <span className="task-row-glyph" aria-hidden="true">{instrument.emoji ?? "•"}</span>
                      <span className="task-row-name">{instrument.name}<small>{[KIND_LABEL[instrument.kind], instrument.issuerName].filter(Boolean).join(" · ")}</small></span>
                      {/* «Sin cuenta asociada» en el efectivo se leería como algo por
                          declarar, y no lo es: la plata en la mano no sale de ninguna cuenta. */}
                      <span className="task-row-meta">
                        {account
                          ? <span>Sale de {account.name}</span>
                          : instrument.kind === "cash"
                            ? <span>No sale de ninguna cuenta</span>
                            : <span className="tone-bad">Sin cuenta asociada: tócalo para decir de cuál sale</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="panel-empty">
              <strong>Aún no hay medios de pago</strong>
              <span>Agrega Yape, Plin, tu tarjeta de débito o efectivo, y di de qué cuenta sale el dinero de cada uno.</span>
            </div>
          )}
        </div>
      </DomainPanel>

      <DetailSheet open={adding} title="Nuevo medio de pago" onClose={() => setAdding(false)}><InstrumentForm accounts={accounts} onDone={() => setAdding(false)} /></DetailSheet>
      <DetailSheet open={Boolean(open)} title={open ? `Editar ${open.name}` : ""} onClose={() => setScreen(null)}>
        {open && (
          <div className="instrument-detail">
            <InstrumentForm key={open.id} accounts={accounts} instrument={open} onDone={() => setScreen(null)} />
            {screen?.confirming ? (
              <InlineDeleteConfirmation
                ariaLabel={`Confirmar retiro de ${open.name}`}
                title="¿Retirar este medio?"
                detail="Solo puede retirarse si ningún movimiento lo usa todavía."
                confirmLabel="Retirar medio"
                onCancel={() => setScreen({ id: open.id, confirming: false })}
                onConfirm={() => { if (store.removeInstrument(open.id)) setScreen(null); }}
              />
            ) : (
              <div className="detail-actions">
                <button className="button-secondary is-danger" type="button" onClick={() => setScreen({ id: open.id, confirming: true })}><IconDelete size={15} /> Retirar medio</button>
              </div>
            )}
          </div>
        )}
      </DetailSheet>
    </div>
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
