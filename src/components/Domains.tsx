import { useState } from "react";
import { store } from "../state/useStore";
import { accountViews, cardViews, goalViews, netWorthView, overcommitViews } from "../state/views";
import { cardLedger, netWorthTrend, type CardEntry } from "../data/selectors";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dateLabel } from "../state/display";
import { todayISO } from "../data/dates";
import type { ProfileDocument } from "../data/model";
import { IconAdd, IconDelete, IconInflow, IconOutflow } from "../lib/icons";
import { KpiTile, ProgressRing, Sparkline } from "./KpiTile";
import { Select } from "./Select";
import { DateField } from "./DateField";

const accountSelectOptions = (accounts: { id: string; name: string }[]) => accounts.map((a) => ({ value: a.id, label: a.name }));

// ---- Cuentas -------------------------------------------------------------------

export function AccountsView({ doc }: { doc: ProfileDocument }) {
  const accounts = accountViews(doc);
  const netWorth = netWorthView(doc);
  const nwTrend = netWorthTrend(doc, 6);
  const nwUp = (nwTrend[nwTrend.length - 1]?.minor ?? 0) >= (nwTrend[0]?.minor ?? 0);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState(false);
  const [name, setName] = useState("");
  const [bankName, setBankName] = useState("");
  const [kind, setKind] = useState<"bank" | "wallet" | "cash">("bank");
  const [currencyCode, setCurrencyCode] = useState("PEN");
  const [opening, setOpening] = useState("");

  const submitAccount = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    store.upsertAccount({
      name: name.trim(),
      bankName: bankName.trim() || undefined,
      kind,
      currency: currencyCode,
      openingBalanceMinor: parseMoneyToMinor(opening || "0", currencyCode) ?? 0,
      openingAsOf: todayISO(),
      colorRole: kind === "cash" ? "other" : kind === "wallet" ? "services" : "income",
      iconKey: kind === "wallet" ? "wallet" : kind === "cash" ? "cash" : "bank"
    });
    setName(""); setBankName(""); setOpening(""); setKind("bank"); setAdding(false);
  };

  return (
    <div className="domain-view">
      <div className="domain-kpis">
        {netWorth.length ? netWorth.map((n, i) => (
          <KpiTile
            key={n.currency}
            label={`Patrimonio neto · ${n.currency}`}
            value={n.label}
            trend={i === 0 && nwTrend.some((t) => t.minor !== 0) ? { direction: nwUp ? "up" : "down", text: nwUp ? "en alza" : "a la baja", good: nwUp } : undefined}
            spark={i === 0 && nwTrend.some((t) => t.minor !== 0) ? nwTrend.map((t) => t.minor) : undefined}
            sparkSummary="Patrimonio neto de los últimos 6 meses"
          />
        )) : <KpiTile label="Patrimonio neto" value="—" />}
        <KpiTile label="Cuentas activas" value={String(accounts.length)} detail="Bancos, efectivo y billeteras con saldo propio" />
      </div>
      <section className="domain-panel">
        <header className="panel-head">
          <h2>Tus cuentas</h2>
          <div className="panel-actions">
            {accounts.length >= 2 && <button className={`pill-button ${moving ? "primary" : ""}`} onClick={() => { setMoving(!moving); setAdding(false); }}>{moving ? "Cerrar" : "Mover dinero"}</button>}
            <button className={`pill-button ${adding ? "" : "primary"}`} onClick={() => { setAdding(!adding); setMoving(false); }}>{adding ? "Cerrar" : <><IconAdd size={15} /> Nueva cuenta</>}</button>
          </div>
        </header>
        {adding && (
          <form className="inline-category-form panel-form" onSubmit={submitAccount}>
            <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Cuenta sueldo" /></label>
            <label className="field"><span>Banco <small>opcional</small></span><input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Ej. BCP" /></label>
            <label className="field"><span>Tipo</span><Select value={kind} onChange={(v) => setKind(v as typeof kind)} ariaLabel="Tipo de cuenta" options={[{ value: "bank", label: "Banco" }, { value: "cash", label: "Efectivo" }, { value: "wallet", label: "Billetera con saldo propio" }]} /></label>
            <label className="field"><span>Moneda</span><Select value={currencyCode} onChange={setCurrencyCode} ariaLabel="Moneda" options={[{ value: "PEN", label: "PEN" }, { value: "USD", label: "USD" }]} /></label>
            <label className="field"><span>Saldo inicial</span><span className="input-affix"><b>{currencyCode === "USD" ? "$" : "S/"}</b><input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0.00" /></span></label>
            <button className="button-primary" type="submit">Crear cuenta</button>
          </form>
        )}
        {moving && <MoveMoneyForm doc={doc} onDone={() => setMoving(false)} />}
        <div className="panel-body">
          {accounts.length ? (
            <div className="category-plan-list">
              {accounts.map((account) => {
                const Icon = account.icon;
                return (
                  <article className="category-plan-row" key={account.id}>
                    <span className="transaction-icon" style={{ color: account.color }}>{account.emoji ? <span role="img" aria-label={account.name}>{account.emoji}</span> : <Icon />}</span>
                    <div><strong>{account.name}</strong><span>{[account.bankName, account.kindLabel, account.liquidityLabel].filter(Boolean).join(" · ")}</span></div>
                    <div className="account-figures"><strong>{account.balanceLabel}</strong><small>Disponible real {account.availableLabel}</small></div>
                    <button className="row-action danger" onClick={() => store.removeAccount(account.id)} aria-label={`Archivar ${account.name}`}><IconDelete /></button>
                  </article>
                );
              })}
            </div>
          ) : <div className="panel-empty"><strong>Aún no tienes cuentas</strong><span>Crea la primera para registrar movimientos.</span></div>}
        </div>
      </section>
    </div>
  );
}

