/* Inicio › primeros pasos (2026-12-21): cuánta plata tienes hoy y si pagas con
 * Yape o Plin desde esa cuenta. Se responde una vez y desaparece; "Ahora no"
 * deja en su lugar lo gastado hoy, sin un saldo que nadie declaró.
 * La pregunta tiene la forma de "En tus cuentas hoy": el total arriba, la barra
 * y una fila por cuenta, sólo que las filas se escriben. Al guardar, la tarjeta
 * que la reemplaza está en el mismo sitio y dice lo mismo.
 * Cuándo toca lo decide `data/firstSteps`; aquí sólo se dibuja y se guarda. */

import { useId, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from "react";
import { account } from "../account/controller";
import { firstStepsForm, firstStepsStage, spentToday, type FirstStepsStage, type StartingSteps } from "../data/firstSteps";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import type { Account, PaymentInstrument, ProfileDocument } from "../data/model";
import { store } from "../state/useStore";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import type { RouteId } from "../navigation";
import { colorVar } from "../visual-kit/categoryVisual";
import { Toggle } from "./ProductPrimitives";
import { RollingMoney } from "./RollingMoney";
import { RuleForm } from "./Recurrences";
import { DetailSheet } from "./TaskPrimitives";
import { IconCard, IconConfirmed, IconInflow, IconOutflow, IconOpen, IconRecurring } from "../visual-kit/icons";
import { HojaPie } from "./HojaPie";

/** La etapa, sólo cuando la cuenta ya se puso al día en este aparato: antes de
 *  la primera sincronización el perfil es el sembrado, y a quien ya usa la app
 *  se le preguntaría por un perfil que está por desaparecer. */
export function useFirstStepsStage(doc: ProfileDocument): FirstStepsStage | null {
  const cuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const synced = cuenta.phase === "ready" || cuenta.lastSyncedAt != null;
  return synced ? firstStepsStage(doc) : null;
}

const labelOf = (row: Account) => (row.kind === "cash" ? "En efectivo" : row.id === "acc-bank" && row.name === "Mi cuenta" ? "En el banco" : row.name);

const colorOf = (row: Account) => colorVar(row.colorRole as Parameters<typeof colorVar>[0]);

export function FirstSteps({ doc, stage, today }: { doc: ProfileDocument; stage: FirstStepsStage; today: string }) {
  const id = useId();
  const [answering, setAnswering] = useState(false);
  if (stage === "ask" || answering) return (
    <section className="house-card cash-now first-steps" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Dinero disponible hoy</h2>
      <FirstBalancesForm doc={doc} onLater={() => { setAnswering(false); store.setPreference("firstSteps", "later"); }} />
    </section>
  );
  const currency = firstStepsForm(doc).accounts[0]?.currency ?? "PEN";
  return (
    <section className="house-card cash-now first-steps is-spent" aria-label="Gastado hoy">
      <span className="house-eyebrow">Gastado hoy</span>
      <div className="personal-available-figure"><strong><RollingMoney text={formatMoney(spentToday(doc, currency, today), currency)} /></strong></div>
      <span className="cash-now-note">Sin saldo registrado</span>
      <div className="first-steps-actions">
        <button type="button" className="button-secondary" onClick={() => setAnswering(true)}>Registrar saldo</button>
      </div>
    </section>
  );
}

/** Una cuenta con su monto por escribir. La usan Inicio, Plan y la guía. */
export function BalanceRow({ row, value, onChange, onBlur, error, errorId }: { row: Account; value: string; onChange: (value: string) => void; onBlur?: () => void; error?: string; errorId: string }) {
  return (
    <label className={`field first-steps-account ${error ? "is-error" : ""}`.trim()}>
      <span className="first-steps-account-name"><i className="cash-now-dot" style={{ ["--dot" as string]: colorOf(row) } as CSSProperties} aria-hidden="true" />{labelOf(row)}</span>
      <span className="input-affix"><b>{simboloDeMoneda(row.currency)}</b>
        <input inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder="0.00" value={value}
          aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} />
      </span>
      <FieldError id={errorId}>{error}</FieldError>
    </label>
  );
}

