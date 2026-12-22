/* Inicio › primeros pasos (2026-12-21): cuánta plata tienes hoy y si pagas con
 * Yape o Plin desde esa cuenta. Se responde una vez y desaparece; "Ahora no"
 * deja en su lugar lo gastado hoy, sin un saldo que nadie declaró.
 * Cuándo toca lo decide `data/firstSteps`; aquí sólo se dibuja y se guarda. */

import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { account } from "../account/controller";
import { firstStepsForm, firstStepsStage, spentToday, type FirstStepsStage } from "../data/firstSteps";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import type { Account, ProfileDocument } from "../data/model";
import { store } from "../state/useStore";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { SettingRow, Toggle } from "./ProductPrimitives";
import { IconWallet } from "../visual-kit/icons";

/** La etapa, sólo cuando la cuenta ya se puso al día en este aparato: antes de
 *  la primera sincronización el perfil es el sembrado, y a quien ya usa la app
 *  se le preguntaría por un perfil que está por desaparecer. */
export function useFirstStepsStage(doc: ProfileDocument): FirstStepsStage | null {
  const cuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const synced = cuenta.phase === "ready" || cuenta.lastSyncedAt != null;
  return synced ? firstStepsStage(doc) : null;
}

const labelOf = (row: Account) => (row.kind === "cash" ? "En efectivo" : row.id === "acc-bank" && row.name === "Mi cuenta" ? "En tu cuenta del banco" : `En ${row.name}`);

export function FirstSteps({ doc, stage, today }: { doc: ProfileDocument; stage: FirstStepsStage; today: string }) {
  const [answering, setAnswering] = useState(false);
  if (stage === "ask" || answering) return <FirstBalancesForm doc={doc} onLater={() => { setAnswering(false); store.setPreference("firstSteps", "later"); }} />;
  const currency = firstStepsForm(doc).accounts[0]?.currency ?? "PEN";
  return (
    <section className="house-card cash-now first-steps" aria-label="Gastado hoy">
      <span className="house-eyebrow">Gastado hoy</span>
      <div className="personal-available-figure"><strong>{formatMoney(spentToday(doc, currency, today), currency)}</strong></div>
      <span className="cash-now-note">Tu saldo aparece aquí cuando anotes de cuánto dispones.</span>
      <div className="first-steps-actions">
        <button type="button" className="button-secondary" onClick={() => setAnswering(true)}>Anotar de cuánto dispongo</button>
      </div>
    </section>
  );
}

function FirstBalancesForm({ doc, onLater }: { doc: ProfileDocument; onLater: () => void }) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const { accounts, wallets, bank } = firstStepsForm(doc);
  const [values, setValues] = useState<Record<string, string>>({});
  const [linked, setLinked] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<{ accountId: string; message: string }>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const typed = accounts.map((row) => ({ row, raw: values[row.id]?.trim() ?? "" }));
    const fail = (accountId: string, message: string) => { setError({ accountId, message }); focusFirstInvalid(form.current); };
    if (typed.every((entry) => !entry.raw)) { fail(accounts[0].id, "Escribe un monto. Si no dispones de nada, pon 0."); return; }
    const parsed = typed.map(({ row, raw }) => ({ id: row.id, balanceMinor: raw ? parseMoneyToMinor(raw, row.currency) : 0 }));
    const bad = parsed.find((entry) => entry.balanceMinor == null || entry.balanceMinor < 0);
    if (bad) { fail(bad.id, "No se entiende el monto. Escríbelo así: 350 o 350.50"); return; }
    const chosen = wallets.filter((wallet) => linked[wallet.id]).map((wallet) => wallet.id);
    const saved = store.declareFirstBalances({
      balances: parsed as { id: string; balanceMinor: number }[],
      wallets: bank && chosen.length ? { instrumentIds: chosen, accountId: bank.id } : undefined
    });
    if (!saved) fail(accounts[0].id, store.getSnapshot().notice?.message ?? "No se pudo guardar.");
  };

  return (
    <section className="house-card cash-now first-steps" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>¿De cuánto dinero dispones hoy?</h2>
      <form ref={form} className="first-steps-form" onSubmit={submit} noValidate>
        <div className="first-steps-accounts">
          {accounts.map((row) => {
            const message = error?.accountId === row.id ? error.message : undefined;
            return (
              <label key={row.id} className={`field ${message ? "is-error" : ""}`.trim()}>
                <span>{labelOf(row)}</span>
                <span className="input-affix"><b>{simboloDeMoneda(row.currency)}</b>
                  <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={values[row.id] ?? ""}
                    aria-invalid={message ? true : undefined} aria-describedby={message ? `${id}-${row.id}` : undefined}
                    onChange={(event) => { setValues((prev) => ({ ...prev, [row.id]: event.target.value })); setError(undefined); }} />
                </span>
                <FieldError id={`${id}-${row.id}`}>{message}</FieldError>
              </label>
            );
          })}
        </div>
        {wallets.length > 0 && (
          <fieldset className="first-steps-wallets">
            <legend>¿Pagas con Yape o Plin desde esa cuenta?</legend>
            {wallets.map((wallet) => (
              <SettingRow key={wallet.id} icon={IconWallet} title={wallet.name} detail="Saldrá como opción al registrar un gasto.">
                <Toggle label={`Pago con ${wallet.name} desde esa cuenta`} checked={Boolean(linked[wallet.id])} onChange={(on) => setLinked((prev) => ({ ...prev, [wallet.id]: on }))} />
              </SettingRow>
            ))}
          </fieldset>
        )}
        <div className="first-steps-actions">
          <button type="submit" className="button-primary">Guardar</button>
          <button type="button" className="button-secondary" onClick={onLater}>Ahora no</button>
        </div>
      </form>
    </section>
  );
}