function MoveMoneyForm({ doc, onDone }: { doc: ProfileDocument; onDone: () => void }) {
  const accounts = accountViews(doc);
  const [from, setFrom] = useState(accounts[0]?.id ?? "");
  const [to, setTo] = useState(accounts[1]?.id ?? accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, "PEN");
    if (!minor || minor <= 0 || from === to) return;
    store.addMovement({ kind: "transfer", amountMinor: minor, date: todayISO(), from: { kind: "account", id: from }, to: { kind: "account", id: to } });
    setAmount("");
    onDone();
  };
  if (accounts.length < 2) return null;
  return (
    <form className="inline-category-form panel-form" onSubmit={submit}>
      <label className="field"><span>Desde</span><Select value={from} onChange={setFrom} ariaLabel="Desde" options={accountSelectOptions(accounts)} /></label>
      <label className="field"><span>Hacia</span><Select value={to} onChange={setTo} ariaLabel="Hacia" options={accountSelectOptions(accounts)} /></label>
      <label className="field"><span>Monto</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></span></label>
      <button className="button-primary" type="submit">Transferir</button>
    </form>
  );
}

// ---- Crédito -------------------------------------------------------------------

export function CreditView({ doc }: { doc: ProfileDocument }) {
  const cards = cardViews(doc);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [limit, setLimit] = useState("");
  const [closingDay, setClosingDay] = useState("15");
  const [dueDay, setDueDay] = useState("5");
  const [openingDebt, setOpeningDebt] = useState("");

  const submitCard = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    store.upsertCard({
      name: name.trim(),
      issuerName: issuer.trim() || undefined,
      currency: "PEN",
      creditLimitMinor: parseMoneyToMinor(limit || "0", "PEN") ?? 0,
      closingDay: Math.min(28, Math.max(1, Number(closingDay) || 1)),
      dueDay: Math.min(28, Math.max(1, Number(dueDay) || 1)),
      openingDebtMinor: parseMoneyToMinor(openingDebt || "0", "PEN") ?? 0
    });
    setName(""); setIssuer(""); setLimit(""); setOpeningDebt(""); setAdding(false);
  };

  const totalDebtMinor = cards.reduce((s, c) => s + c.debtMinor, 0);
  const totalCurrentMinor = cards.reduce((s, c) => s + c.currentMinor, 0);

  return (
    <div className="domain-view">
      <div className="domain-kpis">
        <KpiTile label="Deuda total" value={formatMoney(totalDebtMinor, "PEN")} detail="Suma de saldos de todas tus tarjetas" />
        <KpiTile label="Pago de este mes" value={formatMoney(totalCurrentMinor, "PEN")} detail="Lo que vence en el ciclo actual" />
        <KpiTile label="Tarjetas" value={String(cards.length)} detail="Activas en tu perfil" />
      </div>
      <section className="domain-panel">
        <header className="panel-head">
          <h2>Tus tarjetas</h2>
          <div className="panel-actions">
            <button className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(!adding)}>{adding ? "Cerrar" : <><IconAdd size={15} /> Nueva tarjeta</>}</button>
          </div>
        </header>
        {adding && (
          <form className="inline-category-form panel-form" onSubmit={submitCard}>
            <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Visa BCP" /></label>
            <label className="field"><span>Emisor <small>opcional</small></span><input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="Ej. BCP" /></label>
            <label className="field"><span>Línea de crédito</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0.00" /></span></label>
            <label className="field"><span>Día de cierre</span><input inputMode="numeric" value={closingDay} onChange={(e) => setClosingDay(e.target.value)} /></label>
            <label className="field"><span>Día de pago</span><input inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} /></label>
            <label className="field"><span>Deuda inicial</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={openingDebt} onChange={(e) => setOpeningDebt(e.target.value)} placeholder="0.00" /></span></label>
            <button className="button-primary" type="submit">Crear tarjeta</button>
          </form>
        )}
        <div className="panel-body">
          {cards.length ? (
            <div className="card-list">
              {cards.map((card) => <CreditCardRow key={card.id} doc={doc} card={card} />)}
            </div>
          ) : <div className="panel-empty"><strong>Aún no hay tarjetas</strong><span>Agrega una tarjeta para seguir tu deuda, utilización y pagos sin duplicar el gasto.</span></div>}
        </div>
      </section>
    </div>
  );
}