/** De dónde salen Yape y Plin. Nada si no hay ninguno por enlazar. */
export function WalletSwitches({ wallets, linked, onChange }: { wallets: PaymentInstrument[]; linked: Record<string, boolean>; onChange: (walletId: string, on: boolean) => void }) {
  if (wallets.length === 0) return null;
  return (
    <fieldset className="first-steps-wallets">
      <legend>Yape y Plin desde el banco</legend>
      <div>
        {wallets.map((wallet) => (
          <label key={wallet.id} className="first-steps-wallet">
            <span>{wallet.name}</span>
            <Toggle label={`Pago con ${wallet.name} desde esa cuenta`} checked={Boolean(linked[wallet.id])} onChange={(on) => onChange(wallet.id, on)} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Los montos de hoy y de dónde salen Yape y Plin. Vive en la tarjeta de Inicio
 *  y en la hoja que abre Plan. */
export function FirstBalancesForm({ doc, onLater, onSaved }: { doc: ProfileDocument; onLater: () => void; onSaved?: () => void }) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const { accounts, wallets, bank } = firstStepsForm(doc);
  const [values, setValues] = useState<Record<string, string>>({});
  const [linked, setLinked] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<{ accountId: string; message: string }>();

  /* El total acompaña lo que se escribe. Con cuentas en dos monedas no hay una
     suma honesta, así que no se muestra. */
  const currency = accounts[0]?.currency ?? "PEN";
  const single = accounts.every((row) => row.currency === currency);
  const parts = accounts.map((row) => ({ row, minor: Math.max(0, parseMoneyToMinor(values[row.id]?.trim() ?? "", row.currency) ?? 0) }));
  const totalMinor = parts.reduce((sum, part) => sum + part.minor, 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const typed = accounts.map((row) => ({ row, raw: values[row.id]?.trim() ?? "" }));
    const fail = (accountId: string, message: string) => { setError({ accountId, message }); focusFirstInvalid(form.current); };
    if (typed.every((entry) => !entry.raw)) { fail(accounts[0].id, "Escribe un monto. Puede ser 0"); return; }
    const parsed = typed.map(({ row, raw }) => ({ id: row.id, balanceMinor: raw ? parseMoneyToMinor(raw, row.currency) : 0 }));
    const bad = parsed.find((entry) => entry.balanceMinor == null || entry.balanceMinor < 0);
    if (bad) { fail(bad.id, "Monto no válido. Ejemplo: 350 o 350.50"); return; }
    const chosen = wallets.filter((wallet) => linked[wallet.id]).map((wallet) => wallet.id);
    const saved = store.declareFirstBalances({
      balances: parsed as { id: string; balanceMinor: number }[],
      wallets: bank && chosen.length ? { instrumentIds: chosen, accountId: bank.id } : undefined
    });
    if (!saved) fail(accounts[0].id, store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.");
    else onSaved?.();
  };

  return (
    <form ref={form} className="first-steps-form" onSubmit={submit} noValidate>
      {single && (
        <div className="first-steps-total" data-empty={totalMinor === 0 ? "true" : undefined}>
          <div className="personal-available-figure"><strong><RollingMoney text={formatMoney(totalMinor, currency)} /></strong></div>
          <span className="personal-stack" aria-hidden="true">
            {parts.filter((part) => part.minor > 0).map(({ row, minor }) => <i key={row.id} style={{ width: `${(minor / totalMinor) * 100}%`, background: colorOf(row) }} />)}
          </span>
        </div>
      )}
      <div className="first-steps-accounts">
        {accounts.map((row) => {
          const message = error?.accountId === row.id ? error.message : undefined;
          return <BalanceRow key={row.id} row={row} value={values[row.id] ?? ""} error={message} errorId={`${id}-${row.id}`}
            onChange={(value) => { setValues((prev) => ({ ...prev, [row.id]: value })); setError(undefined); }} />;
        })}
      </div>
      <WalletSwitches wallets={wallets} linked={linked} onChange={(wallet, on) => setLinked((prev) => ({ ...prev, [wallet]: on }))} />
      <HojaPie className="first-steps-actions">
        <button type="submit" className="button-primary">Guardar</button>
        <button type="button" className="button-secondary" onClick={onLater}>Ahora no</button>
      </HojaPie>
    </form>
  );
}

/** Por dónde empezar, mientras hay poco o nada registrado. Cada fila es entera un
 *  botón y lleva directo a la acción. */
export function FirstActions({ doc, steps, hasHouse, onAdd, onNavigate, onNotify }: {
  doc: ProfileDocument;
  /** Los pasos dados quedan marcados; desde el primero, las filas van a lo ancho. */
  steps: StartingSteps;
  /** Con casa, el alquiler y la luz suelen pagarse desde ella: el ejemplo es otro. */
  hasHouse?: boolean; onAdd: (type: "income" | "expense") => void; onNavigate: (route: RouteId, tab?: string) => void; onNotify?: (message: string) => void;
}) {
  const [adding, setAdding] = useState<"income" | "expense" | null>(null);
  // La hoja se monta al abrirla y se queda, para que también salga animada.
  const [opened, setOpened] = useState(false);
  const openRule = (type: "income" | "expense") => { setOpened(true); setAdding(type); };
  const started = steps.expense || steps.salary || steps.fixed;
  const rows = [
    { title: "Registrar un gasto", detail: "Efectivo, Yape o cuenta", icon: IconOutflow, tone: "outflow", done: steps.expense, open: () => onAdd("expense") },
    { title: "Registrar el sueldo", detail: "Monto y día de pago", icon: IconInflow, tone: "income", done: steps.salary, open: () => openRule("income") },
    { title: "Agregar un gasto fijo", detail: hasHouse ? "Celular, gimnasio, suscripciones" : "Alquiler, luz, internet", icon: IconRecurring, tone: "housing", done: steps.fixed, open: () => openRule("expense") },
    { title: "Agregar una tarjeta", detail: "Línea, cierre y pago", icon: IconCard, tone: "transport", done: false, open: () => onNavigate("tarjetas", "tarjetas") }
  ];
  return (
    <section className={`house-card first-actions ${started ? "is-started" : ""}`.trim()} aria-labelledby="first-actions-title">
      <h2 id="first-actions-title">Para empezar</h2>
      <ul>
        {rows.map(({ title, detail, icon: Icon, tone, done, open }) => (
          <li key={title}>
            {done ? (
              <div className="first-action is-done">
                <span className="first-action-icon"><IconConfirmed aria-hidden={true} /></span>
                <span className="first-action-copy"><b>{title}</b><small>Listo</small></span>
              </div>
            ) : (
              <button type="button" className="first-action" onClick={open}>
                <span className="first-action-icon" style={{ ["--tone" as string]: `var(--color-data-${tone})` } as CSSProperties}><Icon aria-hidden={true} /></span>
                <span className="first-action-copy"><b>{title}</b><small>{detail}</small></span>
                <IconOpen size={16} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {opened && <DetailSheet open={adding != null} title={adding === "income" ? "Tu sueldo" : "Nuevo gasto fijo"} onClose={() => setAdding(null)}>
        {adding && <RuleForm key={adding} doc={doc} type={adding} initialLabel={adding === "income" ? "Sueldo" : undefined}
          onDone={() => { onNotify?.(adding === "income" ? "Sueldo registrado." : "Gasto fijo agregado."); setAdding(null); }} />}
      </DetailSheet>}
    </section>
  );
}
