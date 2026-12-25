import { useEffect, useMemo, useState, type FormEvent } from "react";
import { mensajeParaLaPersona } from "../account/session";
import type { TransferMovement } from "../data/model";
import { useAtras } from "../lib/atras";
import { todayISO } from "../data/dates";
import { dayMonthMaybeYear } from "../data/format";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import {
  accountOptions,
  cardOptions,
  categoriasQueUsa,
  buildMovementInput,
  displayCategories,
  displayCategoryGroups,
  displayTransactions,
  instrumentOptions,
  type DisplayTx,
  type MovementForm
} from "../state/display";
import { store, useStore } from "../state/useStore";
import { personalSync } from "../sync/personal/controller";
import { usePersonalSync } from "../sync/personal/usePersonalSync";
import { IconAdd, IconDelete, IconEdit, IconInflow, IconOffline, IconOutflow, IconSync, IconTransfer } from "../visual-kit/icons";
import { FtMark } from "./Brand";
import { DateField } from "./DateField";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { Select } from "./Select";
import { StatusBanner, ToastNotice } from "./FeedbackPrimitives";
import { TransactionDialog } from "./TransactionDialog";
import { useSalida } from "../lib/salida";
import { conMoneda } from "../state/paymentChoices";

type CaptureTab = "movements" | "transfers";

const syncAfterChange = () => void personalSync.syncNow().catch(() => {});