function LedgerGroup({ title, entries, currency, positive }: { title: string; entries: CardEntry[]; currency: string; positive?: boolean }) {
  if (!entries.length) return null;
  return (
    <div className="card-ledger-group">
      <span className="card-ledger-title">{title}</span>
      {entries.map((e) => (
        <div className="card-ledger-row" key={e.id}>
          <time dateTime={e.date}>{dateLabel.format(new Date(`${e.date}T12:00:00`))}</time>
          <span>{e.label}{e.installments ? ` · ${e.installments} cuotas` : ""}</span>
          <strong className={positive ? "ledger-in" : "ledger-out"}>{positive ? "−" : "+"}{formatMoney(e.amountMinor, currency)}</strong>
        </div>
      ))}
    </div>
  );
}

function CreditCardRow({ doc, card }: { doc: ProfileDocument; card: ReturnType<typeof cardViews>[number] }) {
  const accounts = accountViews(doc);
  const [paying, setPaying] = useState(false);
  const [showLedger, setShowLedger] = useState(false);
  const [fromId, setFromId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const ledger = cardLedger(doc, card.id);
  const currentCharges = ledger.filter((e) => e.type === "charge" && e.statement === "current");
  const nextCharges = ledger.filter((e) => e.type === "charge" && e.statement === "next");
  const payments = ledger.filter((e) => e.type === "payment");
  const pay = (event: React.FormEvent) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, card.currency);
    if (!minor || minor <= 0 || !fromId) return;
    store.addMovement({ kind: "transfer", amountMinor: minor, date: todayISO(), from: { kind: "account", id: fromId }, to: { kind: "card", id: card.id } });
    setAmount(""); setPaying(false);
  };
  const overLimit = card.utilization > 1;
  return (
    <article className="credit-card">
      <header className="credit-card-head">
        <span className="transaction-icon" style={{ color: card.color }}>{card.emoji ? <span role="img" aria-label={card.name}>{card.emoji}</span> : <card.icon />}</span>
        <div><strong>{card.name}</strong><span>{[card.issuerName, `Cierra ${card.closingDay}`, card.dueDate ? `Paga ${card.dueDate}` : null].filter(Boolean).join(" · ")}</span></div>
        <div className="account-figures"><strong>{card.debtLabel}</strong><small>deuda acumulada</small></div>
      </header>
      <div className="credit-figures">
        <div><span>Pago de este mes</span><strong>{card.currentLabel}</strong></div>
        <div><span>Pago del próximo</span><strong>{card.nextLabel}</strong></div>
        <div><span>Disponible</span><strong>{card.availableLabel}</strong></div>
        <div><span>Línea</span><strong>{card.limitLabel}</strong></div>
      </div>
      {card.debtTrend.some((v) => v > 0) && (
        <div className="credit-sparkline"><span className="kpi-label">Evolución de deuda · 6 meses</span><Sparkline values={card.debtTrend} label={`Deuda de ${card.name} en los últimos 6 meses`} /></div>
      )}
      <div className="budget-track" aria-label={`Utilización ${card.utilizationPercent} por ciento`}><span style={{ width: `${Math.min(card.utilizationPercent, 100)}%`, background: overLimit ? "var(--color-data-outflow)" : card.color }} /></div>
      <div className="credit-card-foot">
        <small>{card.utilizationPercent}% de utilización{overLimit ? " · sobre la línea" : ""}</small>
        <div className="credit-actions">
          <button className="button-secondary" onClick={() => setShowLedger(!showLedger)} aria-expanded={showLedger}>{showLedger ? "Ocultar" : `Consumos y pagos (${ledger.length})`}</button>
          <button className="button-secondary" onClick={() => setPaying(!paying)} disabled={!accounts.length}>{paying ? "Cerrar" : "Pagar tarjeta"}</button>
          <button className="row-action danger" onClick={() => store.removeCard(card.id)} aria-label={`Borrar ${card.name}`}><IconDelete /></button>
        </div>
      </div>
      {paying && (
        <form className="inline-category-form" onSubmit={pay}>
          <label className="field"><span>Desde</span><Select value={fromId} onChange={setFromId} ariaLabel="Desde" options={accountSelectOptions(accounts)} /></label>
          <label className="field"><span>Monto</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></span></label>
          <div className="pay-chips">
            <button type="button" className="chip" onClick={() => setAmount((card.currentMinor / 100).toFixed(2))}>Pago del mes</button>
            <button type="button" className="chip" onClick={() => setAmount((card.debtMinor / 100).toFixed(2))}>Deuda total</button>
          </div>
          <button className="button-primary" type="submit">Registrar pago</button>
        </form>
      )}
      {showLedger && (
        <div className="card-ledger">
          {ledger.length === 0
            ? <p className="card-ledger-empty">Aún no hay consumos ni pagos. Registra un gasto a crédito en esta tarjeta desde Gastos.</p>
            : <>
                <LedgerGroup title="Consumos · pago de este mes" entries={currentCharges} currency={card.currency} />
                <LedgerGroup title="Consumos · pago del próximo" entries={nextCharges} currency={card.currency} />
                <LedgerGroup title="Pagos y adelantos" entries={payments} currency={card.currency} positive />
              </>}
        </div>
      )}
    </article>
  );
}

