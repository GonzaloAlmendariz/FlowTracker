/* Archivar una cuenta (DEC-09): primero su saldo queda en cero. Se transfiere a
 * otra cuenta de la misma moneda o se declara que el banco ya la tiene en cero,
 * en el mismo guardado que la archiva. Las archivadas quedan en su lista, con
 * «Recuperar». */
import { useState } from "react";
import { todayISO } from "../data/dates";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { accountBalance } from "../data/selectors";
import { store } from "../state/useStore";
import { accountViews } from "../state/views";
import { IconDisclosure } from "../visual-kit/icons";
import { FieldError } from "./FormFeedback";
import { Glifo } from "./Glifo";
import { Opcion } from "./HojaTarjeta";
import { HojaPie } from "./HojaPie";

export function ArchiveAccountForm({ doc, accountId, onCancel, onDone }: { doc: ProfileDocument; accountId: string; onCancel: () => void; onDone: () => void }) {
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
    if (store.removeAccount(accountId, settled ? undefined : target ? { transferTo: target } : { emptied: true })) onDone();
    else { setError(store.getSnapshot().notice?.message ?? "No se pudo archivar la cuenta."); store.clearNotice(); }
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
      <HojaPie>
        <button type="button" className="button-secondary" onClick={onCancel}>Conservar cuenta</button>
        <button type="button" className="button-primary" onClick={archive}>{!settled && target ? "Transferir y archivar" : "Archivar cuenta"}</button>
      </HojaPie>
    </div>
  );
}

export function ArchivedAccounts({ doc }: { doc: ProfileDocument }) {
  const archived = doc.accounts.filter((account) => account.deletedAt == null && account.archived);
  if (!archived.length) return null;
  return (
    <details className="tarjeta-mas cuentas-archivadas">
      <summary><span>Cuentas archivadas <b>{archived.length}</b></span> <IconDisclosure size={16} aria-hidden="true" /></summary>
      <ul className="task-row-list">
        {archived.map((account) => (
          <li key={account.id} className="task-row-item">
            <div className="cuenta-archivada">
              <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={account.emoji} /></span>
              <span className="task-row-name">{account.name}{account.bankName && account.bankName !== account.name && <small>{account.bankName}</small>}</span>
              <strong className="task-row-amount">{formatMoney(accountBalance(doc, account.id), account.currency)}</strong>
              <button type="button" className="button-secondary" onClick={() => store.restoreAccount(account.id)} aria-label={`Recuperar ${account.name}`}>Recuperar</button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