export function MobileCapture() {
  const snapshot = useStore();
  const sync = usePersonalSync();
  const doc = snapshot.document;
  const [tab, setTab] = useState<CaptureTab>("movements");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<"income" | "expense">("expense");
  const [editing, setEditing] = useState<DisplayTx | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<TransferMovement | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; token?: number | null; tone?: "error" }>();
  const [pairingError, setPairingError] = useState<string>();

  useEffect(() => {
    void personalSync.init()
      .then(() => personalSync.acceptPairingHash())
      .catch((error) => {
        setPairingError(mensajeParaLaPersona(error, "No se pudo conectar este teléfono."));
      });
  }, []);

  const transactions = useMemo(() => displayTransactions(doc).slice(0, 50), [doc]);
  /* Al corregir, lo que el movimiento ya usa entra aunque esté archivado, y su
     tarjeta también: sin ella, corregir un consumo desde el teléfono obligaba a
     pasarlo a una cuenta. Registrar con tarjeta sigue siendo de la app entera. */
  const categories = useMemo(() => displayCategories(doc, categoriasQueUsa(editing)), [doc, editing]);
  const editAccounts = useMemo(() => accountOptions(doc, { accountId: editing?.accountId }), [doc, editing]);
  const editCards = useMemo(() => editing?.cardId ? cardOptions(doc, { cardId: editing.cardId }) : [], [doc, editing]);
  const groups = useMemo(() => displayCategoryGroups(doc), [doc]);
  const accounts = useMemo(() => accountOptions(doc), [doc]);
  /* Las dos cuentas de la transferencia que se corrige, también si una ya está archivada:
     sin ella su moneda se leía como soles. */
  const transferAccounts = useMemo(() => editingTransfer ? accountOptions(doc, { transferEdit: { fromId: editingTransfer.from.id, toId: editingTransfer.to.id } }) : accounts, [doc, accounts, editingTransfer]);
  const transfers = useMemo(() => doc.movements
    .filter((movement): movement is TransferMovement => movement.kind === "transfer" && movement.deletedAt == null)
    .sort((left, right) => right.date.localeCompare(left.date) || right.updatedAt - left.updatedAt)
    .slice(0, 50), [doc]);

  const openMovement = (type: "income" | "expense") => {
    setEditing(null);
    setDialogType(type);
    setDialogOpen(true);
  };

  const submitMovement = (form: MovementForm): string | null => {
    const input = buildMovementInput(form, doc, editing?.id);
    if ("error" in input) return input.error;
    const saved = editing ? store.editMovement(editing.id, input) : store.addMovement(input);
    if (!saved) return store.getSnapshot().notice?.message ?? "No se pudo guardar el movimiento.";
    setDialogOpen(false);
    setEditing(null);
    setToast({ message: editing ? "Movimiento actualizado en este teléfono." : "Movimiento guardado en este teléfono.", token: store.undoToken() });
    syncAfterChange();
    return null;
  };

  const remove = (id: string) => {
    if (!store.removeMovement(id)) {
      setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo eliminar.", tone: "error" });
      return;
    }
    setPendingDelete(null);
    setToast({ message: "Movimiento eliminado.", token: store.undoToken() });
    syncAfterChange();
  };

  /* El mismo «Deshacer» que en la app entera: deshace lo que dice el aviso. */
  const undo = (token: number | null) => {
    const undone = store.undoIf(token);
    setToast({ message: undone ? "Cambio deshecho." : store.getSnapshot().notice?.message ?? "No hay nada que deshacer." });
    if (undone) syncAfterChange();
  };

  if (!sync.configured || sync.phase === "pairing" || !sync.hydrated) {
    return (
      <main className="mobile-capture-gate">
        <FtMark aria-hidden="true" />
        <span className="eyebrow">FlowTracker móvil</span>
        <h1>{sync.phase === "pairing" ? "Conectando teléfono" : "Registro personal"}</h1>
        <p>{sync.configured ? "Descargando cuentas y categorías desde tu computadora." : "Abre el enlace privado generado en Ajustes › Respaldo de la computadora."}</p>
        {(pairingError || sync.phase === "error") && <StatusBanner tone="error">{pairingError ?? sync.message ?? "No se pudo conectar el teléfono."}</StatusBanner>}
        {sync.configured && <button className="button-primary" type="button" onClick={() => void personalSync.syncNow().catch(() => {})}><IconSync /> Reintentar</button>}
      </main>
    );
  }

  const nameOf = new Map([...doc.accounts, ...doc.creditCards, ...(doc.loans ?? []), ...(doc.juntas ?? []), ...doc.savingsGoals].map((place) => [place.id, place.name]));
  /* Aquí sólo se corrige lo que pasó entre cuentas propias: el pago de una
     tarjeta o el aporte a la casa se abrían como una transferencia entre dos
     cuentas y no se podían guardar. */
  const betweenAccounts = (transfer: TransferMovement) => !transfer.linkId && [transfer.from, transfer.to].every((side) => side.kind === "account" && (side.profileId == null || side.profileId === doc.profileId));
  return (
    <main className="mobile-capture-shell">
      <header className="mobile-capture-header">
        <div className="mobile-capture-brand"><FtMark aria-hidden="true" /><span><strong>FlowTracker</strong><small>{sync.profileName ?? "Perfil personal"}</small></span></div>
        <button className="mobile-sync-button" type="button" disabled={sync.phase === "syncing"} onClick={() => void personalSync.syncNow().catch(() => {})} aria-label="Sincronizar cambios ahora">
          {sync.phase === "offline" ? <IconOffline /> : <IconSync />}
          <span>{sync.phase === "syncing" ? "Enviando" : sync.pending ? `${sync.pending} ${sync.pending === 1 ? "pendiente" : "pendientes"}` : "Al día"}</span>
        </button>
      </header>

      {sync.phase === "offline" && <StatusBanner tone="info" icon={IconOffline}>Sin conexión. Los registros se envían al recuperar Internet.</StatusBanner>}
      {sync.phase === "error" && <StatusBanner tone="error" action={{ label: "Reintentar", onAction: () => void personalSync.syncNow().catch(() => {}) }}>{sync.message ?? "No se pudo sincronizar. Tus cambios siguen guardados."}</StatusBanner>}

      <section className="mobile-capture-intro">
        <span className="eyebrow">Registro personal</span>
        <h1>Nuevo movimiento</h1>
        <p>Las cuentas, las categorías y el presupuesto se editan en la computadora.</p>
      </section>

      <div className="mobile-capture-actions" aria-label="Registrar operación">
        <button type="button" className="capture-action income" onClick={() => openMovement("income")}><IconInflow /><span><strong>Ingreso</strong><small>Dinero que entra</small></span></button>
        <button type="button" className="capture-action expense" onClick={() => openMovement("expense")}><IconOutflow /><span><strong>Gasto</strong><small>Dinero que sale</small></span></button>
        <button type="button" className="capture-action transfer" disabled={accounts.length < 2} onClick={() => { setEditingTransfer(null); setTransferOpen(true); }}><IconTransfer /><span><strong>Transferencia</strong><small>{accounts.length < 2 ? "Requiere 2 cuentas" : "Entre tus cuentas"}</small></span></button>
      </div>

      <nav className="capture-tabs" aria-label="Operaciones del perfil">
        <button type="button" aria-current={tab === "movements" ? "page" : undefined} onClick={() => setTab("movements")}>Movimientos</button>
        <button type="button" aria-current={tab === "transfers" ? "page" : undefined} onClick={() => setTab("transfers")}>Transferencias</button>
      </nav>

      {tab === "movements" && (
        <section className="mobile-ledger" aria-labelledby="mobile-movements-title">
          <header><h2 id="mobile-movements-title">Últimos movimientos</h2><span>{transactions.length}</span></header>
          {transactions.length ? transactions.map((transaction) => (
            <article className="mobile-ledger-row" key={transaction.id}>
              <span className={`mobile-ledger-icon ${transaction.type}`} aria-hidden="true">{transaction.type === "income" ? <IconInflow /> : <IconOutflow />}</span>
              <div><strong>{transaction.description}</strong><small>{dayMonthMaybeYear(transaction.date)} · {transaction.paymentLabel ?? "Perfil personal"}</small></div>
              <strong className={transaction.type}>{transaction.type === "income" ? "+" : "−"}{formatMoney(Math.round(transaction.amount * 100), transaction.currency).replace("-", "")}</strong>
              <div className="mobile-row-actions">
                {/* La pierna de un gasto de la casa se corrige en la app entera, con las otras. */}
                {transaction.type !== "household" && !transaction.householdLabel && (
                  <button type="button" onClick={() => { setEditing(transaction); setDialogType(transaction.type === "income" ? "income" : "expense"); setDialogOpen(true); }} aria-label={`Editar ${transaction.description}`}><IconEdit /></button>
                )}
                {transaction.type !== "household" && (
                  <button type="button" onClick={() => setPendingDelete(transaction.id)} aria-label={`Eliminar ${transaction.description}`}><IconDelete /></button>
                )}
              </div>
              {pendingDelete === transaction.id && <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${transaction.description}`} title="¿Eliminar movimiento?" detail="También se elimina de la computadora al sincronizar." confirmLabel="Eliminar" onCancel={() => setPendingDelete(null)} onConfirm={() => remove(transaction.id)} />}
            </article>
          )) : <div className="capture-empty"><IconAdd /><strong>Aún no hay movimientos</strong><span>Los ingresos y gastos registrados aparecen aquí.</span></div>}
        </section>
      )}

      {tab === "transfers" && (
        <section className="mobile-ledger" aria-labelledby="mobile-transfers-title">
          <header><h2 id="mobile-transfers-title">Transferencias</h2><span>{transfers.length}</span></header>
          {transfers.length ? transfers.map((transfer) => (
            <article className="mobile-ledger-row transfer-row" key={transfer.id}>
              <span className="mobile-ledger-icon transfer" aria-hidden="true"><IconTransfer /></span>
              <div><strong>{nameOf.get(transfer.from.id) ?? "Origen"} → {nameOf.get(transfer.to.id) ?? "Destino"}</strong><small>{dayMonthMaybeYear(transfer.date)}{transfer.note ? ` · ${transfer.note}` : ""}</small></div>
              <strong>{formatMoney(transfer.amountMinor, doc.accounts.find((account) => account.id === transfer.from.id)?.currency ?? "PEN")}</strong>
              <div className="mobile-row-actions">
                {betweenAccounts(transfer) && <button type="button" onClick={() => { setEditingTransfer(transfer); setTransferOpen(true); }} aria-label="Editar transferencia"><IconEdit /></button>}
                <button type="button" onClick={() => setPendingDelete(transfer.id)} aria-label="Eliminar transferencia"><IconDelete /></button>
              </div>
              {pendingDelete === transfer.id && <InlineDeleteConfirmation ariaLabel="Confirmar eliminación de transferencia" title="¿Eliminar transferencia?" detail="Los saldos de origen y destino se recalcularán." confirmLabel="Eliminar" onCancel={() => setPendingDelete(null)} onConfirm={() => remove(transfer.id)} />}
            </article>
          )) : <div className="capture-empty"><IconTransfer /><strong>Aún no hay transferencias</strong><span>Las transferencias entre tus cuentas aparecen aquí.</span></div>}
        </section>
      )}

      <footer className="mobile-capture-foot"><IconOffline aria-hidden="true" /> Los datos se guardan cifrados y se consultan sin conexión.</footer>

      <TransactionDialog open={dialogOpen} categories={categories} categoryGroups={groups} accounts={editAccounts} cards={editCards} instruments={instrumentOptions(doc)} initialType={dialogType} initialMovement={editing} onClose={() => { setDialogOpen(false); setEditing(null); }} onSubmit={submitMovement} />
      <TransferDialog open={transferOpen} accounts={transferAccounts} initial={editingTransfer} onClose={() => { setTransferOpen(false); setEditingTransfer(null); }} onSaved={(message) => { setTransferOpen(false); setEditingTransfer(null); setToast({ message, token: store.undoToken() }); syncAfterChange(); }} />
      {toast && <ToastNotice message={toast.message} tone={toast.tone} action={toast.token != null ? { label: "Deshacer", onAction: () => undo(toast.token ?? null) } : undefined} onDismiss={() => setToast(undefined)} />}
    </main>
  );
}

function TransferDialog({ open, accounts, initial, onClose, onSaved }: {
  open: boolean;
  accounts: ReturnType<typeof accountOptions>;
  initial: TransferMovement | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [received, setReceived] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  /* Al cerrar, la hoja baja con lo que tenía escrito en vez de cortarse. */
  const { leaving } = useSalida(open);

  useEffect(() => {
    if (!open) return;
    const first = accounts[0]?.id ?? "";
    const second = accounts.find((account) => account.id !== first)?.id ?? "";
    setFrom(initial?.from.id ?? first);
    setTo(initial?.to.id ?? second);
    const sourceCurrency = accounts.find((account) => account.id === initial?.from.id)?.currency ?? "PEN";
    const targetCurrency = accounts.find((account) => account.id === initial?.to.id)?.currency ?? sourceCurrency;
    setAmount(initial ? String(initial.amountMinor / (sourceCurrency === "JPY" ? 1 : 100)) : "");
    setReceived(initial?.amountToMinor ? String(initial.amountToMinor / (targetCurrency === "JPY" ? 1 : 100)) : "");
    setDate(initial?.date ?? todayISO());
    setNote(initial?.note ?? "");
    setError("");
    // Sólo al abrir: una sincronización cambia `accounts` y vaciaba lo escrito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, open]);

  useAtras(open, onClose);
  if (!open && !leaving) return null;
  const selectedFrom = from || accounts[0]?.id || "";
  const selectedTo = to || accounts.find((account) => account.id !== selectedFrom)?.id || "";
  const fromCurrency = accounts.find((account) => account.id === selectedFrom)?.currency ?? "PEN";
  const toCurrency = accounts.find((account) => account.id === selectedTo)?.currency ?? fromCurrency;
  const crossCurrency = fromCurrency !== toCurrency;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amountMinor = parseMoneyToMinor(amount, fromCurrency);
    const amountToMinor = crossCurrency ? parseMoneyToMinor(received, toCurrency) : undefined;
    if (!selectedFrom || !selectedTo || selectedFrom === selectedTo) return setError("Elige dos cuentas distintas.");
    if (amountMinor == null || amountMinor <= 0) return setError("Ingresa un monto válido mayor que cero.");
    if (crossCurrency && (amountToMinor == null || amountToMinor <= 0)) return setError("Ingresa el monto recibido en la cuenta de destino.");
    const input = { kind: "transfer" as const, amountMinor, amountToMinor: amountToMinor ?? undefined, date, note: note.trim() || undefined, from: { kind: "account" as const, id: selectedFrom }, to: { kind: "account" as const, id: selectedTo } };
    const saved = initial ? store.editMovement(initial.id, input) : store.addMovement(input);
    if (!saved) return setError(store.getSnapshot().notice?.message ?? "No se pudo guardar la transferencia.");
    onSaved(initial ? "Transferencia actualizada en este teléfono." : "Transferencia guardada en este teléfono.");
  };
  const options = accounts.map((account) => ({ value: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji }));
  return (
    <div className={`dialog-backdrop${leaving ? " is-leaving" : ""}`} inert={leaving || undefined} onMouseDown={(event) => event.target === event.currentTarget && !leaving && onClose()}>
      <section className={`movement-dialog mobile-transfer-dialog${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-labelledby="mobile-transfer-title" aria-hidden={leaving || undefined}>
        <header className="dialog-header"><div><span className="eyebrow">Perfil personal</span><h2 id="mobile-transfer-title">{initial ? "Editar transferencia" : "Nueva transferencia"}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Cerrar transferencia">×</button></header>
        <form className="dialog-form" onSubmit={submit}>
          <div className="dialog-body">
            <label className="field"><span>Cuenta de origen</span><Select value={selectedFrom} onChange={setFrom} ariaLabel="Cuenta de origen" options={options} /></label>
            <label className="field"><span>Cuenta de destino</span><Select value={selectedTo} onChange={setTo} ariaLabel="Cuenta de destino" options={options} /></label>
            <label className="field"><span>Monto · {fromCurrency}</span><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(""); }} /></label>
            {crossCurrency && <label className="field"><span>Recibido · {toCurrency}</span><input inputMode="decimal" value={received} onChange={(event) => { setReceived(event.target.value); setError(""); }} /></label>}
            <label className="field"><span>Fecha</span><DateField value={date} onChange={setDate} ariaLabel="Fecha de la transferencia" /></label>
            <label className="field"><span>Nota <small>opcional</small></span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ej. pasar a ahorros" /></label>
            {error && <p className="field-message error" role="alert">{error}</p>}
          </div>
          <footer className="dialog-actions"><button className="button-secondary" type="button" onClick={onClose}>Cancelar</button><button className="button-primary" type="submit">Guardar transferencia</button></footer>
        </form>
      </section>
    </div>
  );
}