// ---- Ahorros -------------------------------------------------------------------

export function SavingsView({ doc }: { doc: ProfileDocument }) {
  const goals = goalViews(doc);
  const overcommits = overcommitViews(doc);
  const accounts = accountViews(doc);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [funding, setFunding] = useState<"earmark" | "backed">("earmark");
  const [backingAccountId, setBackingAccountId] = useState(accounts[0]?.id ?? "");
  const [targetDate, setTargetDate] = useState("");
  const [shared, setShared] = useState(false);

  const submitGoal = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    store.upsertGoal({
      name: name.trim(),
      currency: "PEN",
      targetAmountMinor: parseMoneyToMinor(target || "0", "PEN") ?? 0,
      targetMode: "fixed",
      funding,
      backingAccountId: backingAccountId || undefined,
      targetDate: targetDate || undefined,
      shared: shared || undefined
    });
    setName(""); setTarget(""); setTargetDate(""); setFunding("earmark"); setShared(false); setAdding(false);
  };

  const totalReserved = goals.reduce((s, g) => s + g.reservedMinor, 0);
  const totalTarget = goals.reduce((s, g) => s + g.targetMinor, 0);
  const overallPct = totalTarget > 0 ? Math.round((totalReserved / totalTarget) * 100) : 0;

  return (
    <div className="domain-view">
      <div className="domain-kpis">
        <KpiTile label="Reservado / apartado" value={formatMoney(totalReserved, "PEN")} detail={`${overallPct}% de tus metas`} />
        <KpiTile label="Meta total" value={formatMoney(totalTarget, "PEN")} detail="Suma de todas tus metas" />
        <KpiTile label="Metas activas" value={String(goals.length)} detail="En curso ahora" />
      </div>
      {overcommits.length > 0 && (
        <div className="status-banner error" role="alert"><IconOutflow size={16} /> Reservaste más de lo que hay en {overcommits.map((o) => `${o.accountName} (${o.earmarkedLabel} sobre ${o.realLabel})`).join(", ")}.</div>
      )}
      <section className="domain-panel">
        <header className="panel-head">
          <h2>Tus metas</h2>
          <div className="panel-actions">
            <button className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(!adding)}>{adding ? "Cerrar" : <><IconAdd size={15} /> Nueva meta</>}</button>
          </div>
        </header>
        {adding && (
          <form className="inline-category-form panel-form" onSubmit={submitGoal}>
            <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Viaje" /></label>
            <label className="field"><span>Meta</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0.00" /></span></label>
            <label className="field"><span>Tipo</span><Select value={funding} onChange={(v) => setFunding(v as typeof funding)} ariaLabel="Tipo de meta" options={[{ value: "earmark", label: "Reserva (la plata se queda en tu cuenta)" }, { value: "backed", label: "Respaldada (aportas a una cuenta)" }]} /></label>
            <label className="field"><span>Cuenta</span><Select value={backingAccountId} onChange={setBackingAccountId} ariaLabel="Cuenta" options={accountSelectOptions(accounts)} /></label>
            <div className="field"><span>Fecha meta <small>opcional</small></span><DateField value={targetDate} onChange={setTargetDate} ariaLabel="Fecha meta" /></div>
            <label className="field checkbox-field"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> <span>Meta mancomunada (compartida)</span></label>
            <button className="button-primary" type="submit">Crear meta</button>
          </form>
        )}
        <div className="panel-body">
          {goals.length ? (
            <div className="category-plan-list">
              {goals.map((goal) => <GoalRow key={goal.id} goal={goal} accounts={accounts} />)}
            </div>
          ) : <div className="panel-empty"><strong>Aún no hay metas</strong><span>Crea una meta para reservar o apartar dinero hacia algo concreto.</span></div>}
        </div>
      </section>
    </div>
  );
}

