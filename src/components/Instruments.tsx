import { DetailSheet } from "./TaskPrimitives";
// Cuentas › Medios. A payment instrument is HOW money moves, not WHERE it lives.
// Yape and Llave are wallets operated by a bank; Plin is an interbank rail you use
// from your own account. None of them is a bank, and none is an account — so the app
// ships no fixed catalogue: the user declares which instrument draws from which
// account, and every breakdown reads that relation instead of assuming it.

import { publishAviso } from "../account/session";
import { useId, useState } from "react";
import { motivoDelRechazo, store } from "../state/useStore";
import { instrumentInUse } from "../state/storeRules";
import { accountViews } from "../state/views";
import type { InstrumentKind, PaymentInstrument, ProfileDocument } from "../data/model";
import { IconAdd, IconDelete, IconOpen, IconWallet } from "../visual-kit/icons";
import { Select } from "./Select";
import { IconField } from "./IconField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelHeading, PanelEmpty } from "./ProductPrimitives";
import { Glifo } from "./Glifo";
import { conMoneda } from "../state/paymentChoices";
import { HojaPie } from "./HojaPie";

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
  /* Agrupados por la cuenta de la que sale el dinero, que es lo que se declara
     aquí: primero los que todavía no lo dicen. El efectivo no sale de ninguna
     cuenta y no es algo por declarar. */
  const accountOf = (instrument: (typeof instruments)[number]) => accounts.find((account) => account.id === instrument.accountId);
  const groups = [
    { key: "sin-cuenta", title: "Sin cuenta asociada", note: "Cuenta pendiente", pending: true, items: instruments.filter((item) => !accountOf(item) && item.kind !== "cash") },
    ...accounts.map((account) => ({ key: account.id, title: account.name, note: account.bankName && account.bankName !== account.name ? account.bankName : undefined, pending: false, items: instruments.filter((item) => accountOf(item)?.id === account.id) })),
    { key: "efectivo", title: "Billetes y monedas", note: "Sin cuenta", pending: false, items: instruments.filter((item) => !accountOf(item) && item.kind === "cash") }
  ].filter((group) => group.items.length > 0);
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
            <div className="medios-grupos">{groups.map((group) => (
              <section key={group.key} className="cuenta-grupo" aria-label={group.title}>
                <header className="cuenta-grupo-cabeza"><h3>{group.title}</h3>{group.note && <span className={group.pending ? "tone-bad" : undefined}>{group.note}</span>}</header>
                <ul className="task-row-list instrument-list">
                  {group.items.map((instrument) => {
                    const kind = KIND_LABEL[instrument.kind];
                    const detail = [kind === instrument.name ? undefined : kind, instrument.issuerName === instrument.name ? undefined : instrument.issuerName].filter(Boolean).join(", ");
                    return (
                      <li key={instrument.id} className="task-row-item">
                        <button type="button" className="task-row category-row instrument-row" data-medio={instrument.kind} onClick={() => setScreen({ id: instrument.id, confirming: false })}>
                          <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={instrument.emoji} fallback={<IconWallet size={16} />} /></span>
                          <span className="task-row-name">{instrument.name}{detail && <small>{detail}</small>}</span>
                          {group.pending ? <span className="medio-accion">Elegir cuenta</span> : <IconOpen size={15} aria-hidden="true" className="medio-abre" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}</div>
          ) : (
            <PanelEmpty title="Sin medios de pago" detail="Yape, Plin, tarjeta de débito o efectivo, cada uno con su cuenta." />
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
                detail="Deja de aparecer al registrar."
                confirmLabel="Retirar medio"
                onCancel={() => setScreen({ id: open.id, confirming: false })}
                onConfirm={() => { if (store.removeInstrument(open.id)) { setScreen(null); publishAviso({ message: `${open.name}: medio de pago retirado.`, undo: true }); } else return motivoDelRechazo("No se pudo retirar el medio."); }}
              />
            ) : (
              <div className="detail-actions">
                {instrumentInUse(doc, open.id) && <p className="detail-note">Tiene movimientos, por eso no se puede retirar. Puedes cambiarle el nombre.</p>}
                <button className="button-secondary is-danger" type="button" disabled={instrumentInUse(doc, open.id)} onClick={() => setScreen({ id: open.id, confirming: true })}><IconDelete size={15} /> Retirar medio</button>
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
        <span>Cuenta de origen <small>opcional</small></span>
        <Select
          value={accountId}
          onChange={setAccountId}
          ariaLabel={`Cuenta de origen de ${name || "el medio"}`}
          options={[{ value: "", label: "Sin asociar" }, ...accounts.map((account) => ({ value: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji }))]}
        />
      </label>
      <label className="field">
        <span>Operado por <small>opcional</small></span>
        <input value={issuer} onChange={(event) => setIssuer(event.target.value)} placeholder="Ej. BCP, Interbank" aria-label="Banco o entidad que opera el medio" />
      </label>
      <IconField label="Ícono del medio" value={emoji} onChange={setEmoji} />
      <HojaPie><button className="button-primary" type="submit">{instrument ? "Guardar medio" : "Crear medio"}</button></HojaPie>
    </form>
  );
}
