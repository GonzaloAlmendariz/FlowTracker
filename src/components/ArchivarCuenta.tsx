/* Archivar una cuenta (DEC-09): primero su saldo queda en cero. Se transfiere a
 * otra cuenta de la misma moneda o se declara que el banco ya la tiene en cero,
 * en el mismo guardado que la archiva. Las archivadas quedan en su lista: cada una
 * abre su hoja, donde se recupera, se elimina si no tiene movimientos o, si guarda
 * saldo de antes, se deja en cero. */
import { publishAviso } from "../account/session";
import { useState, type ReactNode } from "react";
import { todayISO } from "../data/dates";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { accountBalance } from "../data/selectors";
import { store } from "../state/useStore";
import { accountViews } from "../state/views";
import { accountInUse } from "../state/storeRules";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { iconComponentFor } from "../visual-kit/categoryVisual";
import { IconDelete, IconDisclosure } from "../visual-kit/icons";
import { FieldError } from "./FormFeedback";
import { Glifo } from "./Glifo";
import { Opcion } from "./HojaTarjeta";
import { HojaPie } from "./HojaPie";

export function ArchiveAccountForm({ doc, accountId, onCancel, onDone, archived = false, children }: {
  doc: ProfileDocument; accountId: string; onCancel: () => void; onDone: () => void;
  /** Ya estaba archivada, con saldo: solo falta su destino. */
  archived?: boolean; children?: ReactNode;
}) {
  const account = doc.accounts.find((item) => item.id === accountId);
  const balanceMinor = accountBalance(doc, accountId, todayISO());
  const others = accountViews(doc).filter((item) => item.id !== accountId && item.currency === account?.currency);
  /* Un saldo negativo no se puede transferir. */
  const targets = balanceMinor > 0 ? others : [];
  const [target, setTarget] = useState(targets[0]?.id ?? "");
  const [error, setError] = useState<string>();
  if (!account) return null;
  const settled = balanceMinor === 0;
  const archive = () => {
    if (store.removeAccount(accountId, settled ? undefined : target ? { transferTo: target } : { emptied: true })) {
      onDone();
      const moved = !settled && others.find((item) => item.id === target);
      publishAviso({ undo: true, message: archived ? moved ? `Saldo de ${account.name} transferido a ${moved.name}.` : `Saldo de ${account.name} guardado.`
        : moved ? `${account.name}: cuenta archivada y saldo transferido a ${moved.name}.` : `${account.name}: cuenta archivada.` });
    } else { setError(store.getSnapshot().notice?.message ?? "No se pudo archivar la cuenta."); store.clearNotice(); }
  };
  const pick = (id: string) => { setTarget(id); setError(undefined); };
  return (
    <div className="hoja-tarjeta archivar-cuenta">
      <div className="hoja-efecto-fila"><span>Saldo</span><strong>{formatMoney(balanceMinor, account.currency)}</strong></div>
      {!settled && (
        <section className="hoja-bloque">
          <h3 id="destino-del-saldo">Destino del saldo</h3>
          <div className="hoja-opciones" role="radiogroup" aria-labelledby="destino-del-saldo">
            {targets.map((item) => <Opcion key={item.id} on={target === item.id} onPick={() => pick(item.id)} title={item.name} hint="Transferencia de hoy" figure={`+${formatMoney(balanceMinor, account.currency)}`} />)}
            <Opcion on={target === ""} onPick={() => pick("")} title={`Saldo real ${formatMoney(0, account.currency)}`} hint="La diferencia no se registra como gasto ni ingreso" figure={`${balanceMinor > 0 ? "−" : "+"}${formatMoney(Math.abs(balanceMinor), account.currency)}`} />
          </div>
        </section>
      )}
      <FieldError id="archivar-error">{error}</FieldError>
      {children}
      <HojaPie>
        <button type="button" className="button-secondary" onClick={onCancel}>{archived ? "Recuperar" : "Conservar cuenta"}</button>
        <button type="button" className="button-primary" onClick={archive}>{archived ? (target ? "Transferir saldo" : "Guardar saldo") : !settled && target ? "Transferir y archivar" : "Archivar cuenta"}</button>
      </HojaPie>
    </div>
  );
}

/** La hoja de una cuenta archivada. */
export function ArchivedAccountDetail({ doc, accountId, onDone }: { doc: ProfileDocument; accountId: string; onDone: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const account = doc.accounts.find((item) => item.id === accountId);
  if (!account) return null;
  const balanceMinor = accountBalance(doc, accountId, todayISO());
  const recover = () => { if (store.restoreAccount(accountId)) { onDone(); publishAviso({ message: `${account.name}: cuenta recuperada.`, undo: true }); } };
  const remove = accountInUse(doc, accountId)
    ? <p className="detail-note">Sus movimientos siguen en el historial, por eso no se puede eliminar.</p>
    : deleting
      ? <InlineDeleteConfirmation ariaLabel={`Confirmar la eliminación de ${account.name}`} title={`¿Eliminar ${account.name}?`} confirmLabel="Eliminar"
          detail={balanceMinor === 0 ? "No tiene movimientos." : `No tiene movimientos. Su saldo de ${formatMoney(balanceMinor, account.currency)} deja de sumar en tus cuentas.`}
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            if (store.removeArchivedAccount(accountId)) { onDone(); publishAviso({ message: `${account.name}: cuenta eliminada.`, undo: true }); return; }
            const motivo = store.getSnapshot().notice?.message ?? "No se pudo eliminar.";
            store.clearNotice();
            return motivo;
          }} />
      : <div className="detail-actions"><button type="button" className="button-secondary is-danger" onClick={() => setDeleting(true)}><IconDelete size={15} /> Eliminar</button></div>;
  if (balanceMinor !== 0) return <ArchiveAccountForm doc={doc} accountId={accountId} archived onCancel={recover} onDone={onDone}>{remove}</ArchiveAccountForm>;
  return (
    <div className="hoja-tarjeta archivar-cuenta">
      <div className="hoja-efecto-fila"><span>Saldo</span><strong>{formatMoney(0, account.currency)}</strong></div>
      {remove}
      <HojaPie><button type="button" className="button-primary" onClick={recover}>Recuperar</button></HojaPie>
    </div>
  );
}

export function ArchivedAccounts({ doc, onOpen }: { doc: ProfileDocument; onOpen: (id: string) => void }) {
  const archived = doc.accounts.filter((account) => account.deletedAt == null && account.archived);
  if (!archived.length) return null;
  return (
    <details className="tarjeta-mas cuentas-archivadas">
      <summary><span>Cuentas archivadas <b>{archived.length}</b></span> <IconDisclosure size={16} aria-hidden="true" /></summary>
      <ul className="task-row-list">
        {archived.map((account) => {
          const Icon = iconComponentFor(account.iconKey);
          return (
          <li key={account.id} className="task-row-item">
            <button type="button" className="task-row category-row account-row" onClick={() => onOpen(account.id)} aria-haspopup="dialog">
              <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={account.emoji} fallback={<Icon size={16} />} /></span>
              <span className="task-row-name">{account.name}{account.bankName && account.bankName !== account.name && <small>{account.bankName}</small>}</span>
              <strong className="task-row-amount">{formatMoney(accountBalance(doc, account.id, todayISO()), account.currency)}</strong>
            </button>
          </li>
          );
        })}
      </ul>
    </details>
  );
}