function GoalRow({ goal, accounts }: { goal: ReturnType<typeof goalViews>[number]; accounts: ReturnType<typeof accountViews> }) {
  const [contributing, setContributing] = useState(false);
  const [amount, setAmount] = useState("");
  const [fromId, setFromId] = useState(goal.backingAccountId ?? accounts[0]?.id ?? "");
  const contribute = (event: React.FormEvent) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, goal.currency);
    if (!minor || minor <= 0) return;
    if (goal.funding === "earmark") {
      store.allocateSavings(goal.id, minor, todayISO());
    } else if (fromId) {
      store.addMovement({ kind: "transfer", amountMinor: minor, date: todayISO(), from: { kind: "account", id: fromId }, to: { kind: "savings", id: goal.id }, goalId: goal.id });
    }
    setAmount(""); setContributing(false);
  };
  return (
    <div className="category-plan-group">
      <article className="category-plan-row goal-row">
        <span className="goal-ring"><ProgressRing percent={goal.percent} size={40} color={goal.color} label={`${goal.percent}% de ${goal.name}`} /></span>
        <div><strong>{goal.emoji && <span role="img" aria-label="">{goal.emoji}</span>} {goal.name} {goal.shared && <span className="goal-badge">Compartida</span>}</strong><span>{goal.funding === "earmark" ? "Reserva" : "Respaldada"}{goal.monthlyNeededLabel ? ` · necesitas ${goal.monthlyNeededLabel}/mes para ${goal.targetDate}` : ""}</span></div>
        <div className="budget-track"><span style={{ width: `${Math.min(goal.percent, 100)}%`, background: goal.color }} /></div>
        <strong>{goal.reservedLabel} <small>/ {goal.targetLabel}</small></strong>
        <button className="row-action" onClick={() => setContributing(!contributing)} aria-label={`Aportar a ${goal.name}`}><IconInflow /></button>
      </article>
      {contributing && (
        <form className="category-edit-form" onSubmit={contribute}>
          {goal.funding === "backed" && <label className="field"><span>Desde</span><Select value={fromId} onChange={setFromId} ariaLabel="Desde" options={accountSelectOptions(accounts)} /></label>}
          <label className="field"><span>{goal.funding === "earmark" ? "Reservar" : "Aportar"}</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus /></span></label>
          <div className="category-edit-actions">
            <button className="button-secondary" type="button" onClick={() => setContributing(false)}>Cancelar</button>
            <button className="button-primary" type="submit"><IconAdd size={14} /> {goal.funding === "earmark" ? "Reservar" : "Aportar"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
