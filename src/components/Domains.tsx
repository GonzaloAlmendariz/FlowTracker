import { CardReconcile } from "./CardReconcile";
import { publishAviso } from "../account/session";
import { Block, DetailSheet, IssuerBadge, issuerMonogram, ProgressRow, type FigureReference } from "./TaskPrimitives";
import { changeSentence, monthEnds, TrendArea } from "./HomeSummary";
import { cycleName, NetWorthReading, type ReadingContext } from "./Readings";
import { cardTone } from "./CardCarousel";
import { CardsOverview } from "./CardsOverview";
import { HouseAccount, HouseCajaDetail } from "./HouseCycle";
import type { HouseMember } from "./HouseholdHome";
import { houseCycle } from "../data/houseCycle";
import type { RouteId } from "../navigation";
import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { store } from "../state/useStore";
import { FIGURES, moneyLens } from "../data/figures";
import { accountActivityViews, accountLiquidityViews, accountViews, cardViews, commitmentsView, creditCostViews, goalCurrencySummaries, goalViews, netWorthView, overcommitViews, type AccountActivityView, type CreditCostView, type InstallmentPlanView} from "../state/views";
import { accountBalance, accountCheckpointViews, netWorthCompositionTrend, averageMonthlyExpense, cardLedger, creditCostReading, paymentCost, previewPrepaidPlans, combinedTotal, lastAccountActivity, suggestedPaymentAccount, goalFundingPace, householdMedia, type GoalFundingPacePoint, netWorthByCurrency, pendingReceivablesByCurrency, receivables, statementCloseOf, type CardEntry, type Receivable } from "../data/selectors";
import { NO_FIGURE, factOr, formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { dateLabel, householdOf } from "../state/display";
import { addMonths, compareISO, daysBetween, financialMonthKeyOf, dayInMonthOf, dayOfMonth, statementMonthForDue, todayISO } from "../data/dates";
import type { ColorRole, OpeningInstallmentPlan, Profile, ProfileDocument, Split } from "../data/model";
import { IconAdd, IconContinue, IconDelete, IconInflow, IconOutflow, IconTransactions, IconTune, IconMore, IconDebt } from "../visual-kit/icons";
import { colorVar } from "../visual-kit/categoryVisual";
import { KpiTile, ProgressRing } from "./KpiTile";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { EmojiField } from "./EmojiField";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { ProgressTrack } from "./ProgressTrack";
import { ChartLoading, StatusBanner } from "./FeedbackPrimitives";
import { GUIDANCE_DISCLAIMER } from "../lib/guidance";
import { LoansView } from "./Loans";
import { CardDebtSheet } from "./CardDebtSheet";
import { RetakeSheet } from "./RetakeSheet";
import { InstrumentsView } from "./Instruments";
import { DomainPanel, PanelEmpty, PanelHeading } from "./ProductPrimitives";
import { MontoQueCambia } from "./RollingMoney";
import { dateLong, dayMonthLabel, namesOfCounted, withDate } from "../data/format";

const BarChart = lazy(() => import("../visual-kit/charts").then((m) => ({ default: m.BarChart })));

const accountSelectOptions = (accounts: { id: string; name: string; currency?: string }[]) => accounts.map((a) => ({ value: a.id, label: a.currency ? `${a.name} · ${a.currency}` : a.name }));
const goalDateLabel = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric" });
const formatGoalDate = (value: string): string => goalDateLabel.format(new Date(`${value}T12:00:00`));

const ENTITY_COLOR_OPTIONS: Array<{ role: ColorRole; label: string }> = [
  { role: "income", label: "Verde bosque" },
  { role: "debt", label: "Coral" },
  { role: "transport", label: "Azul acero" },
  { role: "health", label: "Turquesa" },
  { role: "leisure", label: "Malva" },
  { role: "food", label: "Mostaza" },
  { role: "housing", label: "Citron" },
  { role: "other", label: "Arena" },
  { role: "education", label: "Oliva" },
  { role: "custom", label: "Oliva claro" }
];

const paletteRole = (role: ColorRole): ColorRole => role === "savings" ? "income" : role === "services" ? "housing" : role;

function EntityColorPicker({ id, entity, name, value, onChange }: { id: string; entity: "cuenta" | "tarjeta"; name: string; value: ColorRole; onChange: (role: ColorRole) => boolean }) {
  const [error, setError] = useState("");
  const selectedRole = paletteRole(value);
  const selectedLabel = ENTITY_COLOR_OPTIONS.find((option) => option.role === selectedRole)?.label ?? "Personalizado";
  return (
    <fieldset className="entity-color-field" id={id}>
      <legend>Color de esta {entity}</legend>
      <div className="entity-color-row">
        <div className="entity-color-swatches">
          {ENTITY_COLOR_OPTIONS.map((option) => (
            <button
              key={option.role}
              type="button"
              className="entity-color-swatch"
              style={{ ["--swatch-color" as keyof CSSProperties]: colorVar(option.role) } as CSSProperties}
              aria-label={`Usar color ${option.label} en ${name}`}
              aria-pressed={selectedRole === option.role}
              onClick={() => {
                if (onChange(option.role)) setError("");
                else setError(store.getSnapshot().notice?.message ?? `No se pudo guardar el color de la ${entity}.`);
              }}
            ><span aria-hidden="true">✓</span></button>
          ))}
        </div>
        <small className="entity-color-current">Actual: {selectedLabel}</small>
      </div>
      {error && <small className="field-message error" role="alert">{error}</small>}
    </fieldset>
  );
}
// ---- Cuentas -------------------------------------------------------------------

export function AccountsView({ doc, profile, profiles = [], household, tab = "resumen", houseMembers, onNavigate }: { doc: ProfileDocument; profile?: Profile; profiles?: readonly Profile[]; household?: { id: string; name: string }; tab?: string;
  /** En la casa: sus integrantes, para decir quién movió cada peso de la cuenta común. */
  houseMembers?: HouseMember[]; onNavigate?: (route: RouteId, tab?: string) => void }) {
  const active = tab || "resumen";
  /* U7: cada una recorre todos los movimientos (≈15–80 ms con 4 000); sólo
     cambian con el documento, no en cada render de la pantalla. */
  const accounts = useMemo(() => accountViews(doc), [doc]);
  const activity = useMemo(() => accountActivityViews(doc), [doc]);
  const liquidity = useMemo(() => accountLiquidityViews(doc), [doc]);
  const netWorth = useMemo(() => netWorthView(doc), [doc]);
  const worthLens = useMemo(() => moneyLens(doc, "PEN"), [doc]);
  /* El bloque «todo en PEN» abre un detalle leído con el MISMO lente que su
     cifra: si el detalle leyera el documento sin convertir, su desglose no
     sumaría lo que se tocó (revisión de la PR 9). */
  const combinedWorth = useMemo(() => {
    if (!worthLens.combined) return null;
    const receivable = pendingReceivablesByCurrency(worthLens.doc)[worthLens.currency];
    return {
      liquidity: accountLiquidityViews(worthLens.doc).find((item) => item.currency === worthLens.currency),
      receivable: receivable ? { currency: worthLens.currency, minor: receivable, label: formatMoney(receivable, worthLens.currency) } : undefined
    };
  }, [worthLens]);
  const currentCycle = financialMonthKeyOf(todayISO(), doc.preferences.startDayOfMonth ?? 1);
  const isShared = profile?.kind === "shared";
  // "Me lo deben": informational only — the money already left the account, so it is
  // never added to net worth.
  const openReceivables = receivables(doc).filter((item) => item.pendingMinor > 0);
  // One combined figure only when the user declared a rate, and always labelled as
  // an estimate with its date (ADR-0003): the app never invents an exchange rate.
  // A hoy: un movimiento con fecha futura no es patrimonio de hoy.
  const netWorthTotals = netWorthByCurrency(doc, todayISO());
  const combinedNetWorth = Object.keys(netWorthTotals).length > 1
    ? combinedTotal(netWorthTotals, doc.preferences)
    : null;
  const pendingReceivables = Object.entries(pendingReceivablesByCurrency(doc))
    .map(([currency, minor]) => ({ currency, minor, label: formatMoney(minor, currency) }));
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState(false);
  const [retaking, setRetaking] = useState(false);
  const [contributing, setContributing] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [name, setName] = useState("");
  const [bankName, setBankName] = useState("");
  const [kind, setKind] = useState<"bank" | "wallet" | "cash">("bank");
  const [currencyCode, setCurrencyCode] = useState("PEN");
  const [opening, setOpening] = useState("");
  const [accountScreen, setAccountScreen] = useState<{ id: string; step: "detalle" | "editar" | "retirar" } | null>(null);
  const [worthOpen, setWorthOpen] = useState<string | null>(null);
  /* Una sola cifra de patrimonio con su moneda dentro (referentes: Revolut;
     distribución: «cada cifra una vez»). Antes eran tres bandas seguidas
     —todo en PEN, solo PEN, solo USD— antes de la primera cuenta. */
  const [worthView, setWorthView] = useState<string>(COMBINED_WORTH);
  const accountFormId = useId();
  const [accountErrors, setAccountErrors] = useState<{ name?: string; opening?: string; holders?: string }>({});
  const sharedMembers = profile?.kind === "shared"
    ? (profile.linkedProfileIds ?? []).map((id) => profiles.find((candidate) => candidate.id === id)).filter((candidate): candidate is Profile => Boolean(candidate))
    : [];
  const profileNameById = new Map(profiles.map((candidate) => [candidate.id, candidate.name]));

  const openAccountForm = () => {
    setAdding(true);
    setAccountErrors({});
  };

  const submitAccount = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const openingMinor = parseMoneyToMinor(opening || "0", currencyCode);
    const nextErrors = {
      name: name.trim() ? undefined : "Escribe un nombre para la cuenta.",
      opening: openingMinor == null ? "Ingresa un saldo inicial válido." : undefined,
      holders: profile?.kind === "shared" && sharedMembers.length === 0 ? "Esta casa todavía no tiene integrantes. Agrégalos en Ajustes › Perfiles." : undefined
    };
    if (nextErrors.name || nextErrors.opening || nextErrors.holders) {
      setAccountErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertAccount({
      name: name.trim(),
      bankName: bankName.trim() || undefined,
      holderProfileIds: profile?.kind === "shared" ? sharedMembers.map((member) => member.id) : undefined,
      kind,
      currency: currencyCode,
      openingBalanceMinor: openingMinor ?? 0,
      openingAsOf: todayISO(),
      colorRole: kind === "cash" ? "other" : kind === "wallet" ? "services" : "income",
      iconKey: kind === "wallet" ? "wallet" : kind === "cash" ? "cash" : "bank"
    });
    if (!saved) {
      setAccountErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar la cuenta." });
      return;
    }
    setName(""); setBankName(""); setOpening(""); setKind("bank"); setAccountErrors({}); setAdding(false);
  };

  if (active === "medios") return <InstrumentsView doc={doc} />;

  /* Revamp F6. Eran cuatro fichas sin referencia, filas con dos íconos
   * sueltos que desplegaban cosas debajo, y un «Cierre de liquidez» que
   * repetía los saldos. Ahora: un bloque por moneda con lo que tienes y cómo
   * viene, las acciones de dinero a la vista, y la LISTA de cuentas, donde
   * cada una abre su pantalla con su saldo, su evolución y sus movimientos.
   * «Mover dinero» y los actos con la casa vivían en una pestaña que la
   * navegación nueva ya no alcanza; vuelven aquí. */
  const liquidityOf = new Map(liquidity.map((item) => [item.currency, item]));
  const openAccount = accounts.find((account) => account.id === accountScreen?.id);
  const closeAccount = () => setAccountScreen(null);

  return (
    <div className="domain-view accounts-view" id="accounts-panel" role="tabpanel" aria-label="Cuentas">
      {/* A house owns nothing. By the identity in ADR-0009 everything it holds belongs
          to its members — Σ positions = joint account + cash box — so its own net worth
          is zero by construction, and a rising trend on it would read as the house
          getting richer when it is only holding more of theirs. */}
      {isShared && houseMembers ? (
        <HouseAccount doc={doc} view={houseCycle(doc, currentCycle, houseMembers.map((member) => member.id))} members={houseMembers}
          onMove={accounts.length >= 2 ? () => setMoving(true) : undefined} onAddAccount={openAccountForm}
          onOpenAccount={(id) => setAccountScreen({ id, step: "detalle" })}
          onOpenMovements={() => onNavigate?.("movimientos", "todos")} onOpenAportes={() => onNavigate?.("hogar", "aportes")} />
      ) : <>
      {/* Con «Todo en PEN» el patrimonio de cabecera es el mismo que dibuja la
          lectura de abajo y que muestra Inicio: todas las monedas al tipo
          declarado, marcado como estimado. Los bloques por moneda siguen
          debajo con los montos originales, nombrados «solo PEN» / «solo USD»
          para que no parezcan otra respuesta a la misma pregunta. */}
      {!isShared && worthLens.combined && netWorth.length > 1 && (
        <div className="scope-chips worth-switch" role="radiogroup" aria-label="Moneda del patrimonio">
          {[COMBINED_WORTH, ...netWorth.map((n) => n.currency)].map((code) => (
            <button key={code} type="button" role="radio" aria-checked={worthView === code} className={`scope-chip ${worthView === code ? "is-on" : ""}`.trim()} onClick={() => setWorthView(code)}>
              {code === COMBINED_WORTH ? `Todo en ${worthLens.currency}` : `Solo ${code}`}
            </button>
          ))}
        </div>
      )}
      {!isShared && worthLens.combined && (netWorth.length <= 1 || worthView === COMBINED_WORTH) && (() => {
        const seen = netWorthCompositionTrend(worthLens.doc, currentCycle, 6, worthLens.currency).filter((point) => point.observed);
        const firstSeen = seen[0];
        const lastSeen = seen.at(-1);
        const delta = firstSeen && lastSeen ? lastSeen.netWorthMinor - firstSeen.netWorthMinor : 0;
        const total = netWorthByCurrency(worthLens.doc, todayISO())[worthLens.currency] ?? 0;
        const reference: FigureReference = seen.length > 1 && delta !== 0
          ? { direction: delta > 0 ? "up" : "down", tone: delta > 0 ? "good" : "bad", text: `${delta > 0 ? "subió" : "bajó"} ${formatMoney(Math.abs(delta), worthLens.currency)} desde ${cycleName(firstSeen!.month)} · ${worthLens.estimateShort ?? "estimado"}` }
          : { direction: "flat", tone: "neutral", text: worthLens.estimateShort ?? "estimado" };
        return <Block key="__combined__" label={`${FIGURES.patrimonioNeto.label} · todo en ${worthLens.currency}`} value={formatMoney(total, worthLens.currency)} reference={reference} onOpen={() => setWorthOpen(COMBINED_WORTH)} />;
      })()}
      {netWorth.filter((n) => isShared || !worthLens.combined || netWorth.length <= 1 ? true : worthView === n.currency).map((n) => {
        /* Sólo los meses con registros: antes del primero no había un
           patrimonio de cero, no había balance (ver `observed`). */
        const seen = netWorthCompositionTrend(doc, currentCycle, 6, n.currency).filter((point) => point.observed);
        const firstSeen = seen[0];
        const lastSeen = seen.at(-1);
        const delta = firstSeen && lastSeen ? lastSeen.netWorthMinor - firstSeen.netWorthMinor : 0;
        const reference: FigureReference = isShared
          ? { direction: "flat", tone: "neutral", text: "pertenece a sus integrantes" }
          : seen.length > 1 && delta !== 0
            ? { direction: delta > 0 ? "up" : "down", tone: delta > 0 ? "good" : "bad", text: `${delta > 0 ? "subió" : "bajó"} ${formatMoney(Math.abs(delta), n.currency)} desde ${cycleName(firstSeen!.month)}` }
            : lastSeen
              ? { direction: "flat", tone: "neutral", text: `tienes ${formatMoney(lastSeen.holdingsMinor, n.currency)} · debes ${formatMoney(lastSeen.debtMinor, n.currency)}` }
              : { direction: "flat", tone: "neutral", text: "sin registros todavía" };
        return (
          <Block key={n.currency} label={isShared ? `Lo que la casa tiene · ${n.currency}` : `${FIGURES.patrimonioNeto.label} · ${worthLens.combined ? "solo " : ""}${n.currency}`} value={n.label} reference={reference}
            onOpen={() => setWorthOpen(n.currency)} />
        );
      })}

      <DomainPanel className="accounts-panel">
        <PanelHeading title="Cuentas y billeteras">
          <div className="panel-actions">
            {/* Volver después de una pausa (2026-12-12): todas las cuentas y
                tarjetas al saldo de hoy en una sola hoja. */}
            {!isShared && accounts.length > 0 && <button type="button" className="pill-button" onClick={() => setRetaking(true)} aria-haspopup="dialog">Retomar desde hoy</button>}
            {accounts.length >= 2 && <button type="button" className="pill-button" onClick={() => setMoving(true)} aria-haspopup="dialog"><IconContinue size={15} /> Mover dinero</button>}
            {household && accounts.length >= 1 && <button type="button" className="pill-button" onClick={() => setContributing(true)} aria-haspopup="dialog">{`Aportar a ${household.name}`}</button>}
            {household && profile && accounts.length >= 1 && <button type="button" className="pill-button" onClick={() => setRefunding(true)} aria-haspopup="dialog">La casa me devolvió</button>}
            <button id="new-account" className="pill-button primary" onClick={openAccountForm} aria-haspopup="dialog"><IconAdd size={15} /> Nueva cuenta</button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          {accounts.length ? (
            <ul className="task-row-list account-list">
              {accounts.map((account) => {
                const Icon = account.icon;
                const held = account.availableMinor !== account.balanceMinor;
                /* Quieta dos semanas o más: se dice la fecha, nada más (estudio, 2026-10-03). */
                const lastActivity = lastAccountActivity(doc, account.id);
                const quietSince = lastActivity && daysBetween(lastActivity, todayISO()) >= 14 ? lastActivity : undefined;
                return (
                  <li key={account.id} className="task-row-item">
                    <button type="button" className="task-row category-row account-row" onClick={() => setAccountScreen({ id: account.id, step: "detalle" })}>
                      <span className="task-row-glyph" style={{ color: account.color }} aria-hidden="true">{account.emoji ?? <Icon size={16} />}</span>
                      <span className="task-row-name">{account.name}<small>{[account.bankName, account.kindLabel].filter(Boolean).join(" · ")}</small></span>
                      <strong className="task-row-amount">{account.balanceLabel}</strong>
                      {(held || quietSince || account.holderProfileIds?.length || account.strandedBeforeOpening > 0) ? (
                        <span className="task-row-meta">
                          {held && <span>disponible {account.availableLabel}</span>}
                          {quietSince && <span>sin movimientos desde el {dayMonthLabel(quietSince)}</span>}
                          {account.holderProfileIds?.length ? <span>{account.holderProfileIds.map((id) => profileNameById.get(id) ?? "Perfil retirado").join(" y ")}</span> : null}
                          {account.strandedBeforeOpening > 0 && <span className="tone-bad">movimientos anteriores al saldo inicial</span>}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <PanelEmpty title="Aún no tienes cuentas" detail="Una cuenta es de dónde sale y a dónde entra tu plata. Sin ninguna no hay movimientos que registrar." actionLabel="Crear mi primera cuenta" onAction={openAccountForm} />}
        </div>
      </DomainPanel>

      </>}

      {!isShared && openReceivables.length > 0 && <ReceivablesPanel doc={doc} items={openReceivables} />}

      <RetakeSheet doc={doc} open={retaking} onClose={() => setRetaking(false)} />

      <DetailSheet open={adding} title="Nueva cuenta" onClose={() => setAdding(false)}>
        <form className="inline-category-form panel-form account-create-form" onSubmit={submitAccount}>
          <label className={`field ${accountErrors.name ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(e) => { setName(e.target.value); setAccountErrors((current) => ({ ...current, name: undefined })); }} placeholder="Ej. Cuenta sueldo" aria-invalid={Boolean(accountErrors.name)} aria-describedby={accountErrors.name ? `${accountFormId}-name-error` : undefined} /><FieldError id={`${accountFormId}-name-error`}>{accountErrors.name}</FieldError></label>
          <label className="field"><span>Banco <small>opcional</small></span><input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Ej. BCP" /></label>
          <label className="field"><span>Tipo</span><Select value={kind} onChange={(v) => setKind(v as typeof kind)} ariaLabel="Tipo de cuenta" options={[{ value: "bank", label: "Banco" }, { value: "cash", label: "Efectivo" }, { value: "wallet", label: "Billetera con saldo propio" }]} /></label>
          <label className="field"><span>Moneda</span><Select value={currencyCode} onChange={setCurrencyCode} ariaLabel="Moneda" options={[{ value: "PEN", label: "PEN" }, { value: "USD", label: "USD" }]} /></label>
          <label className={`field ${accountErrors.opening ? "is-error" : ""}`}><span>Saldo inicial</span><span className="input-affix"><b>{simboloDeMoneda(currencyCode)}</b><input inputMode="decimal" value={opening} onChange={(e) => { setOpening(e.target.value); setAccountErrors((current) => ({ ...current, opening: undefined })); }} placeholder="0.00" aria-invalid={Boolean(accountErrors.opening)} aria-describedby={accountErrors.opening ? `${accountFormId}-opening-error` : undefined} /></span><FieldError id={`${accountFormId}-opening-error`}>{accountErrors.opening}</FieldError></label>
          {/* En la casa no se eligen titulares: una cuenta del perfil compartido
              es de quienes lo forman (Gonzalo: «las cuentas de los perfiles
              compartidos no son personales»). Antes era una casilla del
              navegador que había que marcar a mano, y si no, no se creaba. */}
          {profile?.kind === "shared" && (
            <div className={`field ${accountErrors.holders ? "is-error" : ""}`}>
              <span>Titulares</span>
              <p className="account-holders-fixed">{sharedMembers.length ? sharedMembers.map((member) => member.name).join(" y ") : "Nadie todavía"}</p>
              <small className="field-hint">En un perfil compartido, las cuentas son de todos sus integrantes.</small>
              <FieldError id={`${accountFormId}-holders-error`}>{accountErrors.holders}</FieldError>
            </div>
          )}
          <button className="button-primary" type="submit">Crear cuenta</button>
        </form>
      </DetailSheet>

      <DetailSheet open={Boolean(worthOpen)} title={isShared ? `Lo que la casa tiene · ${worthOpen ?? ""}` : worthOpen === COMBINED_WORTH ? `${FIGURES.patrimonioNeto.label} · todo en ${worthLens.currency}` : `${FIGURES.patrimonioNeto.label} · ${worthOpen ?? ""}`} onClose={() => setWorthOpen(null)}>
        {worthOpen === COMBINED_WORTH && combinedWorth && (
          <NetWorthDetail doc={worthLens.doc} currency={worthLens.currency} isShared={false} monthKey={currentCycle}
            liquidity={combinedWorth.liquidity} combined={null} estimate={worthLens.estimate}
            receivable={combinedWorth.receivable} receivableCount={openReceivables.length} />
        )}
        {worthOpen && worthOpen !== COMBINED_WORTH && (
          <NetWorthDetail doc={doc} currency={worthOpen} isShared={isShared} monthKey={currentCycle}
            liquidity={liquidityOf.get(worthOpen)} combined={combinedNetWorth}
            receivable={pendingReceivables.find((amount) => amount.currency === worthOpen)} receivableCount={openReceivables.length} />
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(openAccount)} onClose={closeAccount}
        title={!openAccount ? "" : accountScreen?.step === "editar" ? `Editar ${openAccount.name}` : openAccount.name}>
        {openAccount && accountScreen?.step === "editar" && (
          <AccountEditForm key={openAccount.id} account={openAccount} onDone={() => setAccountScreen({ id: openAccount.id, step: "detalle" })} />
        )}
        {openAccount && accountScreen?.step !== "editar" && isShared && houseMembers && doc.accounts.find((account) => account.id === openAccount.id)?.liquidity === "caja" ? (
          <HouseCajaDetail doc={doc} cajaId={openAccount.id} view={houseCycle(doc, currentCycle, houseMembers.map((member) => member.id))} members={houseMembers} />
        ) : openAccount && accountScreen?.step !== "editar" && (
          <AccountDetail doc={doc} account={openAccount} activity={activity} confirming={accountScreen?.step === "retirar"}
            canMove={accounts.length >= 2}
            canRetake
            onMove={() => { closeAccount(); setMoving(true); }}
            onEdit={() => setAccountScreen({ id: openAccount.id, step: "editar" })}
            onRemove={() => setAccountScreen({ id: openAccount.id, step: "retirar" })}
            onCancelRemove={() => setAccountScreen({ id: openAccount.id, step: "detalle" })}
            onRemoved={closeAccount} />
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(contributing && household)} title="Aportar a la casa" onClose={() => setContributing(false)}>{household && <ContributeForm doc={doc} household={household} onDone={() => setContributing(false)} />}</DetailSheet>
      <DetailSheet open={Boolean(refunding && household && profile)} title="La casa me devolvió" onClose={() => setRefunding(false)}>{household && profile && <RefundForm doc={doc} household={household} memberProfileId={profile.id} onDone={() => setRefunding(false)} />}</DetailSheet>
      <DetailSheet open={moving} title="Mover dinero" onClose={() => setMoving(false)}><MoveMoneyForm doc={doc} onDone={() => setMoving(false)} /></DetailSheet>
    </div>
  );
}

/* Por cobrar: lo que pagaste por otra persona, agrupado por quién te lo
 * devuelve. Antes era sólo una cifra dentro del detalle del patrimonio, sin
 * nombres y sin forma de anotar que ya te pagaron (Gonzalo, 2026-09-26:
 * «¿a quién le voy a cobrar?»). */
function ReceivablesPanel({ doc, items }: { doc: ProfileDocument; items: Receivable[] }) {
  const [settling, setSettling] = useState<Receivable | null>(null);
  const groups = new Map<string, { name: string; items: Receivable[] }>();
  for (const item of items) {
    const name = item.owedBy ?? "Sin anotar a quién";
    const key = name.toLocaleLowerCase("es-PE");
    const group = groups.get(key) ?? { name, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  const totalOf = (list: Receivable[]) => Object.entries(list.reduce<Record<string, number>>((acc, item) => ({ ...acc, [item.currency]: (acc[item.currency] ?? 0) + item.pendingMinor }), {}))
    .map(([currency, minor]) => formatMoney(minor, currency)).join(" · ");
  return (
    <DomainPanel className="receivables-panel">
      <PanelHeading title="Por cobrar" />
      <div className="panel-body">
        {[...groups.values()].map((group) => (
          <section key={group.name} className="receivable-group" aria-label={`Por cobrar a ${group.name}`}>
            <header className="receivable-group-head"><strong>{group.name}</strong><span>{totalOf(group.items)}</span></header>
            <ul className="task-row-list">
              {group.items.map((item) => (
                <li key={item.movementId} className="task-row-item">
                  <div className="task-row receivable-row">
                    <span className="task-row-name">{item.label}<small>{`${dayMonthLabel(item.date)}${item.repaidMinor > 0 ? ` · ya devolvió ${formatMoney(item.repaidMinor, item.currency)}` : ""}`}</small></span>
                    <strong className="task-row-amount">{formatMoney(item.pendingMinor, item.currency)}</strong>
                    <button type="button" className="pill-button" onClick={() => setSettling(item)} aria-haspopup="dialog">Me lo devolvió</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <DetailSheet open={Boolean(settling)} title={settling?.owedBy ? `${settling.owedBy} te devolvió` : "Te devolvieron"} onClose={() => setSettling(null)}>
        {settling && <SettleReceivableForm key={settling.movementId} doc={doc} item={settling} onDone={() => setSettling(null)} />}
      </DetailSheet>
    </DomainPanel>
  );
}

function SettleReceivableForm({ doc, item, onDone }: { doc: ProfileDocument; item: Receivable; onDone: () => void }) {
  const accounts = accountViews(doc).filter((account) => account.currency === item.currency);
  const original = doc.movements.find((m) => m.id === item.movementId);
  const startAccount = original?.kind === "expense" && original.paymentMethod === "debit" && accounts.some((a) => a.id === original.accountId) ? original.accountId! : accounts[0]?.id ?? "";
  const [accountId, setAccountId] = useState(startAccount);
  const [amount, setAmount] = useState((item.pendingMinor / 100).toFixed(2));
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | undefined>();
  const formId = useId();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, item.currency);
    if (!minor || minor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    if (minor > item.pendingMinor) { setError(`Falta cobrar ${formatMoney(item.pendingMinor, item.currency)}; no más.`); focusFirstInvalid(event.currentTarget); return; }
    if (!store.settleReceivable(item.movementId, { accountId, amountMinor: minor, date })) { setError(store.getSnapshot().notice?.message ?? "No se pudo registrar."); return; }
    onDone();
  };
  if (accounts.length === 0) return <p className="field-note">{`No tienes una cuenta en ${item.currency} donde recibirlo.`}</p>;
  return (
    <form className="inline-category-form panel-form transfer-form" onSubmit={submit}>
      <div className="field"><span>Entró a</span><Select value={accountId} onChange={setAccountId} ariaLabel="Cuenta donde entró" options={accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` }))} /></div>
      <label className={`field ${error ? "is-error" : ""}`}><span>Monto</span>
        <input id={`${formId}-amount`} inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-amount-error` : undefined} />
        <FieldError id={`${formId}-amount-error`}>{error}</FieldError>
      </label>
      <div className="field"><span>Fecha</span><DateField value={date} onChange={setDate} ariaLabel="Fecha de la devolución" /></div>
      <div className="form-actions"><button type="submit" className="button-primary">Registrar</button></div>
    </form>
  );
}

/** La clave de `worthOpen` para el bloque «todo en {base}»: no es una moneda. */
const COMBINED_WORTH = "__todo__";

function NetWorthDetail({ doc, currency, isShared, monthKey, liquidity, combined, estimate, receivable, receivableCount }: {
  doc: ProfileDocument;
  currency: string;
  isShared: boolean;
  monthKey: string;
  liquidity?: ReturnType<typeof accountLiquidityViews>[number];
  combined: ReturnType<typeof combinedTotal> | null;
  /** Presente cuando `doc` ya viene convertido a `currency`: todo el detalle es estimado. */
  estimate?: string;
  receivable?: { currency: string; minor: number; label: string };
  receivableCount: number;
}) {
  const ctx: ReadingContext = { doc, monthKey, cur: currency, base: currency, unit: simboloDeMoneda(currency), today: todayISO(), shared: isShared, combined: Boolean(estimate), estimate, categories: [] };
  return (
    <section className="cost-detail">
      {!isShared && <NetWorthReading ctx={ctx} />}
      <dl className="cost-figures">
        {liquidity && <div><dt>En cuentas</dt><dd>{liquidity.balanceLabel}</dd></div>}
        {liquidity && liquidity.availablePercent < 100 && <div><dt>Disponible para usar</dt><dd>{liquidity.availableLabel}</dd></div>}
        {liquidity && liquidity.availablePercent < 100 && <div><dt>Apartado o comprometido</dt><dd>{liquidity.committedLabel}</dd></div>}
        {/* «Me lo deben»: informativo; la plata ya salió, así que nunca suma al patrimonio. */}
        {receivable && <div><dt>Por cobrar</dt><dd>{receivable.label}</dd></div>}
        {combined && <div><dt>{`Todo en ${combined.base}`}</dt><dd>{formatMoney(combined.minor, combined.base)}</dd></div>}
      </dl>
      {receivable && <p className="detail-note">{receivableCount} {receivableCount === 1 ? "gasto marcado" : "gastos marcados"} «por cobrar». No se suma al patrimonio: la plata ya salió.</p>}
      {estimate && <p className="detail-note">{estimate}</p>}
      {combined && <p className="detail-note">Estimado con tu tipo de cambio del {dateLong(doc.preferences.manualFxRate?.asOf ?? "")}.</p>}
      {!isShared && <p className="detail-note">Lo que tienes en tus cuentas menos lo que debes en tarjetas y préstamos.</p>}
    </section>
  );
}

function AccountDetail({ doc, account, activity, confirming, canMove, canRetake = false, onMove, onEdit, onRemove, onCancelRemove, onRemoved }: {
  doc: ProfileDocument;
  account: ReturnType<typeof accountViews>[number];
  activity: AccountActivityView[];
  confirming: boolean;
  canMove: boolean;
  /** Sólo en un libro personal: ver `store.retakeFrom`. */
  canRetake?: boolean;
  onMove: () => void; onEdit: () => void; onRemove: () => void; onCancelRemove: () => void; onRemoved: () => void;
}) {
  const today = todayISO();
  const points = monthEnds(today, 6, doc.preferences.startDayOfMonth ?? 1).filter((m) => m.asOf >= account.openingAsOf).map((m) => ({ label: m.label, minor: accountBalance(doc, account.id, m.asOf) }));
  const change = changeSentence(points, account.currency, "Tu saldo", true);
  const recent = activity.filter((item) => item.accountIds.includes(account.id)).slice(0, 8)
    .map((item) => ({ ...item, legs: item.legs.filter((leg) => leg.accountId === account.id) }));
  /* Al elegir «Conservar» la confirmación desaparece con el botón que tenía el
     foco, y el foco caía al <body>: con teclado o lector de pantalla había que
     volver a recorrer la hoja desde arriba. Vuelve al botón que la abrió. */
  const archiveButton = useRef<HTMLButtonElement>(null);
  /* Cuadrar con el banco (Gonzalo, 2026-09-26): un descuadre de S/ 610.00 se
     encontró a mano, comparando capturas. Aquí se escribe el saldo que muestra
     el banco y la app dice la diferencia, hacia qué lado, y deja a la vista
     los movimientos de esta cuenta para buscarla. No registra ningún ajuste
     por su cuenta: la diferencia es un dato a revisar. Si la persona decide que
     el banco manda (2026-12-12, «retomar desde hoy»), «Usar este saldo desde
     hoy» guarda un punto de partida, nunca un gasto o ingreso inventado. */
  const [reconciling, setReconciling] = useState(false);
  const [bankText, setBankText] = useState("");
  const bankMinor = parseMoneyToMinor(bankText, account.currency);
  const gap = bankMinor == null ? null : bankMinor - account.balanceMinor;
  const checkpoints = accountCheckpointViews(doc, account.id).slice().reverse();
  const useBankBalance = () => {
    if (bankMinor == null) return;
    if (store.retakeFrom({ accounts: [{ id: account.id, balanceMinor: bankMinor }] })) { setReconciling(false); setBankText(""); }
  };
  const wasConfirming = useRef(confirming);
  useEffect(() => {
    if (wasConfirming.current && !confirming) archiveButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  return (
    <section className="account-detail">
      <dl className="cost-figures">
        <div><dt>Saldo</dt><dd>{account.balanceLabel}</dd></div>
        {account.availableMinor !== account.balanceMinor && <div><dt>Disponible para usar</dt><dd>{account.availableLabel}</dd></div>}
        <div><dt>Tipo</dt><dd>{[account.kindLabel, account.liquidityLabel].filter(Boolean).join(" · ")}</dd></div>
        {account.bankName && <div><dt>Banco</dt><dd>{account.bankName}</dd></div>}
      </dl>
      {account.strandedBeforeOpening > 0 && (
        <p className="detail-note tone-bad">{account.strandedBeforeOpening === 1 ? "1 movimiento es anterior" : `${account.strandedBeforeOpening} movimientos son anteriores`} al {withDate(dateLabel, account.openingAsOf)}, la fecha de su saldo inicial: {account.strandedBeforeOpening === 1 ? "no entra" : "no entran"} en ningún saldo anterior a esa fecha.</p>
      )}
      <div className="credit-trend">
        <p className="credit-trend-conclusion">{change.text}</p>
        <TrendArea points={points} tone={change.tone} currency={account.currency} label={`Saldo de ${account.name} en los últimos 6 meses. ${change.text}`} />
      </div>
      {confirming ? (
        <InlineDeleteConfirmation
          ariaLabel={`Confirmar archivo de ${account.name}`}
          title="¿Retirar esta cuenta?"
          detail="Si tiene movimientos se archivará; si está vacía se retirará."
          confirmLabel="Archivar o retirar"
          onCancel={onCancelRemove}
          onConfirm={() => { if (store.removeAccount(account.id)) onRemoved(); }}
        />
      ) : (
        <div className="detail-actions">
          {reconciling ? (
            <div className="reconcile" role="group" aria-label={`Cuadrar ${account.name} con el banco`}>
              <label className="field"><span>Saldo que te muestra el banco hoy</span>
                <span className="input-affix"><b>{simboloDeMoneda(account.currency)}</b><input autoFocus inputMode="decimal" value={bankText} onChange={(event) => setBankText(event.target.value)} placeholder="0.00" /></span>
              </label>
              {gap != null && (
                <div className={`reconcile-result ${gap === 0 ? "is-ok" : "is-off"}`} aria-live="polite">
                  <dl>
                    <div><dt>La app</dt><dd>{account.balanceLabel}</dd></div>
                    <div><dt>Tu banco</dt><dd>{formatMoney(bankMinor!, account.currency)}</dd></div>
                    <div><dt>Diferencia</dt><dd>{gap === 0 ? "Cuadra" : `${gap > 0 ? "+" : "−"}${formatMoney(Math.abs(gap), account.currency)}`}</dd></div>
                  </dl>
                  <p>{gap === 0 ? "Tus registros coinciden con el banco."
                    : gap > 0 ? "El banco tiene más de lo que dice la app: busca un gasto registrado que todavía no sale del banco, o un ingreso que no registraste."
                    : "El banco tiene menos de lo que dice la app: busca un gasto que no registraste o un monto distinto al del banco."}</p>
                </div>
              )}
              <div className="reconcile-actions">
                {canRetake && gap != null && gap !== 0 && <button className="button-primary" type="button" onClick={useBankBalance}>Usar este saldo desde hoy</button>}
                <button className="button-secondary" type="button" onClick={() => { setReconciling(false); setBankText(""); }}>{gap != null && gap !== 0 ? "Revisar después" : "Listo"}</button>
              </div>
              {canRetake && gap != null && gap !== 0 && <p className="detail-note">Usar este saldo no inventa un gasto ni un ingreso: la cuenta sigue desde lo que dice tu banco, y lo de antes se queda en su fecha.</p>}
            </div>
          ) : <button className="button-secondary" type="button" onClick={() => setReconciling(true)}>Cuadrar con el banco</button>}
          {canMove && <button className="button-primary" type="button" onClick={onMove}>Mover dinero</button>}
          <button className="button-secondary" type="button" onClick={onEdit}>Editar cuenta</button>
          <button ref={archiveButton} className="button-secondary is-danger" type="button" onClick={onRemove}><IconDelete size={15} /> Archivar cuenta</button>
        </div>
      )}
      {checkpoints.length > 0 && (
        <section className="account-detail-activity" aria-label={`Puntos de partida de ${account.name}`}>
          <h3 className="task-block-label">Puntos de partida</h3>
          <ul className="task-row-list">
            {checkpoints.map((cp) => (
              <li key={cp.id} className="task-row-item">
                <div className="task-row checkpoint-row">
                  <span className="task-row-name">Saldo desde el {withDate(dateLabel, cp.date)}<small>{cp.gapMinor === 0 ? "Cuadraba con lo registrado" : `Sin registrar antes: ${cp.gapMinor > 0 ? "+" : "−"}${formatMoney(Math.abs(cp.gapMinor), account.currency)} · no cuenta como gasto ni ingreso`}</small></span>
                  <strong className="task-row-amount">{formatMoney(cp.balanceMinor, account.currency)}</strong>
                  <button type="button" className="text-button" onClick={() => store.removeCheckpoint(cp.id)} aria-label={`Quitar el punto de partida del ${withDate(dateLabel, cp.date)}`}>Quitar</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="account-detail-activity" aria-label={`Últimos movimientos de ${account.name}`}>
        <h3 className="task-block-label">Últimos movimientos</h3>
        {recent.length ? (
          <ul className="task-row-list">
            {recent.map((item) => {
              const incoming = item.legs.every((leg) => leg.direction === "in");
              const kindLabel = item.kind === "income" ? "Ingreso" : item.kind === "expense" ? "Gasto" : "Transferencia";
              return (
                <li key={item.id} className="task-row-item">
                  <div className="task-row account-move-row">
                    <span className={`task-row-glyph ${incoming ? "is-in" : "is-out"}`} aria-hidden="true">{incoming ? <IconInflow size={16} /> : <IconOutflow size={16} />}</span>
                    <span className="task-row-name">{item.title}<small>{/* Una transferencia dice ADÓNDE fue: «Transferencia · 24 set.» no
                      decía si la plata fue a ahorros o a la tarjeta. */}{item.kind === "transfer" ? item.detail : kindLabel} · {withDate(dateLabel, item.date)}</small></span>
                    <strong className="task-row-amount">{item.legs.map((leg) => `${leg.direction === "in" ? "+" : "−"}${leg.amountLabel}`).join(" ")}</strong>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="detail-note">Sin movimientos todavía.</p>}
      </section>
    </section>
  );
}

function AccountEditForm({ account, onDone }: { account: ReturnType<typeof accountViews>[number]; onDone: () => void }) {
  const formId = useId();
  const [name, setName] = useState(account.name);
  const [bank, setBank] = useState(account.bankName ?? "");
  const [emoji, setEmoji] = useState(account.emoji ?? "");
  const [error, setError] = useState<string>();
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para la cuenta."); focusFirstInvalid(event.currentTarget); return; }
    const ok = store.upsertAccount({ id: account.id, name: name.trim(), currency: account.currency, bankName: bank.trim() || undefined, emoji: emoji || undefined });
    if (!ok) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar la cuenta."); return; }
    onDone();
  };
  return (
    <form className="inline-category-form panel-form account-edit-form" onSubmit={save}>
      <label className={`field ${error ? "is-error" : ""}`}><span>Nombre</span><input value={name} onChange={(e) => { setName(e.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /><FieldError id={`${formId}-error`}>{error}</FieldError></label>
      <label className="field"><span>Banco <small>opcional</small></span><input value={bank} onChange={(e) => setBank(e.target.value)} placeholder="Ej. BCP" /></label>
      <EmojiField value={emoji} onChange={setEmoji} label="Emoji de la cuenta" />
      <EntityColorPicker id={`account-color-${account.id}`} entity="cuenta" name={account.name} value={account.colorRole} onChange={(colorRole) => store.upsertAccount({ id: account.id, name: account.name, currency: account.currency, colorRole })} />
      <button className="button-primary" type="submit">Guardar</button>
    </form>
  );
}

// Depositing into the joint account is not an ordinary transfer: it is one act with two
// legs (ADR-0005 case 2). It is recorded HERE, from your own book, because choosing the
// account it leaves from requires knowing your accounts — and the house must not.
function ContributeForm({ doc, household, onDone }: { doc: ProfileDocument; household: { id: string; name: string }; onDone: () => void }) {
  const accounts = accountViews(doc);
  const [from, setFrom] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | undefined>();
  const formId = useId();
  const fromAccount = accounts.find((account) => account.id === from);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, fromAccount?.currency ?? "PEN");
    if (!minor || minor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    const saved = store.addContribution({
      amountMinor: minor, date: todayISO(), fromAccountId: from,
      toProfileId: household.id, note: `Aporte a ${household.name}`
    });
    if (!saved) { setError(store.getSnapshot().notice?.message ?? "No se pudo registrar el aporte."); return; }
    setAmount(""); setError(undefined); onDone();
  };

  return (
    <form className="inline-category-form panel-form transfer-form" onSubmit={submit}>
      <div className={`field ${error ? "is-error" : ""}`}>
        <span>Sale de</span>
        <Select value={from} onChange={setFrom} ariaLabel="Cuenta de origen del aporte"
          options={accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currency}` }))} />
      </div>
      <div className={`field ${error ? "is-error" : ""}`} aria-invalid={Boolean(error)}>
        <span>Monto</span>
        <input id={`${formId}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} placeholder="0.00" />
        <FieldError id={`${formId}-amount-error`}>{error}</FieldError>
      </div>
      <p className="household-rule">Queda anotado en {household.name} que aportaste tú, sin decir de qué cuenta salió.</p>
      <div className="form-actions"><button type="submit" className="button-primary">Registrar aporte</button></div>
    </form>
  );
}

// ADR-0005 case 4, from the side of the person being paid back. The house is the one
// acting — the money leaves the joint account — but the destination is a card or an
// account of theirs, which only their own book knows. So it is recorded here, and the
// writer resolves the joint account on its own.
// The word is "devolver", never "pagar la deuda": this household counts everything as
// contribution, and naming it a debt turns a shared account into a claim.
// Y va a una CUENTA, nunca a una tarjeta: «la casa nunca paga tarjetas; cada quien
// paga la suya» (Gonzalo, 2026-09-26). Lo adelantado se descuenta del abono, y esto
// sólo existe para el mes en que pesa esperar al abono siguiente.
function RefundForm({ doc, household, memberProfileId, onDone }: { doc: ProfileDocument; household: { id: string; name: string }; memberProfileId: string; onDone: () => void }) {
  const accounts = accountViews(doc);
  const targets = accounts.map((account) => ({ value: `account:${account.id}`, label: `${account.name} · ${account.currency}` }));
  const [target, setTarget] = useState(targets[0]?.value ?? "");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | undefined>();
  const formId = useId();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, "PEN");
    if (!minor || minor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    const [, id] = target.split(":");
    const saved = store.addHouseholdSettlement({
      sharedProfileId: household.id, memberProfileId, amountMinor: minor, date: todayISO(),
      note: `Devolución de ${household.name}`,
      target: { kind: "account", id }
    });
    if (!saved) { setError(store.getSnapshot().notice?.message ?? "No se pudo registrar la devolución."); return; }
    setAmount(""); setError(undefined); onDone();
  };

  if (targets.length === 0) return null;
  return (
    <form className="inline-category-form panel-form transfer-form" onSubmit={submit}>
      <div className="field">
        <span>Entra a</span>
        <Select value={target} onChange={setTarget} ariaLabel="Destino de la devolución" options={targets} />
      </div>
      <div className={`field ${error ? "is-error" : ""}`} aria-invalid={Boolean(error)}>
        <span>Monto</span>
        <input id={`${formId}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} placeholder="0.00" />
        <FieldError id={`${formId}-amount-error`}>{error}</FieldError>
      </div>
      <p className="household-rule">Sale de la cuenta común de {household.name} y baja lo que queda por devolverte. No es un gasto nuevo de la casa.</p>
      <div className="form-actions"><button type="submit" className="button-primary">Registrar devolución</button></div>
    </form>
  );
}

function MoveMoneyForm({ doc, onDone }: { doc: ProfileDocument; onDone: () => void }) {
  const accounts = accountViews(doc);
  const [from, setFrom] = useState(accounts[0]?.id ?? "");
  const [to, setTo] = useState(accounts[1]?.id ?? accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [amountTo, setAmountTo] = useState("");
  const formId = useId();
  const [errors, setErrors] = useState<{ to?: string; amount?: string; amountTo?: string }>({});
  const fromAccount = accounts.find((account) => account.id === from);
  const toAccount = accounts.find((account) => account.id === to);
  const crossCurrency = Boolean(fromAccount && toAccount && fromAccount.currency !== toAccount.currency);
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, fromAccount?.currency ?? "PEN");
    const receivedMinor = crossCurrency ? parseMoneyToMinor(amountTo, toAccount?.currency ?? "PEN") : undefined;
    const nextErrors = {
      to: from === to ? "Elige una cuenta de destino distinta." : undefined,
      amount: !minor || minor <= 0 ? "Ingresa un monto mayor que cero." : undefined,
      amountTo: crossCurrency && (!receivedMinor || receivedMinor <= 0) ? "Ingresa el monto exacto recibido en la moneda de destino." : undefined
    };
    if (nextErrors.to || nextErrors.amount || nextErrors.amountTo) {
      setErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const validMinor = minor ?? 0;
    const saved = store.addMovement({ kind: "transfer", amountMinor: validMinor, amountToMinor: receivedMinor ?? undefined, date: todayISO(), from: { kind: "account", id: from }, to: { kind: "account", id: to } });
    if (!saved) {
      setErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo registrar la transferencia." });
      return;
    }
    setAmount(""); setAmountTo(""); setErrors({});
    onDone();
  };
  if (accounts.length < 2) return null;
  return (
    <form className="inline-category-form panel-form transfer-form" onSubmit={submit}>
      <label className="field"><span>Desde</span><Select value={from} onChange={(value) => { setFrom(value); setErrors({}); }} ariaLabel="Desde" options={accountSelectOptions(accounts)} /></label>
      <label className={`field ${errors.to ? "is-error" : ""}`}><span>Hacia</span><Select value={to} onChange={(value) => { setTo(value); setErrors((current) => ({ ...current, to: undefined })); }} ariaLabel="Hacia" options={accountSelectOptions(accounts)} invalid={Boolean(errors.to)} describedBy={errors.to ? `${formId}-to-error` : undefined} /><FieldError id={`${formId}-to-error`}>{errors.to}</FieldError></label>
      <label className={`field ${errors.amount ? "is-error" : ""}`}><span>Monto enviado</span><span className="input-affix"><b>{simboloDeMoneda(fromAccount?.currency ?? "PEN")}</b><input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setErrors((current) => ({ ...current, amount: undefined })); }} placeholder="0.00" aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${formId}-amount-error` : undefined} /></span><FieldError id={`${formId}-amount-error`}>{errors.amount}</FieldError></label>
      {crossCurrency && <label className={`field ${errors.amountTo ? "is-error" : ""}`}><span>Monto recibido · {toAccount?.currency}</span><span className="input-affix"><b>{simboloDeMoneda(toAccount?.currency ?? "PEN")}</b><input inputMode="decimal" value={amountTo} onChange={(e) => { setAmountTo(e.target.value); setErrors((current) => ({ ...current, amountTo: undefined })); }} placeholder="0.00" aria-invalid={Boolean(errors.amountTo)} aria-describedby={errors.amountTo ? `${formId}-received-error` : undefined} /></span><FieldError id={`${formId}-received-error`}>{errors.amountTo}</FieldError></label>}
      <button className="button-primary" type="submit">Transferir</button>
    </form>
  );
}

// ---- Crédito -------------------------------------------------------------------

export function CreditView({ doc, tab = "resumen", shared = false, monthKey, members = [], onNotify }: { doc: ProfileDocument; tab?: string; shared?: boolean; monthKey?: string; members?: { id: string; name: string }[]; onNotify?: (message: string, undo?: boolean) => void }) {
  if (tab === "compromisos") return <CreditCommitmentsView doc={doc} />;
  if (tab === "prestamos") return <LoansView doc={doc} />;
  return <CreditSummaryView doc={doc} shared={shared} monthKey={monthKey} members={members} onNotify={onNotify} />;
}

// Crédito › Compromisos — the forward half of the section. Resumen answers "what do I
// owe today"; this answers "what do I already owe from here on", which the statement
// balance cannot show: an installment purchase consumes the line on day one but bills
// one quota at a time.
/* Lo que hace falta para declarar unas cuotas de la casa: sus categorías —que
 * viven en el libro compartido, no en éste— y el acto. Ausente cuando no hay
 * casa, y entonces la fila no ofrece nada. */
export interface HouseholdDeclaration {
  name: string;
  categories: { id: string; name: string }[];
  declare: (cardId: string, planId: string, categoryId: string, split?: Split) => boolean;
}

/* Deudas › Cuotas (revamp F5). Eran cuatro fichas de cifra sin referencia,
 * un gráfico sin conclusión y dos columnas de tarjetas con todo desplegado.
 * Ahora: un bloque con lo comprometido y su referencia (la cuota del próximo
 * estado), el gráfico con su frase arriba, y dos LISTAS —las compras en
 * cuotas y el costo de cada tarjeta— donde tocar una fila abre su pantalla. */
function CreditCommitmentsView({ doc }: { doc: ProfileDocument }) {
  const view = useMemo(() => commitmentsView(doc), [doc]);
  const casa = householdOf(store.getSnapshot().registry);
  const household: HouseholdDeclaration | undefined = casa ? {
    name: casa.name,
    categories: store.householdCategories(casa.id).map((category) => ({ id: category.id, name: category.name })),
    declare: (cardId, planId, categoryId, split) => store.declareOpeningInstallmentsForHousehold({ split,
      cardId, planId, sharedProfileId: casa.id, payerProfileId: store.getSnapshot().registry.activeProfileId,
      /* Fijo: unas cuotas son el mismo monto cada ciclo mientras duren («van a
         salir de la cuenta mancomunada como un gasto fijo por tres meses»). */
      sharedCategoryId: categoryId, behavior: "fixed"
    })
  } : undefined;
  const costs = creditCostViews(doc);
  const cards = cardViews(doc);
  const [currency, setCurrency] = useState<string | null>(null);
  const [schedule, setSchedule] = useState(false);
  const [openPlan, setOpenPlan] = useState<string | null>(null);
  const [openCost, setOpenCost] = useState<string | null>(null);
  const currencies = [...new Set([...view.byMonth, ...costs].map((entry) => entry.currency))];
  const lane = currency && currencies.includes(currency) ? currency : currencies[0] ?? "PEN";
  const laneMonths = view.byMonth.filter((entry) => entry.currency === lane);
  const lanePlans = view.plans.filter((plan) => plan.currency === lane);
  const laneCosts = costs.filter((cost) => cost.currency === lane);

  const committed = view.committed.find((amount) => amount.currency === lane);
  const nextMonth = view.nextMonth.find((amount) => amount.currency === lane);
  const interest = view.interest.find((amount) => amount.currency === lane);

  const badgeOf = (match: (card: (typeof cards)[number]) => boolean) => {
    const card = cards.find(match);
    return card
      ? <IssuerBadge text={card.shortLabel ?? issuerMonogram(card.issuerName, card.name)} color={card.color} on={cardTone(card.colorRole).on} />
      : <IconDebt size={16} />;
  };

  // La frase que va sobre el gráfico: lo que el gráfico dice, dicho.
  const last = laneMonths[laneMonths.length - 1];
  const peak = laneMonths.reduce<(typeof laneMonths)[number] | undefined>((top, entry) => (!top || entry.amountMinor > top.amountMinor ? entry : top), undefined);
  const flat = laneMonths.every((entry) => entry.amountMinor === laneMonths[0]?.amountMinor);
  const conclusion = !last || !peak ? ""
    : laneMonths.length === 1 ? `Sólo queda una cuota: ${last.amountLabel} en ${last.monthLabel}.`
    : flat ? `Pagas ${last.amountLabel} al mes en cuotas hasta ${last.monthLabel}.`
    : `El mes más cargado es ${peak.monthLabel}, con ${peak.amountLabel}; la última cuota cae en ${last.monthLabel}.`;

  const reference: FigureReference = nextMonth && laneMonths[0]
    ? { direction: "flat", tone: "neutral", text: `${nextMonth.label} en el estado de ${laneMonths[0].monthLabel} · ${interest && interest.minor > 0 ? `incluye ${interest.label} de interés` : "sin intereses"}` }
    : { missing: "sin compras en cuotas" };

  const plan = lanePlans.find((entry) => entry.movementId === openPlan);
  const cost = laneCosts.find((entry) => entry.cardId === openCost);

  return (
    <div className="domain-view commitments-view" id="credit-panel" role="tabpanel" aria-label="Cuotas">
      {currencies.length > 1 && (
        <div className="scope-chips" role="radiogroup" aria-label="Moneda de las cuotas">
          {currencies.map((code) => (
            <button key={code} type="button" role="radio" aria-checked={lane === code} className={`scope-chip ${lane === code ? "is-on" : ""}`.trim()} onClick={() => setCurrency(code)}>
              {code === "USD" ? "Dólares" : "Soles"}
            </button>
          ))}
        </div>
      )}

      <Block label={`Cuotas por pagar · ${lane}`} value={committed?.label ?? NO_FIGURE} reference={reference} openLabel="Ver por estado de cuenta" onOpen={() => setSchedule(true)} />

      {laneMonths.length > 0 && (
        <DomainPanel className="commitments-panel">
          <PanelHeading title="Cuotas por estado de cuenta" />
          <div className="panel-body">
            <p className="chart-conclusion">{conclusion}</p>
            <Suspense fallback={<ChartLoading label="Cargando el calendario de cuotas…" />}>
              <BarChart
                values={laneMonths.map((entry) => entry.amountMinor / 100)}
                labels={laneMonths.map((entry) => entry.monthLabel)}
                label="Cuotas por mes"
                unit={simboloDeMoneda(lane)}
                color={`var(--data-2, ${colorVar("debt")})`}
              />
            </Suspense>
          </div>
        </DomainPanel>
      )}

      <DomainPanel className="commitments-plans">
        <PanelHeading title="Compras en cuotas" />
        <div className="panel-body">
          {lanePlans.length ? (
            <ul className="task-row-list plan-list">
              {lanePlans.map((entry) => (
                <ProgressRow key={entry.movementId}
                  glyph={badgeOf((card) => card.id === entry.openingPlan?.cardId || card.name === entry.cardName)}
                  name={entry.label}
                  detail={entry.householdLabel ? `${entry.cardName} · para la casa` : entry.cardName}
                  amount={entry.remainingLabel}
                  percent={entry.percent}
                  barLabel={`${entry.progressLabel} pagadas`}
                  /* «Sin intereses» vivía sólo en la hoja: es lo primero que uno
                     quiere saber de una compra en cuotas, así que va en la fila. */
                  meta={[entry.progressLabel, ...(entry.removedLabel ? [entry.removedLabel] : []), `${entry.perInstallmentLabel} al mes`, ...(entry.interestFree ? ["sin intereses"] : []), ...(entry.nextPaidOn ? [`próxima ${withDate(dateLabel, entry.nextPaidOn)}`] : [])]}
                  onOpen={() => setOpenPlan(entry.movementId)} />
              ))}
            </ul>
          ) : (
            <div className="panel-empty">
              <strong>Aún no hay compras en cuotas</strong>
              <span>Registra un gasto a crédito con cuotas para seguir su avance aquí.</span>
            </div>
          )}
        </div>
      </DomainPanel>

      {laneCosts.length > 0 && (
        <DomainPanel className="commitments-cost">
          <PanelHeading title="Costo de tu crédito" />
          <div className="panel-body">
            <ul className="task-row-list cost-list">
              {laneCosts.map((entry) => (
                <li key={`${entry.cardId}-${entry.currency}`} className="task-row-item cost-row">
                  <button type="button" className="task-row category-row" onClick={() => setOpenCost(entry.cardId)}>
                    <span className="task-row-glyph" aria-hidden="true">{badgeOf((card) => card.id === entry.cardId)}</span>
                    <span className="task-row-name">{entry.cardName}<small>Deuda sujeta a intereses</small></span>
                    <strong className="task-row-amount">{entry.revolvingLabel}</strong>
                    <span className="task-row-meta">
                      {entry.rateStated
                        ? <><span>{entry.rateLabel}</span><span>{entry.monthlyInterestLabel} de interés en un mes</span></>
                        : <span className="cost-missing">Tasa anual sin registrar</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </DomainPanel>
      )}

      <DetailSheet open={schedule} title={`Cuotas por estado de cuenta · ${lane}`} onClose={() => setSchedule(false)}>
        {laneMonths.length ? (
          <ol className="commitment-months">
            {laneMonths.map((entry) => (
              <li key={entry.month}>
                <span className="commitment-month">{entry.monthLabel}</span>
                <span className="commitment-count">{entry.planCount} {entry.planCount === 1 ? "cuota" : "cuotas"}</span>
                <strong>{entry.amountLabel}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <div className="panel-empty">
            <strong>Sin cuotas pendientes</strong>
            <span>Cuando registres un gasto a crédito en cuotas, aquí verás cuánto cae cada mes antes de gastar nada nuevo.</span>
          </div>
        )}
        <p className="detail-note">Todo lo pactado que aún no vence, incluida la cuota del próximo estado.</p>
      </DetailSheet>

      <DetailSheet open={Boolean(plan)} title={plan?.label ?? ""} onClose={() => setOpenPlan(null)}>
        {plan && <InstallmentPlanDetail key={plan.movementId} plan={plan} household={household} onDone={() => setOpenPlan(null)} />}
      </DetailSheet>

      <DetailSheet open={Boolean(cost)} title={cost ? `Costo · ${cost.cardName}` : ""} onClose={() => setOpenCost(null)}>
        {cost && <CreditCostDetail cost={cost} />}
      </DetailSheet>
    </div>
  );
}

/* La cifra del encabezado DICE QUÉ ES.
 *
 * Iba sin rótulo bajo el título «Costo de tu crédito», así que se leía como
 * el costo, y no lo es: es el saldo que quedaría revolviendo. Medido con el
 * libro de prueba de la demo, las cuatro filas decían un número y justo debajo
 * «Agrega la TEA… para ver cuánto cuesta financiarla» — o sea, una cifra
 * arriba y la confesión de que el costo no se puede calcular abajo. La
 * primera lectura era «tu crédito te cuesta S/ 641.25». */
function CreditCostDetail({ cost }: { cost: CreditCostView }) {
  return (
    <section className="cost-detail">
      <dl className="cost-figures">
        <div><dt>Deuda sujeta a intereses</dt><dd>{cost.revolvingLabel}</dd></div>
        <div><dt>Tasa</dt><dd className={cost.rateStated ? undefined : "cost-missing"}>{cost.rateStated ? cost.rateLabel : "Sin declarar"}</dd></div>
        {cost.rateStated && <div><dt>Interés de un mes</dt><dd>{cost.monthlyInterestLabel}</dd></div>}
        {/* Sin pago mínimo declarado, la fila PERDÍA en silencio la línea
            más útil de todas —«pagando solo el mínimo»— y nadie sabía qué
            faltaba para recuperarla. */}
        {cost.rateStated && <div><dt>Pago mínimo</dt><dd>{cost.minimumLabel ?? <span className="cost-missing">Sin declarar</span>}</dd></div>}
        {cost.payoffLabel && (
          <div>
            <dt>Pagando solo el mínimo</dt>
            <dd className={cost.amortizes ? undefined : "cost-warning"}>{cost.amortizes ? cost.payoffLabel : "No baja"}</dd>
          </div>
        )}
        {cost.amortizes && cost.payoffInterestLabel && (
          <div><dt>Interés total de esa ruta</dt><dd className="cost-warning">{cost.payoffInterestLabel}</dd></div>
        )}
      </dl>
      {(!cost.rateStated || !cost.minimumLabel) && (
        <p className="detail-note">La tasa y el pago mínimo se declaran en Deudas › Tarjetas, desde el menú ⋯ de {cost.cardName} › Configurar línea.</p>
      )}
      <p className="guidance-disclaimer" role="note">{GUIDANCE_DISCLAIMER}</p>
    </section>
  );
}

/* «Llevar a gasto compartido», como formulario suelto: lo abre Deudas ›
 * Cuotas y también Inicio, junto al pago de la tarjeta que trae esa cuota
 * (Gonzalo, 2026-12-12: «la deuda de mi tarjeta se puede marcar: esto es mío
 * y esto se paga con el aporte de la casa»). Un solo paso, en el perfil
 * personal, que escribe en los dos libros. */
export function LlevarACasaForm({ label, perInstallmentLabel, cardName, household, cardId, planId, onDone, onCancel }: {
  label: string; perInstallmentLabel: string; cardName: string; household: HouseholdDeclaration;
  cardId: string; planId: string; onDone: () => void; onCancel: () => void;
}) {
  const [categoryId, setCategoryId] = useState(household.categories[0]?.id ?? "");
  /* «Una cuota puede ser 50-50 aunque el aporte sea 60-40» (Gonzalo): se
     elige aquí mismo, sin tener que ir después a la casa. */
  const [halves, setHalves] = useState(false);
  const [error, setError] = useState<string>();
  const confirmar = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categoryId) { setError("Elige una categoría de la casa."); return; }
    const categoria = household.categories.find((category) => category.id === categoryId)?.name ?? "la casa";
    if (household.declare(cardId, planId, categoryId, halves ? { mode: "even" } : undefined)) {
      publishAviso({ message: halves
        ? `${label} ya es de ${household.name}, mitad y mitad. Tu tarjeta sigue igual; la otra mitad la ponen en la cuenta común y tú la sacas para pagar.`
        : `${label} ya es de ${household.name}: entra en su plan como ${categoria}, ${perInstallmentLabel} por ciclo, y se descuenta de tu abono.` });
      onDone();
    } else setError(store.getSnapshot().notice?.message ?? "No se pudo llevar a la casa.");
  };
  return (
    <form className="plan-household-form shared-move-confirm" role="group" aria-labelledby="shared-move-title" onSubmit={confirmar}>
      <h3 id="shared-move-title">¿{label} es de {household.name}?</h3>
      <ul className="shared-move-effects">
        <li><strong>Tu tarjeta no cambia:</strong> la deuda sigue en {cardName} y la pagas igual que hoy, {perInstallmentLabel} cada mes.</li>
        {halves
          ? <li><strong>La otra mitad no sale de tu bolsillo:</strong> la ponen en la cuenta común de {household.name} y tú la sacas para pagar la tarjeta. Inicio te la cuenta antes de tu sueldo.</li>
          : <li><strong>Se reparte como el aporte:</strong> la cuota entra al plan de {household.name} y se descuenta de lo que pones cada mes.</li>}
      </ul>
      <div className="field">
        <span>Cómo se reparte</span>
        <span className="house-seg household-part-mode" role="group" aria-label="Cómo se reparte">
          <button type="button" aria-pressed={!halves} onClick={() => setHalves(false)}>Como el resto</button>
          <button type="button" aria-pressed={halves} onClick={() => setHalves(true)}>Mitad y mitad</button>
        </span>
      </div>
      <label className="field">
        <span>En qué categoría de la casa</span>
        <Select value={categoryId} onChange={setCategoryId} ariaLabel="Categoría de la casa"
          options={household.categories.map((category) => ({ value: category.id, label: category.name }))} />
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="detail-actions">
        <button type="submit" className="button-primary">Sí, llevarlo a gasto compartido</button>
        <button type="button" className="button-secondary" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

/* Unas cuotas que YA venían con la tarjeta pueden ser de la casa, y hasta hoy
 * no había forma de decirlo: una cuota de apertura es deuda pura, sin
 * categoría y sin vínculo con ningún libro. Es la puerta por la que entró el
 * caso real —la lavadora ya estaba comprada cuando empezó a registrar— y la
 * única que el camino del gasto nuevo no alcanza. */
function InstallmentPlanDetail({ plan, household, onDone }: { plan: InstallmentPlanView; household?: HouseholdDeclaration; onDone: () => void }) {
  const [eligiendo, setEligiendo] = useState(false);
  const puedeDeclarar = Boolean(plan.openingPlan && household && !plan.householdLabel);
  const part = plan.householdLink && plan.perInstallmentMinor != null
    ? store.householdPartOf(plan.householdLink.profileId, plan.householdLink.linkId, plan.perInstallmentMinor)
    : undefined;

  /* Gonzalo, 2026-09-25: «más que "es de la casa" debería decir "Llevar a
     gasto compartido" y luego indicarte en un popup qué va a pasar si lo
     confirmas. Y cuando lo haces te sale una notificación elegante que te dice
     qué ha pasado». Primero se dice qué cambia —y qué NO—, se confirma, y el
     aviso de la app lo cuenta al volver. */
  if (eligiendo && household && plan.openingPlan) {
    return (
      <LlevarACasaForm label={plan.label} perInstallmentLabel={plan.perInstallmentLabel} cardName={plan.cardName} household={household}
        cardId={plan.openingPlan.cardId} planId={plan.openingPlan.planId} onDone={onDone} onCancel={() => setEligiendo(false)} />
    );
  }

  return (
    <section className="plan-row plan-detail">
      <ProgressTrack label={`Avance de ${plan.label}`} percent={plan.percent} color={colorVar("debt")} valueText={`${plan.progressLabel} pagadas`} />
      <dl className="cost-figures">
        <div><dt>Falta pagar</dt><dd>{plan.remainingLabel}</dd></div>
        <div><dt>Cuota</dt><dd>{plan.perInstallmentLabel} al mes</dd></div>
        <div><dt>Avance</dt><dd>{[plan.progressLabel, plan.removedLabel].filter(Boolean).join(", ")}</dd></div>
        {/* Dice cuándo se PAGA, como el resto de Deudas: el mes del ESTADO y
            el del pago pueden ser distintos. */}
        {plan.nextDueLabel && <div><dt>Próxima</dt><dd>{plan.nextPaidOn ? `se paga el ${withDate(dateLabel, plan.nextPaidOn)}` : plan.nextDueLabel}</dd></div>}
        <div><dt>Tarjeta</dt><dd>{plan.cardName}</dd></div>
        <div><dt>Financiado</dt><dd>{plan.financedLabel}</dd></div>
        <div><dt>Interés</dt><dd>{plan.interestFree ? "Sin intereses" : plan.interestLabel ?? NO_FIGURE}</dd></div>
        {plan.householdLabel && <div><dt>Para la casa</dt><dd>{plan.householdLabel}</dd></div>}
        {part && <div><dt>Tu parte</dt><dd>{`${formatMoney(part.mineMinor, plan.currency)} por cuota`}</dd></div>}
        {part && <div><dt>Cómo se reparte</dt><dd>{part.mode === "own" ? (part.percent === 50 ? "Mitad y mitad" : `${part.percent} % tú`) : `Como el resto (${part.percent} % tú)`}</dd></div>}
      </dl>
      {/* La otra mitad de la historia, dicha desde aquí: la tarjeta es tuya,
          el gasto es de la casa, y lo que no es tuyo vuelve en tu abono. Lo
          que se elige en la casa se lee aquí, con las mismas palabras. */}
      {plan.householdLabel && (
        <p className="detail-note">{part
          ? part.mode === "own"
            ? `El banco te cobra ${plan.perInstallmentLabel} cada mes. Tu parte es ${formatMoney(part.mineMinor, plan.currency)}; los otros ${formatMoney(part.backMinor, plan.currency)} los ponen en la cuenta común y tú los sacas para pagar la tarjeta (Inicio › «La casa te devuelve»).`
            : `El banco te cobra ${plan.perInstallmentLabel} cada mes. Tu parte es ${formatMoney(part.mineMinor, plan.currency)}; los otros ${formatMoney(part.backMinor, plan.currency)} se descuentan de tu abono a ${household?.name ?? "la casa"}. Se cambia en ${household?.name ?? "la casa"} › Presupuesto › Cuotas.`
          : `La casa la tiene en su plan como gasto fijo: ${plan.perInstallmentLabel} por ciclo mensual mientras duren las cuotas, y entra en el abono de cada integrante.`}</p>
      )}
      {puedeDeclarar && <button type="button" className="button-secondary" onClick={() => setEligiendo(true)}>Llevar a gasto compartido</button>}
    </section>
  );
}

function CreditSummaryView({ doc, shared = false, monthKey, members = [], onNotify }: { doc: ProfileDocument; shared?: boolean; monthKey?: string; members?: { id: string; name: string }[]; onNotify?: (message: string, undo?: boolean) => void }) {
  const cards = cardViews(doc);
  // What Crédito answers in a house (ADR-0005 Enmienda 1): with which medium the
  // month's house spending was paid and whose it was — the question that decides which
  // card gets paid out of the common fund, and to whom that money goes back.
  const media = shared && monthKey ? householdMedia(doc, monthKey, members.map((member) => member.id)) : [];
  const nameOf = new Map(members.map((member) => [member.id, member.name]));
  const [adding, setAdding] = useState(false);
  /* Lista y detalle en escritorio (investigación de distribución, 12-dic):
     a la izquierda el resumen y una fila por tarjeta; a la derecha, sólo la
     tarjeta elegida, en vez de repetir todas apiladas debajo. */
  const [elegida, setElegida] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [shortLabel, setShortLabel] = useState("");
  const [cardCurrencies, setCardCurrencies] = useState<"PEN_USD" | "PEN" | "USD">("PEN_USD");
  const [lineCurrency, setLineCurrency] = useState<"PEN" | "USD">("USD");
  const [limit, setLimit] = useState("");
  const [closingDay, setClosingDay] = useState("15");
  const [dueDay, setDueDay] = useState("5");
  const [openingDebt, setOpeningDebt] = useState("");
  const [openingDebtUsd, setOpeningDebtUsd] = useState("");
  const cardFormId = useId();
  const [cardErrors, setCardErrors] = useState<{ name?: string; limit?: string; closingDay?: string; dueDay?: string; openingDebt?: string; openingDebtUsd?: string }>({});

  const submitCard = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const currencies = cardCurrencies === "PEN_USD" ? ["PEN", "USD"] : [cardCurrencies];
    const limitMinor = parseMoneyToMinor(limit || "0", lineCurrency);
    const debtMinor = parseMoneyToMinor(openingDebt || "0", "PEN");
    const debtUsdMinor = parseMoneyToMinor(openingDebtUsd || "0", "USD");
    const closing = Number(closingDay);
    const due = Number(dueDay);
    const nextErrors = {
      name: name.trim() ? undefined : "Escribe un nombre para la tarjeta.",
      limit: limitMinor != null && limitMinor > 0 ? undefined : `Ingresa una línea compartida en ${lineCurrency} mayor que cero.`,
      closingDay: Number.isInteger(closing) && closing >= 1 && closing <= 28 ? undefined : "Usa un día del 1 al 28.",
      dueDay: Number.isInteger(due) && due >= 1 && due <= 28 ? undefined : "Usa un día del 1 al 28.",
      openingDebt: !currencies.includes("PEN") || (debtMinor != null && debtMinor >= 0) ? undefined : "Ingresa una deuda inicial válida en soles.",
      openingDebtUsd: !currencies.includes("USD") || (debtUsdMinor != null && debtUsdMinor >= 0) ? undefined : "Ingresa una deuda inicial válida en dólares."
    };
    if (Object.values(nextErrors).some(Boolean)) {
      setCardErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertCard({
      name: name.trim(),
      issuerName: issuer.trim() || undefined,
      shortLabel,
      currency: currencies[0],
      currencies,
      creditLineCurrency: lineCurrency,
      creditLimitMinor: limitMinor ?? 0,
      creditLimitsMinor: undefined,
      closingDay: closing,
      dueDay: due,
      openingDebtMinor: currencies[0] === "USD" ? debtUsdMinor ?? 0 : debtMinor ?? 0,
      openingDebtMinorByCurrency: Object.fromEntries(currencies.map((currency) => [currency, currency === "USD" ? debtUsdMinor ?? 0 : debtMinor ?? 0]))
    });
    if (!saved) {
      setCardErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar la tarjeta." });
      return;
    }
    setName(""); setIssuer(""); setShortLabel(""); setLimit(""); setOpeningDebt(""); setOpeningDebtUsd(""); setCardErrors({}); setAdding(false);
  };

  const listaDetalle = !shared && cards.length > 1;
  const elegidaId = cards.find((card) => card.id === elegida)?.id ?? cards[0]?.id;
  const currencies = [...new Set(cards.flatMap((card) => card.currencyLanes.map((lane) => lane.currency)))];
  if (!currencies.length) currencies.push("PEN");

  return (
    <div className={`domain-view ${listaDetalle ? "is-lista-detalle" : ""}`.trim()} id="credit-panel" role="tabpanel" aria-label="Tarjetas">
      {/* Va ANTES de los indicadores, al revés que en los demás dominios. En
          Cuentas o Metas la pregunta es cuánto hay; aquí es cuándo toca, y
          dejarla debajo de cuatro tarjetas obligaba a bajar una pantalla
          entera en el teléfono para ver lo que más se mira.
          Con dos tarjetas de ciclos distintos, la pregunta deja de ser «¿cómo
          va esta tarjeta?» y pasa a ser «¿qué me toca primero?». Por eso las
          fechas van MEZCLADAS y en orden, no agrupadas por tarjeta: agrupadas
          obligan a comparar dos columnas de números de día en la cabeza, que
          es exactamente donde uno se confunde. */}
      {!shared && cards.length > 0 && <CardsOverview doc={doc} cards={cards} selectedId={listaDetalle ? elegidaId : undefined} onSelect={listaDetalle ? setElegida : undefined} />}
      {(shared || cards.length === 0) && <div className="domain-kpis">
        {/* In a house those four tiles were four zeros about cards it cannot have —
            his original complaint. They are replaced by the figures the house can
            actually answer: what was put on each medium, and by whom. */}
        {shared ? [
          <KpiTile key="media-total" label="Pagado con medios de sus miembros" value={factOr(media.length > 0, formatMoney(media.reduce((sum, medium) => sum + medium.amountMinor, 0), "PEN"))} detail={media.length ? `${media.length} ${media.length === 1 ? "medio" : "medios"} este mes` : "Nadie anotó con qué pagó todavía"} />,
          <KpiTile key="media-count" label="Gastos con medio anotado" value={String(media.reduce((sum, medium) => sum + medium.count, 0))} detail="Anotarlo es opcional" />
        ] : currencies.flatMap((currency) => {
          const lanes = cards.flatMap((card) => card.currencyLanes).filter((lane) => lane.currency === currency);
          const futureMinor = lanes.reduce((sum, lane) => sum + lane.futureMinor, 0);
          // Without a card there is no debt of zero: there is no debt, and no cycle to
          // owe anything in. The three tiles keep their place and say so.
          const hasCards = lanes.length > 0;
          return [
            <KpiTile key={`debt-${currency}`} label={`Deuda en tarjetas · ${currency}`} value={factOr(hasCards, formatMoney(lanes.reduce((sum, lane) => sum + lane.debtMinor, 0), currency))} detail={hasCards ? (shared ? `Saldos de las tarjetas de sus miembros en ${currency}` : `Saldos de tus tarjetas en ${currency}`) : "Aún no registras ninguna tarjeta"} />,
            <KpiTile key={`current-${currency}`} label={`Pago de este mes · ${currency}`} value={factOr(hasCards, formatMoney(lanes.reduce((sum, lane) => sum + lane.currentMinor, 0), currency))} detail={hasCards ? "Lo que vence en el ciclo actual" : "Sin tarjetas no hay ciclo que vencer"} />,
            // La misma vara que sus dos vecinas: con tarjeta, el cero es un hecho y
            // se imprime. Medido en el libro de prueba de la demo, franja USD: «DEUDA TOTAL
            // USD 96.30 · PAGO DE ESTE MES USD 0.00 · MÁS ADELANTE —». Tres casillas
            // de la misma franja y sólo una se negaba a decir su cero, porque miraba
            // `futureMinor > 0` en vez de si hay tarjeta. §V3.16 tiene dos mitades.
            <KpiTile key={`future-${currency}`} label={`Más adelante · ${currency}`} value={factOr(hasCards, formatMoney(futureMinor, currency))} detail={futureMinor > 0 ? "Se cobra después del próximo estado de cuenta" : "Nada pendiente más allá del próximo"} />
          ];
        })}
        {!shared && <KpiTile label="Tarjetas" value={String(cards.length)} detail="Activas en tu perfil" />}
      </div>}
      {shared && (
        <DomainPanel>
          <PanelHeading eyebrow="ESTE MES" title="Con qué se pagó lo de la casa" />
          {/* `panel-body` y no el contenido suelto: el interior de un panel vive en
              esa clase, y sin ella el texto salía a 1 px del borde izquierdo. */}
          <div className="panel-body">
          {media.length === 0 ? (
            <p className="household-empty">
              Todavía nadie anotó con qué medio pagó algo de la casa este mes. Es opcional:
              un gasto de la casa puede no decir por dónde se pagó. Cuando se anota, aquí
              se ve qué tarjeta o cuenta hay que devolverle a quién.
            </p>
          ) : (
            <ul className="household-contribution-list">
              {media.map((medium) => (
                <li key={medium.key}>
                  <span>{medium.label} · {nameOf.get(medium.ownerProfileId) ?? "Perfil"}</span>
                  <strong>{formatMoney(medium.amountMinor, "PEN")}</strong>
                  <small>{medium.count} {medium.count === 1 ? "gasto" : "gastos"}</small>
                </li>
              ))}
            </ul>
          )}
          </div>
        </DomainPanel>
      )}
      {(!shared || cards.length > 0) && (
      <DomainPanel>
        <PanelHeading title={shared ? "Tarjetas" : "Tus tarjetas"}>
          <div className="panel-actions">
            {!shared && <button id="new-card" className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(true)}>{<><IconAdd size={15} /> Nueva tarjeta</>}</button>}
          </div>
        </PanelHeading>
        <DetailSheet open={adding} title="Nueva tarjeta" onClose={() => setAdding(false)}>
          <form className="inline-category-form panel-form card-create-form" onSubmit={submitCard}>
            <label className={`field ${cardErrors.name ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(e) => { setName(e.target.value); setCardErrors((current) => ({ ...current, name: undefined })); }} placeholder="Ej. Visa BCP" aria-invalid={Boolean(cardErrors.name)} aria-describedby={cardErrors.name ? `${cardFormId}-name-error` : undefined} /><FieldError id={`${cardFormId}-name-error`}>{cardErrors.name}</FieldError></label>
            <label className="field"><span>Emisor <small>opcional</small></span><input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="Ej. BCP" /></label>
            <label className="field"><span>Abreviatura <small>hasta 3 letras</small></span><input value={shortLabel} maxLength={3} autoCapitalize="characters" onChange={(e) => setShortLabel(e.target.value.toLocaleUpperCase("es-PE"))} placeholder={issuerMonogram(issuer, name)} aria-describedby={`${cardFormId}-short-hint`} /><small id={`${cardFormId}-short-hint`} className="field-hint">Se lee sobre el color de la tarjeta en tus pagos.</small></label>
            <div className="field field-wide"><span>Cómo funciona</span><p className="card-ledger-hint">Una sola línea se comparte entre todos los consumos. La deuda y cada pago permanecen en la moneda en que consumiste.</p></div>
            <label className="field"><span>Monedas de consumo</span><Select value={cardCurrencies} onChange={(value) => { setCardCurrencies(value as "PEN_USD" | "PEN" | "USD"); setCardErrors({}); }} ariaLabel="Monedas de consumo de la tarjeta" options={[{ value: "PEN_USD", label: "Soles y dólares" }, { value: "PEN", label: "Solo soles" }, { value: "USD", label: "Solo dólares" }]} /></label>
            <label className="field"><span>Moneda de la línea</span><Select value={lineCurrency} onChange={(value) => { setLineCurrency(value as "PEN" | "USD"); setCardErrors((current) => ({ ...current, limit: undefined })); }} ariaLabel="Moneda de la línea compartida" options={[{ value: "USD", label: "Dólares (USD)" }, { value: "PEN", label: "Soles (PEN)" }]} /></label>
            <label className={`field ${cardErrors.limit ? "is-error" : ""}`}><span>Línea de crédito compartida · {lineCurrency}</span><span className="input-affix"><b>{simboloDeMoneda(lineCurrency)}</b><input inputMode="decimal" value={limit} onChange={(e) => { setLimit(e.target.value); setCardErrors((current) => ({ ...current, limit: undefined })); }} placeholder="0.00" aria-invalid={Boolean(cardErrors.limit)} aria-describedby={cardErrors.limit ? `${cardFormId}-limit-error` : undefined} /></span><FieldError id={`${cardFormId}-limit-error`}>{cardErrors.limit}</FieldError></label>
            <label className={`field ${cardErrors.closingDay ? "is-error" : ""}`}><span>Día de cierre</span><input inputMode="numeric" value={closingDay} onChange={(e) => { setClosingDay(e.target.value); setCardErrors((current) => ({ ...current, closingDay: undefined })); }} aria-invalid={Boolean(cardErrors.closingDay)} aria-describedby={cardErrors.closingDay ? `${cardFormId}-closing-error` : undefined} /><FieldError id={`${cardFormId}-closing-error`}>{cardErrors.closingDay}</FieldError></label>
            <label className={`field ${cardErrors.dueDay ? "is-error" : ""}`}><span>Día de pago</span><input inputMode="numeric" value={dueDay} onChange={(e) => { setDueDay(e.target.value); setCardErrors((current) => ({ ...current, dueDay: undefined })); }} aria-invalid={Boolean(cardErrors.dueDay)} aria-describedby={cardErrors.dueDay ? `${cardFormId}-due-error` : undefined} /><FieldError id={`${cardFormId}-due-error`}>{cardErrors.dueDay}</FieldError></label>
            {cardCurrencies !== "USD" && <label className={`field ${cardErrors.openingDebt ? "is-error" : ""}`}><span>Deuda inicial · PEN</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={openingDebt} onChange={(e) => { setOpeningDebt(e.target.value); setCardErrors((current) => ({ ...current, openingDebt: undefined })); }} placeholder="0.00" aria-invalid={Boolean(cardErrors.openingDebt)} aria-describedby={cardErrors.openingDebt ? `${cardFormId}-debt-error` : undefined} /></span><FieldError id={`${cardFormId}-debt-error`}>{cardErrors.openingDebt}</FieldError></label>}
            {cardCurrencies !== "PEN" && <label className={`field ${cardErrors.openingDebtUsd ? "is-error" : ""}`}><span>Deuda inicial · USD</span><span className="input-affix"><b>$</b><input inputMode="decimal" value={openingDebtUsd} onChange={(e) => { setOpeningDebtUsd(e.target.value); setCardErrors((current) => ({ ...current, openingDebtUsd: undefined })); }} placeholder="0.00" aria-invalid={Boolean(cardErrors.openingDebtUsd)} aria-describedby={cardErrors.openingDebtUsd ? `${cardFormId}-debt-usd-error` : undefined} /></span><FieldError id={`${cardFormId}-debt-usd-error`}>{cardErrors.openingDebtUsd}</FieldError></label>}
            <button className="button-primary" type="submit">Crear tarjeta</button>
          </form>
        </DetailSheet>
        <div className="panel-body">
          {cards.length ? (
            <div className="card-list">
              {cards.map((card) => <div key={card.id} className="card-list-item" data-elegida={card.id === elegidaId ? "true" : undefined}><CreditCardRow doc={doc} card={card} onNotify={onNotify} /></div>)}
            </div>
          ) : <PanelEmpty
              title="Aún no hay tarjetas"
              detail={shared ? "Una casa no tiene tarjetas propias: cada miembro las lleva en su libro y aquí sólo se ve lo que aportó." : "Agrega una tarjeta para seguir tu deuda, la línea usada y pagos sin duplicar el gasto."}
              /* En la casa no hay botón porque no hay nada que crear: la casa no
                 puede tener tarjetas, y ofrecerlo sería prometer lo que no existe. */
              actionLabel={shared ? undefined : "Agregar mi primera tarjeta"}
              onAction={shared ? undefined : () => setAdding(true)}
            />}
        </div>
      </DomainPanel>
      )}
    </div>
  );
}

function LedgerGroup({ title, entries, positive }: { title: string; entries: CardEntry[]; positive?: boolean }) {
  if (!entries.length) return null;
  return (
    <div className="card-ledger-group">
      <span className="card-ledger-title">{title}</span>
      {entries.map((e) => (
        <div className="card-ledger-row" key={e.id}>
          <time dateTime={e.date}>{withDate(dateLabel, e.date)}</time>
          <span>{e.label}{e.installments ? ` · cuota ${e.installmentIndex} de ${e.installments}` : ""}</span>
          <strong className={positive ? "ledger-in" : "ledger-out"}>{positive ? "−" : "+"}{formatMoney(e.amountMinor, e.currency)}</strong>
        </div>
      ))}
    </div>
  );
}

function CreditCardRow({ doc, card, onNotify }: { doc: ProfileDocument; card: ReturnType<typeof cardViews>[number]; onNotify?: (message: string, undo?: boolean) => void }) {
  const allAccounts = accountViews(doc);
  const [paymentCurrency, setPaymentCurrency] = useState(card.currencyLanes[0]?.currency ?? card.currency);
  const selectedLane = card.currencyLanes.find((lane) => lane.currency === paymentCurrency) ?? card.currencyLanes[0];
  const accounts = allAccounts.filter((account) => account.currency === selectedLane?.currency);
  const [paying, setPaying] = useState(false);
  const [addingCurrency, setAddingCurrency] = useState(false);
  const [newCurrencyDebt, setNewCurrencyDebt] = useState("");
  const [editingLine, setEditingLine] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [retaking, setRetaking] = useState(false);
  const [annualRate, setAnnualRate] = useState("");
  const [lineShortLabel, setLineShortLabel] = useState("");
  const [minimumPercent, setMinimumPercent] = useState("");
  const [rateError, setRateError] = useState<string | undefined>(undefined);
  const [sharedLineCurrency, setSharedLineCurrency] = useState(card.lineCurrency);
  const [sharedLineAmount, setSharedLineAmount] = useState((card.limitMinor / 100).toFixed(2));
  const [showLedger, setShowLedger] = useState(false);
  const [showStatement, setShowStatement] = useState(false);
  /* Qué se quiere pagar, dicho como opción y no como monto suelto: el mes,
     todo, el mínimo u otra cantidad (Gonzalo, 2026-09-25). */
  const [payChoice, setPayChoice] = useState<"month" | "all" | "minimum" | "other">("month");
  const [customizing, setCustomizing] = useState(false);
  /* La deuda de apertura sólo se podía escribir al crear la tarjeta. Es el
     dato que uno afina un par de veces —separar una compra en cuotas, cuadrar
     con el estado del banco— y dejarlo inmutable obligaba a borrar la tarjeta
     y volver a crearla. */
  const [openingDrafts, setOpeningDrafts] = useState<Record<string, string>>({});
  const [openingDate, setOpeningDate] = useState(card.openingAsOf);
  const [openingError, setOpeningError] = useState<string>();
  const [planes, setPlanes] = useState<OpeningInstallmentPlan[]>([]);
  const [planLabel, setPlanLabel] = useState("");
  const [planCuota, setPlanCuota] = useState("");
  const [planCount, setPlanCount] = useState("3");
  const [planCurrency, setPlanCurrency] = useState(card.currency);
  const [planPrimerPago, setPlanPrimerPago] = useState(todayISO());
  const [planError, setPlanError] = useState<string>();
  const [planAviso, setPlanAviso] = useState<string>();
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  /* Qué estado de cuenta cobra esa deuda, dicho antes de guardar. Es la misma
     regla que usa el cálculo (`statementCloseOf`), no una explicación aparte
     que pueda quedar desfasada. */
  const cierreDeLaApertura = statementCloseOf(openingDate, card.closingDay);
  const vencimientoDeLaApertura = dayOfMonth(cierreDeLaApertura) < card.dueDay
    ? dayInMonthOf(cierreDeLaApertura, card.dueDay)
    : dayInMonthOf(addMonths(cierreDeLaApertura, 1), card.dueDay);
  /* Lo declarado, sumado, para poder cuadrarlo contra el estado del banco
     antes de guardar: la parte suelta más lo que suman los planes. */
  const totalDeclarado = card.currencyLanes.map((lane) => {
    const suelto = parseMoneyToMinor(openingDrafts[lane.currency] || "0", lane.currency) ?? 0;
    const enCuotas = planes.filter((plan) => plan.currency === lane.currency)
      .reduce((sum, plan) => sum + plan.amountMinor * plan.count, 0);
    return `${formatMoney(suelto + enCuotas, lane.currency)}`;
  }).join(" · ");
  const totalDeclaradoHint = `Con esto la tarjeta debe ${totalDeclarado}. Compáralo con tu estado de cuenta antes de guardar.`;
  const openingStatementHint = compareISO(cierreDeLaApertura, todayISO()) <= 0
    ? `Con cierre el ${card.closingDay}, esa deuda ya la cobró el estado del ${withDate(dateLabel, cierreDeLaApertura)} y aparece en el pago de este mes`
    : `Con cierre el ${card.closingDay}, esa deuda la cobra el estado que cierra el ${withDate(dateLabel, cierreDeLaApertura)} y vence el ${withDate(dateLabel, vencimientoDeLaApertura)}`;
  /* Cuenta y fecha del pago: la cuenta la propone `suggestedPaymentAccount`
     (la del último pago a esta tarjeta), y la fecha se puede mover hacia atrás
     porque el pago se registra a veces días después de hecho (2026-10-03). */
  const proposedFrom = (currency: string) => {
    const usable = allAccounts.filter((account) => account.currency === currency);
    const suggested = suggestedPaymentAccount(doc, card.id, currency);
    return usable.some((account) => account.id === suggested) ? suggested! : usable[0]?.id ?? "";
  };
  const [fromId, setFromId] = useState(() => proposedFrom(selectedLane?.currency ?? card.currency));
  const [payDate, setPayDate] = useState(todayISO());
  const [excessTo, setExcessTo] = useState<"quotas" | "next">("quotas");
  const [amount, setAmount] = useState("");
  const paymentFormId = useId();
  const [paymentErrors, setPaymentErrors] = useState<{ from?: string; amount?: string }>({});
  const [currencyDebtError, setCurrencyDebtError] = useState<string>();
  const [sharedLineError, setSharedLineError] = useState<string>();
  const ledger = cardLedger(doc, card.id);
  const currentCharges = ledger.filter((e) => e.type === "charge" && e.statement === "current");
  const nextCharges = ledger.filter((e) => e.type === "charge" && e.statement === "next");
  const futureCharges = ledger.filter((e) => e.type === "charge" && e.statement === "future");
  const payments = ledger.filter((e) => e.type === "payment");
  const missingCurrency = card.currencyLanes.length === 1 ? (card.currencyLanes[0].currency === "PEN" ? "USD" : "PEN") : undefined;
  const enableCurrency = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!missingCurrency) return;
    const debtMinor = parseMoneyToMinor(newCurrencyDebt || "0", missingCurrency);
    if (debtMinor == null || debtMinor < 0) {
      setCurrencyDebtError(`Ingresa una deuda actual válida en ${missingCurrency}.`);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const source = doc.creditCards.find((candidate) => candidate.id === card.id);
    if (!source) return;
    const saved = store.upsertCard({
      id: source.id,
      name: source.name,
      currency: source.currency,
      currencies: [...card.currencyLanes.map((lane) => lane.currency), missingCurrency],
      creditLimitsMinor: undefined,
      openingDebtMinorByCurrency: { ...(source.openingDebtMinorByCurrency ?? { [source.currency]: source.openingDebtMinor }), [missingCurrency]: debtMinor },
      openingAsOf: source.openingAsOf
    });
    if (!saved) {
      setCurrencyDebtError(store.getSnapshot().notice?.message ?? "No se pudo habilitar la moneda.");
      return;
    }
    setPaymentCurrency(missingCurrency);
    setFromId(allAccounts.find((account) => account.currency === missingCurrency)?.id ?? "");
    setNewCurrencyDebt(""); setCurrencyDebtError(undefined); setAddingCurrency(false);
  };
  const openLineEditor = () => {
    const source = doc.creditCards.find((candidate) => candidate.id === card.id);
    setSharedLineCurrency(card.lineCurrency);
    setSharedLineAmount((card.limitMinor / 100).toFixed(2));
    setAnnualRate(source?.annualRatePercent != null ? String(source.annualRatePercent) : "");
    setLineShortLabel(source?.shortLabel ?? "");
    setMinimumPercent(source?.minimumPaymentPercent != null ? String(source.minimumPaymentPercent) : "");
    setRateError(undefined);
    setSharedLineError(undefined);
    setEditingLine(true);
  };
  const saveSharedLine = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const limitMinor = parseMoneyToMinor(sharedLineAmount, sharedLineCurrency);
    if (!limitMinor || limitMinor <= 0) {
      setSharedLineError(`Ingresa una línea compartida en ${sharedLineCurrency} mayor que cero.`);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const source = doc.creditCards.find((candidate) => candidate.id === card.id);
    if (!source) return;
    // Both figures are optional: an empty field clears the reading rather than
    // holding a stale rate.
    const rate = annualRate.trim() === "" ? undefined : Number(annualRate.replace(",", "."));
    const minimum = minimumPercent.trim() === "" ? undefined : Number(minimumPercent.replace(",", "."));
    if (rate != null && (!Number.isFinite(rate) || rate < 0)) {
      setRateError("Ingresa una tasa anual válida, por ejemplo 89.9.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (minimum != null && (!Number.isFinite(minimum) || minimum <= 0 || minimum > 100)) {
      setRateError("El pago mínimo debe ser un porcentaje entre 0 y 100.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertCard({
      id: source.id,
      name: source.name,
      currency: source.currency,
      creditLineCurrency: sharedLineCurrency,
      creditLimitMinor: limitMinor,
      creditLimitsMinor: undefined,
      annualRatePercent: rate,
      minimumPaymentPercent: minimum,
      shortLabel: lineShortLabel
    });
    if (!saved) {
      setSharedLineError(store.getSnapshot().notice?.message ?? "No se pudo guardar la línea compartida.");
      return;
    }
    setSharedLineError(undefined);
    setEditingLine(false);
  };
  const payLane = selectedLane?.currency ?? card.currency;
  const costReading = creditCostReading(doc, card.id, payLane);
  const minimumMinor = costReading?.minimumPaymentMinor;
  /* Fase 6: lo que cuesta pagar menos que el estado, a la vista antes de pagar. */
  const statementMinor = selectedLane?.currentMinor ?? 0;
  const typedMinor = parseMoneyToMinor(amount, payLane) ?? 0;
  const cost = statementMinor > 0 && typedMinor > 0 ? paymentCost(statementMinor, typedMinor, costReading?.annualRatePercent) : undefined;
  const costLine = !cost ? undefined
    : cost.unpaidMinor === 0 ? "Cubre el estado del mes: no genera intereses."
    : cost.interestMinor != null
      ? `Quedan ${formatMoney(cost.unpaidMinor, payLane)} del estado; a la TEA de ${costReading?.annualRatePercent} % generarían unos ${formatMoney(cost.interestMinor, payLane)} de intereses el próximo mes (aproximado).`
      : `Quedan ${formatMoney(cost.unpaidMinor, payLane)} del estado, que generan intereses. Declara la TEA en Configurar línea para ver cuánto.`;
  /* Lo que pasa de lo que se debe hoy: con más de dos cuotas de exceso el banco
     quita cuotas del final, salvo que se le pida otra cosa. Se dice antes de
     registrar, porque cambia cuánto se paga el próximo mes. */
  const prepaidPlans = useMemo(
    () => paying && typedMinor > 0 && typedMinor < (selectedLane?.debtMinor ?? 0) ? previewPrepaidPlans(doc, card.id, payLane, typedMinor, payDate || todayISO()) : [],
    [doc, card.id, payLane, typedMinor, payDate, paying, selectedLane?.debtMinor]
  );
  const prepaidLine = prepaidPlans.map((plan) => plan.removedCount > 0
    ? `quita ${plan.removedCount} ${plan.removedCount === 1 ? "cuota" : "cuotas"} del final de ${plan.label}`
    : `baja ${formatMoney(plan.cutMinor, payLane)} de la última cuota de ${plan.label}`).join(" y ");
  const payOptions: Array<{ key: "month" | "all" | "minimum" | "other"; label: string; minor?: number; hint: string; disabled?: boolean }> = [
    { key: "month", label: "Pagar el mes", minor: selectedLane?.currentMinor ?? 0, hint: (selectedLane?.currentMinor ?? 0) > 0 ? `Estado cerrado · ${card.overdue ? "venció" : "vence"} el ${withDate(dateLabel, card.overdueOn ?? card.dueOfCurrent)}` : "Nada por pagar este mes", disabled: (selectedLane?.currentMinor ?? 0) <= 0 },
    { key: "all", label: "Pagar todo", minor: selectedLane?.debtMinor ?? 0, hint: "Deja la tarjeta en cero, cuotas incluidas", disabled: (selectedLane?.debtMinor ?? 0) <= 0 },
    ...(minimumMinor != null && minimumMinor > 0 ? [{ key: "minimum" as const, label: "Pago mínimo", minor: Math.min(minimumMinor, selectedLane?.debtMinor ?? minimumMinor), hint: "Lo que queda genera intereses" }] : []),
    { key: "other", label: "Otra cantidad", hint: "Una parte de la deuda, el monto que tú decidas" }
  ];
  const pay = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, selectedLane?.currency ?? card.currency);
    const nextErrors = {
      from: fromId ? undefined : "Elige la cuenta desde la que pagarás.",
      amount: !minor || minor <= 0 ? "Ingresa un monto mayor que cero." : undefined
    };
    if (nextErrors.from || nextErrors.amount) {
      setPaymentErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const validMinor = minor ?? 0;
    const saved = store.addMovement({ kind: "transfer", amountMinor: validMinor, date: payDate || todayISO(), from: { kind: "account", id: fromId }, to: { kind: "card", id: card.id, currency: selectedLane?.currency ?? card.currency }, ...(prepaidPlans.length > 0 && excessTo === "next" ? { excessTo } : {}) });
    if (!saved) {
      setPaymentErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo registrar el pago." });
      return;
    }
    setAmount(""); setPaymentErrors({}); setPaying(false);
    /* P2 de microinteracciones: el pago se VE. La hoja se cierra, la deuda
       rueda hacia abajo y la barra de la línea se encoge en su sitio; el aviso
       dice qué pasó y deja deshacerlo. */
    onNotify?.(`Pagaste ${formatMoney(validMinor, selectedLane?.currency ?? card.currency)} de ${card.name}.`, true);
  };
  const cancelCardRemoval = () => {
    setConfirmingRemoval(false);
    window.requestAnimationFrame(() => document.getElementById(`delete-card-${card.id}`)?.focus());
  };
  const confirmCardRemoval = () => {
    const removed = store.removeCard(card.id);
    if (removed) setConfirmingRemoval(false);
    window.requestAnimationFrame(() => document.getElementById(removed ? "new-card" : `delete-card-${card.id}`)?.focus());
  };
  return (
    <article className="credit-card" id={`card-${card.id}`}>
      <header className="credit-card-head">
        <IssuerBadge text={card.shortLabel ?? issuerMonogram(card.issuerName, card.name)} color={card.color} on={cardTone(card.colorRole).on} />
        <div><strong>{card.name}</strong><span>{[card.issuerName, `Cierra ${card.closingDay}`, card.overdue ? null : card.dueDate ? `Paga ${withDate(dateLabel, card.dueDate)}` : null].filter(Boolean).join(" · ")}{card.overdue && <> · <b className="tone-bad-text">Venció el {withDate(dateLabel, card.overdueOn ?? card.dueOfCurrent)}</b></>}</span></div>
        {/* Las acciones de la tarjeta viven en «⋯» (Gonzalo, 2026-09-22: «un
            montón de botones abajo que podrían verse más ordenados, quizás
            con unos tres puntos en la esquina»). Afuera queda sólo Pagar. */}
        <button type="button" className="card-menu-button" onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-label={`Más acciones de ${card.name}`}><IconMore size={20} aria-hidden="true" /></button>
        <div className="account-figures"><MontoQueCambia as="strong" text={card.debtLabel} /><small>deuda total</small></div>
      </header>
      <DetailSheet open={customizing} title={`Personalizar ${card.name}`} onClose={() => setCustomizing(false)}>
        <EntityColorPicker id={`card-color-${card.id}`} entity="tarjeta" name={card.name} value={card.colorRole} onChange={(colorRole) => store.upsertCard({ id: card.id, name: card.name, currency: card.currency, colorRole })} />
        <form className="inline-category-form card-opening-form" onSubmit={(event) => {
          event.preventDefault();
          const porMoneda: Record<string, number> = {};
          for (const lane of card.currencyLanes) {
            const minor = parseMoneyToMinor(openingDrafts[lane.currency] || "0", lane.currency);
            if (minor == null || minor < 0) { setOpeningError(`Ingresa una deuda inicial válida en ${lane.currency}.`); return; }
            porMoneda[lane.currency] = minor;
          }
          const guardado = store.upsertCard({
            id: card.id, name: card.name, currency: card.currency,
            openingDebtMinor: porMoneda[card.currency] ?? 0,
            openingDebtMinorByCurrency: porMoneda,
            openingAsOf: openingDate,
            openingInstallments: planes
          });
          if (!guardado) { setOpeningError(store.getSnapshot().notice?.message ?? "No se pudo guardar la deuda inicial."); return; }
          setOpeningError(undefined);
          setCustomizing(false);
        }}>
          <div className="field field-wide">
            <span>Deuda con la que empezó</span>
            <p className="card-ledger-hint">
              Es lo que debías antes de registrar consumos aquí. Pon acá sólo la parte suelta: las compras en
              cuotas se declaran abajo, porque no vencen de golpe.
            </p>
          </div>
          {(doc.creditCards.find((c) => c.id === card.id)?.checkpoints?.length ?? 0) > 0 && (
            <p className="detail-note">Esta tarjeta tiene un punto de partida: desde ese día la deuda sigue desde lo que escribiste ahí. La deuda inicial sólo cambia lo de antes. Para corregir la deuda de hoy usa «Ajustar deuda a hoy».</p>
          )}
          {card.currencyLanes.map((lane) => (
            <label className="field" key={lane.currency}>
              <span>Deuda inicial · {lane.currency}</span>
              <span className="input-affix">
                <b>{simboloDeMoneda(lane.currency)}</b>
                <input inputMode="decimal" value={openingDrafts[lane.currency] ?? ""} placeholder="0.00"
                  aria-label={`Deuda inicial de ${card.name} en ${lane.currency}`}
                  onChange={(event) => { setOpeningDrafts((current) => ({ ...current, [lane.currency]: event.target.value })); setOpeningError(undefined); }} />
              </span>
            </label>
          ))}
          <div className="field">
            <span>Fecha de esa deuda</span>
            <DateField value={openingDate} onChange={(value) => { setOpeningDate(value); setOpeningError(undefined); }} ariaLabel={`Fecha de la deuda inicial de ${card.name}`} />
          </div>
          {/* La consecuencia, dicha: la fecha decide en qué estado de cuenta
              cae, y esa es exactamente la confusión que costó encontrar. */}
          <div className="field field-wide"><p className="card-ledger-hint">{openingStatementHint}</p></div>
          <div className="field field-wide">
            <span>Compras en cuotas que ya venían</span>
            <p className="card-ledger-hint">
              Una compra en cuotas no vence de golpe. Decláralas aparte y la deuda de arriba
              queda sólo con lo suelto: la app cobra una cuota por estado de cuenta.
            </p>
          </div>
          {planes.length > 0 && (
            <ul className="opening-plan-list field-wide">
              {planes.map((plan) => (
                <li key={plan.id}>
                  <span><strong>{plan.label}</strong> · {plan.count} × {formatMoney(plan.amountMinor, plan.currency)} · total {formatMoney(plan.amountMinor * plan.count, plan.currency)}{plan.forHousehold ? ` · de la casa (${plan.forHousehold.categoryLabel})` : ""}</span>
                  <button type="button" className="row-action danger" aria-label={`Quitar ${plan.label}`}
                    onClick={() => setPlanes((current) => current.filter((candidate) => candidate.id !== plan.id))}><IconDelete /></button>
                </li>
              ))}
            </ul>
          )}
          {/* Gonzalo, 2026-09-25: declaró la lavadora aquí y no encontró cómo
              decir que era de la casa —esa puerta vive en Deudas › Cuotas—, así
              que la casa no podía ponerla en su plan. Se dice aquí mismo. */}
          {householdOf(store.getSnapshot().registry) && planes.some((plan) => !plan.forHousehold) && (
            <p className="card-ledger-hint field-wide">
              ¿Alguna es de la casa? Guárdala y ábrela en <a href="#deudas/cuotas">Deudas › Cuotas</a>: «Llevar a gasto compartido» la pone en el plan de la casa, una cuota por ciclo, adelantada por ti.
            </p>
          )}
          <label className="field"><span>Qué compraste</span><input value={planLabel} placeholder="Lavadora" aria-label="Nombre de la compra en cuotas" onChange={(event) => { setPlanLabel(event.target.value); setPlanError(undefined); }} /></label>
          <label className="field"><span>Cada cuota · {planCurrency}</span><span className="input-affix"><b>{simboloDeMoneda(planCurrency)}</b><input inputMode="decimal" value={planCuota} placeholder="612.35" aria-label="Monto de cada cuota" onChange={(event) => { setPlanCuota(event.target.value); setPlanError(undefined); }} /></span></label>
          <label className="field"><span>Cuotas que faltan</span><input inputMode="numeric" value={planCount} aria-label="Cuántas cuotas faltan" onChange={(event) => { setPlanCount(event.target.value); setPlanError(undefined); }} /></label>
          {card.currencyLanes.length > 1 && <label className="field"><span>Moneda</span><Select value={planCurrency} onChange={setPlanCurrency} ariaLabel="Moneda de la compra en cuotas" options={card.currencyLanes.map((lane) => ({ value: lane.currency, label: lane.currency }))} /></label>}
          <div className="field">
            {/* Se pregunta cuándo PAGA, que es lo que la persona sabe; el mes
                del estado que la cobra se deriva con la regla de la tarjeta. */}
            <span>Cuándo pagas la primera</span>
            <DateField value={planPrimerPago} onChange={(value) => { setPlanPrimerPago(value); setPlanError(undefined); }} ariaLabel="Fecha de pago de la primera cuota pendiente" />
          </div>
          <div className="field">
            <button type="button" className="button-secondary" onClick={() => {
              const cuota = parseMoneyToMinor(planCuota || "0", planCurrency);
              const cuantas = Number.parseInt(planCount, 10);
              if (!planLabel.trim()) { setPlanError("Dile un nombre a esa compra."); return; }
              if (cuota == null || cuota <= 0) { setPlanError("Ingresa el monto de cada cuota."); return; }
              if (!Number.isFinite(cuantas) || cuantas < 1) { setPlanError("Ingresa cuántas cuotas faltan."); return; }
              setPlanes((current) => [...current, {
                id: `oi-${Date.now().toString(36)}`, label: planLabel.trim(), currency: planCurrency,
                amountMinor: cuota, count: cuantas, startMonth: statementMonthForDue(planPrimerPago, card.closingDay)
              }]);
              /* Y se DESCUENTA de la parte suelta. Casi todo el mundo carga
                 primero la deuda total que dice su estado de cuenta y después
                 dice «de eso, tanto son cuotas»; sin descontarlo, lo declarado
                 se sumaba encima y la tarjeta pasaba a deber el doble. Le pasó
                 a Gonzalo con la Platinum: 1 951.30 + 1 837.05 = 3 788.35, y el
                 aviso del total no alcanzó para que lo notara.
                 Si lo suelto no da para cubrirlo, NO se toca y se dice. */
              const total = cuota * cuantas;
              const sueltoActual = parseMoneyToMinor(openingDrafts[planCurrency] || "0", planCurrency) ?? 0;
              if (sueltoActual >= total) {
                setOpeningDrafts((current) => ({ ...current, [planCurrency]: ((sueltoActual - total) / 100).toFixed(2) }));
                setPlanAviso(`Se descontaron ${formatMoney(total, planCurrency)} de la deuda suelta: ahora queda ${formatMoney(sueltoActual - total, planCurrency)}.`);
              } else {
                setPlanAviso(`La deuda suelta no cubre esas cuotas, así que se dejó como estaba. Revisa que el total de abajo coincida con tu estado de cuenta.`);
              }
              setPlanLabel(""); setPlanCuota(""); setPlanCount("3"); setPlanError(undefined);
            }}>Añadir cuotas</button>
          </div>
          <FieldError id={`card-opening-${card.id}-plan-error`}>{planError}</FieldError>
          {planAviso && <div className="field field-wide"><p className="card-ledger-hint" role="status">{planAviso}</p></div>}
          <div className="field field-wide"><p className="card-ledger-hint">{totalDeclaradoHint}</p></div>
          <FieldError id={`card-opening-${card.id}-error`}>{openingError}</FieldError>
          <button className="button-primary" type="submit">Guardar deuda inicial</button>
        </form>
      </DetailSheet>
      <section className="shared-credit-line" aria-label={`Línea de crédito compartida de ${card.name}`}>
        <header>
          <div><span>LÍNEA COMPARTIDA · <span className="eyebrow-code">{card.lineCurrency}</span></span><strong>{card.limitLabel}</strong></div>
        </header>
        <div className="shared-credit-line-values">
          <div><span>{`Deuda total en ${card.lineCurrency}`}</span><MontoQueCambia as="strong" text={card.lineDebtMinor == null ? "No disponible" : formatMoney(card.lineDebtMinor, card.lineCurrency)} /></div>
          <div><span>{card.estimatedSharedLine ? "Disponible estimado" : "Disponible"}</span><MontoQueCambia as="strong" text={card.availableLabel} /></div>
          <div><span>Línea usada</span><strong>{card.utilizationPercent == null ? "—" : `${card.utilizationPercent}%`}</strong></div>
        </div>
        {card.utilizationPercent != null
          ? <ProgressTrack label={`Línea usada de ${card.name}`} percent={card.utilizationPercent} color={(card.utilization ?? 0) > 1 ? "var(--color-data-outflow)" : card.color} valueText={`${card.utilizationPercent}% de la línea compartida utilizado${(card.utilization ?? 0) > 1 ? ", sobre la línea" : ""}`} />
          : <p className="shared-credit-line-note is-warning">Configura en Ajustes un tipo de cambio manual para calcular cuánto de la línea compartida queda disponible.</p>}
        {card.estimatedSharedLine && card.fxAsOf && <p className="shared-credit-line-note">Conversión estimada con tu tipo de cambio del {dateLong(card.fxAsOf)}. Las deudas no se mezclan.</p>}
      </section>
      <DetailSheet open={editingLine} title={`Configurar línea · ${card.name}`} onClose={() => setEditingLine(false)}>
        <form className="inline-category-form card-line-form" onSubmit={saveSharedLine}>
          <div className="field field-wide"><span>Contrato de la tarjeta</span><p className="card-ledger-hint">Define una sola línea. Cambiar su moneda no cambia la moneda de consumos, deudas ni pagos registrados.</p></div>
          <label className="field"><span>Moneda de la línea</span><Select value={sharedLineCurrency} onChange={(value) => { setSharedLineCurrency(value); setSharedLineError(undefined); }} ariaLabel={`Moneda de la línea compartida de ${card.name}`} options={[{ value: "USD", label: "Dólares (USD)" }, { value: "PEN", label: "Soles (PEN)" }]} /></label>
          <label className={`field ${sharedLineError ? "is-error" : ""}`}><span>Monto de la línea · {sharedLineCurrency}</span><span className="input-affix"><b>{simboloDeMoneda(sharedLineCurrency)}</b><input inputMode="decimal" value={sharedLineAmount} onChange={(event) => { setSharedLineAmount(event.target.value); setSharedLineError(undefined); }} placeholder="0.00" aria-invalid={Boolean(sharedLineError)} aria-describedby={sharedLineError ? `${paymentFormId}-shared-line-error` : undefined} /></span><FieldError id={`${paymentFormId}-shared-line-error`}>{sharedLineError}</FieldError></label>
          <label className="field"><span>Tasa anual (TEA) <small>opcional</small></span><span className="input-affix"><input inputMode="decimal" value={annualRate} onChange={(event) => { setAnnualRate(event.target.value); setRateError(undefined); }} placeholder="89.9" aria-label={`Tasa efectiva anual de ${card.name}`} /><b>%</b></span></label>
          <label className={`field ${rateError ? "is-error" : ""}`}><span>Pago mínimo <small>opcional</small></span><span className="input-affix"><input inputMode="decimal" value={minimumPercent} onChange={(event) => { setMinimumPercent(event.target.value); setRateError(undefined); }} placeholder="5" aria-label={`Pago mínimo de ${card.name} como porcentaje`} aria-invalid={Boolean(rateError)} aria-describedby={rateError ? `${paymentFormId}-rate-error` : undefined} /><b>%</b></span><FieldError id={`${paymentFormId}-rate-error`}>{rateError}</FieldError></label>
          <label className="field"><span>Abreviatura <small>hasta 3 letras</small></span><input value={lineShortLabel} maxLength={3} autoCapitalize="characters" onChange={(event) => setLineShortLabel(event.target.value.toLocaleUpperCase("es-PE"))} placeholder={issuerMonogram(card.issuerName, card.name)} aria-label={`Abreviatura de ${card.name}, hasta tres letras`} /></label>
          <button className="button-primary" type="submit">Guardar línea compartida</button>
        </form>
      </DetailSheet>
      <div className="credit-currency-lanes">
        {card.currencyLanes.map((lane) => {
          return (
            <section className="credit-currency-lane" key={lane.currency} aria-labelledby={`${card.id}-${lane.currency}-title`}>
              <header className="credit-currency-head"><strong id={`${card.id}-${lane.currency}-title`}>{lane.currency === "PEN" ? "Deuda en soles" : "Deuda en dólares"}</strong><MontoQueCambia text={lane.debtLabel} /></header>
              {/* Cada casilla dice CUÁNDO se paga. No es un adorno: «pago de
                  este mes» y «pago del próximo» pueden distar un mes entero
                  —con cierre el 21 y pago el 15, dos deudas con dos días de
                  diferencia se pagan en meses distintos— y sin la fecha las
                  dos se leían igual. */}
              {/* «Deuda actual» salía aquí con EXACTAMENTE la misma cifra que
                  la cabecera del carril, treinta píxeles más arriba: «Deuda
                  en dólares USD 96.30» y debajo «DEUDA ACTUAL USD 96.30».
                  Un número repetido no es el único daño: metida en medio del
                  desglose, la fila no sumaba nada —218.45 no es 218.45 + 0 +
                  218.45— y el desglose existe precisamente para descomponer
                  la deuda. Sin ella, las casillas SUMAN la cabecera, que es
                  la identidad que el producto promete: deuda = pago de este
                  mes + próximo estado + lo de más adelante. */}
              <div className="credit-figures">
                <div>
                  <span>Pago de este mes</span><MontoQueCambia as="strong" text={lane.currentLabel} />
                  {lane.currentMinor > 0 && (card.overdue
                    ? <small className="tone-bad-text">venció el {withDate(dateLabel, card.overdueOn ?? card.dueOfCurrent)}</small>
                    : <small>se paga el {withDate(dateLabel, card.dueOfCurrent)}</small>)}
                </div>
                <div>
                  <span>Pago del próximo</span><strong>{lane.nextLabel}</strong>
                  {lane.nextMinor > 0 && <small>se paga el {withDate(dateLabel, card.dueOfNext)}</small>}
                </div>
                {lane.futureMinor > 0 && (
                  <div>
                    {/* «Más adelante» y no «cuotas futuras»: aquí cae todo lo
                        que se factura después del próximo cierre, y no
                        siempre son cuotas — una deuda de apertura tomada
                        después del cierre también entra, y llamarla cuota
                        era falso. */}
                    <span>Más adelante</span><strong>{lane.futureLabel}</strong>
                    <small>después del {withDate(dateLabel, card.dueOfNext)}</small>
                  </div>
                )}
              </div>
              {/* «Evolución · 6 meses» era una línea sin ejes ni conclusión, y no
                  se entendía (Gonzalo, 2026-09-22). Ahora dice arriba qué pasó
                  y marca el primer y el último mes. */}
              {lane.debtTrend.some((value) => value > 0) && (() => {
                const ends = monthEnds(todayISO(), lane.debtTrend.length, doc.preferences.startDayOfMonth ?? 1);
                const points = lane.debtTrend.map((minor, i) => ({ label: ends[i].label, asOf: ends[i].asOf, minor })).filter((point) => point.asOf >= card.openingAsOf);
                const change = changeSentence(points, lane.currency, "Tu deuda", false);
                return <div className="credit-trend"><p className="credit-trend-conclusion">{change.text}</p><TrendArea points={points} tone={change.tone} currency={lane.currency} label={`Deuda en ${lane.currency} de ${card.name} en los últimos 6 meses. ${change.text}`} /></div>;
              })()}
            </section>
          );
        })}
      </div>
      <div className="credit-card-foot has-statement">
        <button type="button" className="button-secondary credit-statement" onClick={() => setShowStatement(true)} aria-haspopup="dialog">Estado de cuenta</button>
        <button className="button-primary credit-pay" onClick={() => {
          const lane = card.currencyLanes.find((l) => l.currency === paymentCurrency) ?? card.currencyLanes[0];
          const choice = (lane?.currentMinor ?? 0) > 0 ? "month" : "all";
          setPayChoice(choice);
          setAmount((((choice === "month" ? lane?.currentMinor : lane?.debtMinor) ?? 0) / 100).toFixed(2));
          setPaymentErrors({});
          setFromId(proposedFrom(lane?.currency ?? card.currency));
          setPayDate(todayISO());
          setExcessTo("quotas");
          setPaying(true);
        }} aria-haspopup="dialog" disabled={!allAccounts.some((account) => card.currencyLanes.some((lane) => lane.currency === account.currency))}>Pagar tarjeta</button>
      </div>
      <CardDebtSheet doc={doc} card={card} open={showStatement} onClose={() => setShowStatement(false)} />
      <DetailSheet open={menuOpen} title={card.name} onClose={() => { setMenuOpen(false); setConfirmingRemoval(false); }}>
        <nav className="action-list" aria-label={`Acciones de ${card.name}`}>
          <button type="button" className="drawer-row" onClick={() => { setMenuOpen(false); openLineEditor(); }}><IconDebt aria-hidden="true" /><span><strong>Configurar línea</strong><small>Monto, moneda, TEA, pago mínimo y abreviatura</small></span></button>
          <button type="button" className="drawer-row" onClick={() => { setMenuOpen(false); setRetaking(true); }}><IconDebt aria-hidden="true" /><span><strong>Ajustar deuda a hoy</strong><small>Escribe lo que dice tu banco y sigue desde ahí</small></span></button>
          <button type="button" className="drawer-row" onClick={() => { setMenuOpen(false); setReconciling(true); }}><IconDebt aria-hidden="true" /><span><strong>Conciliar con el banco</strong><small>Sube el CSV de tu banca y compara</small></span></button>
          <button type="button" className="drawer-row" onClick={() => {
            setOpeningDrafts(Object.fromEntries(card.currencyLanes.map((lane) => [lane.currency, (lane.openingMinor / 100).toFixed(2)])));
            setOpeningDate(card.openingAsOf);
            setPlanes(card.openingInstallments ?? []);
            setOpeningError(undefined); setPlanError(undefined); setPlanAviso(undefined);
            setMenuOpen(false); setCustomizing(true);
          }}><IconTune aria-hidden="true" /><span><strong>Personalizar</strong><small>Color, deuda inicial y cuotas que ya traía</small></span></button>
          <button type="button" className="drawer-row" onClick={() => { setMenuOpen(false); setShowLedger(true); }}><IconTransactions aria-hidden="true" /><span><strong>Consumos y pagos</strong><small>{ledger.length} {ledger.length === 1 ? "registro" : "registros"}</small></span></button>
          {missingCurrency && <button type="button" className="drawer-row" onClick={() => { setMenuOpen(false); setAddingCurrency(true); }}><IconAdd aria-hidden="true" /><span><strong>Habilitar {missingCurrency}</strong><small>Consumos en otra moneda, con su propia deuda</small></span></button>}
          <button id={`delete-card-${card.id}`} type="button" className="drawer-row is-danger" onClick={() => setConfirmingRemoval(true)}><IconDelete aria-hidden="true" /><span><strong>Borrar tarjeta</strong><small>Sólo con deuda cero; el historial se conserva</small></span></button>
        </nav>
        <p className="card-ledger-hint">Cada consumo y pago conserva su moneda; sólo la línea disponible es compartida.</p>
      {confirmingRemoval && (
        <InlineDeleteConfirmation
          ariaLabel={`Confirmar eliminación de ${card.name}`}
          title="¿Borrar esta tarjeta?"
          detail="Solo se puede retirar con deuda cero; los movimientos históricos se conservan."
          confirmLabel="Borrar tarjeta"
          onCancel={cancelCardRemoval}
          onConfirm={confirmCardRemoval}
        />
      )}
      </DetailSheet>
      <RetakeSheet doc={doc} open={retaking} only={{ kind: "card", id: card.id }} onClose={() => setRetaking(false)} />
      <DetailSheet open={reconciling} title={`Conciliar ${card.name}`} onClose={() => setReconciling(false)}>
        {reconciling && <CardReconcile doc={doc} cardId={card.id} cardName={card.name} currency={selectedLane?.currency ?? card.currency} />}
      </DetailSheet>
      <DetailSheet open={paying} title={`Pagar ${card.name}`} onClose={() => setPaying(false)}>
        <form className="inline-category-form card-payment-form" onSubmit={pay}>
          {card.currencyLanes.length > 1 && <label className="field"><span>Deuda a pagar</span><Select value={selectedLane?.currency ?? card.currency} onChange={(value) => { setPaymentCurrency(value); setFromId(proposedFrom(value)); setAmount(""); setPayChoice("other"); setPaymentErrors({}); }} ariaLabel="Moneda de la deuda a pagar" options={card.currencyLanes.map((lane) => ({ value: lane.currency, label: `${lane.currency === "PEN" ? "Soles" : "Dólares"} · ${lane.debtLabel}` }))} /></label>}
          <div className="pay-options field-wide" role="radiogroup" aria-label="Qué quieres pagar">
            {payOptions.map((option) => (
              <button key={option.key} type="button" role="radio" aria-checked={payChoice === option.key} disabled={option.disabled}
                className={`pay-option${payChoice === option.key ? " is-on" : ""}`}
                onClick={() => {
                  setPayChoice(option.key);
                  if (option.minor != null) setAmount((option.minor / 100).toFixed(2));
                  else { setAmount(""); window.requestAnimationFrame(() => document.getElementById(`${paymentFormId}-amount`)?.focus()); }
                  setPaymentErrors((current) => ({ ...current, amount: undefined }));
                }}>
                <strong>{option.label}</strong>
                <span>{option.minor != null ? formatMoney(option.minor, selectedLane?.currency ?? card.currency) : "Tú eliges el monto"}</span>
                <small>{option.hint}</small>
              </button>
            ))}
          </div>
          <label className={`field ${paymentErrors.from ? "is-error" : ""}`}><span>Desde</span><Select value={fromId} onChange={(value) => { setFromId(value); setPaymentErrors((current) => ({ ...current, from: undefined })); }} ariaLabel="Desde" options={accountSelectOptions(accounts)} invalid={Boolean(paymentErrors.from)} describedBy={paymentErrors.from ? `${paymentFormId}-from-error` : undefined} /><FieldError id={`${paymentFormId}-from-error`}>{paymentErrors.from}</FieldError></label>
          <div className="field"><span>Fecha del pago</span><DateField value={payDate} onChange={setPayDate} ariaLabel="Fecha del pago" /></div>
          <label className={`field ${paymentErrors.amount ? "is-error" : ""}`}><span>Monto · {selectedLane?.currency}</span><span className="input-affix"><b>{simboloDeMoneda(selectedLane?.currency ?? "PEN")}</b><input id={`${paymentFormId}-amount`} inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setPayChoice("other"); setPaymentErrors((current) => ({ ...current, amount: undefined })); }} placeholder="0.00" aria-invalid={Boolean(paymentErrors.amount)} aria-describedby={paymentErrors.amount ? `${paymentFormId}-amount-error` : undefined} /></span><FieldError id={`${paymentFormId}-amount-error`}>{paymentErrors.amount}</FieldError></label>
          {costLine && <p className="pay-cost field-wide" role="status">{costLine}</p>}
          {prepaidPlans.length > 0 && (
            <div className="field field-wide">
              <span>Lo que pagas de más</span>
              <Select value={excessTo} onChange={(value) => setExcessTo(value as "quotas" | "next")} ariaLabel="Qué hace el banco con lo que pagas de más" options={[
                { value: "quotas", label: "Quita cuotas del final" },
                { value: "next", label: "Queda a favor de los próximos meses" }
              ]} />
              <p className="card-ledger-hint" role="status">{excessTo === "quotas"
                ? `Este pago ${prepaidLine}. El próximo mes la cuota sigue igual. Es lo que hacen los bancos si no les pides otra cosa.`
                : "Elígelo solo si se lo pediste al banco. Los próximos meses pagarás menos y las cuotas terminan cuando iban a terminar."}</p>
            </div>
          )}
          <button className="button-primary" type="submit">Registrar pago</button>
        </form>
      </DetailSheet>
      <DetailSheet open={addingCurrency && Boolean(missingCurrency)} title={`Habilitar ${missingCurrency ?? ""} · ${card.name}`} onClose={() => setAddingCurrency(false)}>
        <form className="inline-category-form card-currency-form" onSubmit={enableCurrency}>
          <div className="field field-wide"><span>Nueva moneda de consumo</span><p className="card-ledger-hint">La deuda en {missingCurrency} se mantendrá separada de {card.currencyLanes[0].currency} y usará la misma línea compartida de {card.limitLabel}. Los pagos elegirán la moneda de la deuda.</p></div>
          <label className={`field ${currencyDebtError ? "is-error" : ""}`}><span>Deuda actual · {missingCurrency}</span><span className="input-affix"><b>{simboloDeMoneda(missingCurrency ?? "PEN")}</b><input inputMode="decimal" value={newCurrencyDebt} onChange={(event) => { setNewCurrencyDebt(event.target.value); setCurrencyDebtError(undefined); }} placeholder="0.00" aria-invalid={Boolean(currencyDebtError)} aria-describedby={currencyDebtError ? `${paymentFormId}-currency-debt-error` : undefined} /></span><FieldError id={`${paymentFormId}-currency-debt-error`}>{currencyDebtError}</FieldError></label>
          <button className="button-primary" type="submit">Habilitar {missingCurrency}</button>
        </form>
      </DetailSheet>
      <DetailSheet open={showLedger} title={`Consumos y pagos · ${card.name}`} onClose={() => setShowLedger(false)}>
        <div className="card-ledger">
          {ledger.length === 0
            ? <p className="card-ledger-empty">Aún no hay consumos ni pagos. Registra un gasto a crédito en esta tarjeta desde Gastos.</p>
            : <>
                {card.currencyLanes.map((lane) => <div className="card-ledger-currency" key={lane.currency}><span className="currency-badge">{lane.currency}</span><LedgerGroup title="Consumos · pago de este mes" entries={currentCharges.filter((entry) => entry.currency === lane.currency)} /><LedgerGroup title="Consumos · pago del próximo" entries={nextCharges.filter((entry) => entry.currency === lane.currency)} /><LedgerGroup title="Cuotas por facturar" entries={futureCharges.filter((entry) => entry.currency === lane.currency)} /><LedgerGroup title="Pagos y adelantos" entries={payments.filter((entry) => entry.currency === lane.currency)} positive /></div>)}
              </>}
        </div>
      </DetailSheet>
    </article>
  );
}

// ---- Ahorros -------------------------------------------------------------------

export function SavingsView({ doc, shared = false }: { doc: ProfileDocument; shared?: boolean }) {
  const goals = goalViews(doc);
  const overcommits = overcommitViews(doc);
  const accounts = accountViews(doc);
  const penAccounts = accounts.filter((account) => account.currency === "PEN");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [funding, setFunding] = useState<"earmark" | "backed">("earmark");
  const [backingAccountId, setBackingAccountId] = useState(penAccounts[0]?.id ?? "");
  const [targetDate, setTargetDate] = useState("");
  /* El modo «meses de gastos» existía en el modelo y en `goalProgress` desde
     siempre, pero el formulario sólo sabía pedir un monto: un fondo de
     emergencia —que es la meta que se declara así— no había forma de crearlo.
     El motor ya lo calculaba; lo que faltaba era la puerta. */
  const [targetMode, setTargetMode] = useState<"fixed" | "monthsOfExpenses">("fixed");
  const [months, setMonths] = useState("6");
  const gastoMedio = useMemo(() => averageMonthlyExpense(doc).PEN ?? 0, [doc]);
  const mesesPedidos = Number(months.replace(",", "."));
  const metaPorMeses = Number.isFinite(mesesPedidos) && mesesPedidos > 0 ? Math.round(mesesPedidos * gastoMedio) : 0;
  const goalFormId = useId();
  const [goalErrors, setGoalErrors] = useState<{ name?: string; target?: string; account?: string; months?: string }>({});

  const submitGoal = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const targetMinor = parseMoneyToMinor(target || "0", "PEN");
    const porMeses = targetMode === "monthsOfExpenses";
    const nextErrors = {
      name: name.trim() ? undefined : "Escribe un nombre para la meta.",
      /* Con la meta atada al gasto, el monto no se escribe: se deriva. Y una
         meta de cero no es una meta, así que si todavía no hay gasto que
         promediar se dice POR QUÉ no se puede en vez de guardar un objetivo
         vacío que parecería alcanzado desde el primer día. */
      target: porMeses || (targetMinor != null && targetMinor > 0) ? undefined : "Ingresa una meta mayor que cero.",
      months: !porMeses ? undefined
        : !(Number.isFinite(mesesPedidos) && mesesPedidos > 0) ? "Indica cuántos meses de gastos quieres cubrir."
        : gastoMedio <= 0 ? "Todavía no hay gastos registrados de los que sacar un promedio."
        : undefined,
      account: backingAccountId ? undefined : "Elige la cuenta que respaldará la meta."
    };
    if (nextErrors.name || nextErrors.target || nextErrors.months || nextErrors.account) {
      setGoalErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertGoal({
      name: name.trim(),
      currency: "PEN",
      targetAmountMinor: porMeses ? 0 : (targetMinor ?? 0),
      targetMode,
      monthsOfExpenses: porMeses ? mesesPedidos : undefined,
      funding,
      backingAccountId: backingAccountId || undefined,
      targetDate: targetDate || undefined
    });
    if (!saved) {
      setGoalErrors({ name: store.getSnapshot().notice?.message ?? "No se pudo guardar la meta." });
      return;
    }
    setName(""); setTarget(""); setTargetDate(""); setFunding("earmark"); setTargetMode("fixed"); setMonths("6"); setGoalErrors({}); setAdding(false);
  };

  const currencySummaries = goalCurrencySummaries(goals);
  const monthlyGoals = goals.filter((goal) => goal.monthlyNeededMinor != null);
  const monthlyCurrencySummaries = currencySummaries.filter((summary) => summary.monthlyGoals > 0);
  /* «Próxima fecha» es la próxima de verdad: apuntaba a la más antigua
     aunque ya hubiera pasado, así que con una meta vencida en julio la
     pantalla anunciaba julio como lo que viene, estando en setiembre. Si
     todas vencieron, se dice eso en vez de nombrar la más vieja. */
  const hoyISO = todayISO();
  const fechadas = goals.filter((goal) => goal.targetDate).sort((a, b) => (a.targetDate ?? "").localeCompare(b.targetDate ?? ""));
  const nearestGoal = fechadas.find((goal) => (goal.targetDate ?? "") >= hoyISO);
  const vencidas = fechadas.filter((goal) => (goal.targetDate ?? "") < hoyISO && goal.overdue);
  const mostAdvancedGoal = [...goals].sort((a, b) => b.percent - a.percent)[0];

  /* Sin metas, una sola invitación (maqueta aprobada, 2026-09-26): antes eran
     una casilla «Metas activas 0», un panel titulado «Metas activas» y un vacío
     que decía lo mismo por tercera vez. La hoja de alta vive abajo, igual. */
  if (goals.length === 0 && !adding) return (
    <div className="domain-view">
      <section className="house-card house-account-empty goals-empty">
        <span className="house-glyph" aria-hidden="true">🎯</span>
        <strong>Sin metas</strong>
        <span>Nombre, monto y fecha objetivo. La plata apartada se queda en tu cuenta.</span>
        <button id="new-goal" type="button" className="button-primary" onClick={() => setAdding(true)}>Nueva meta</button>
      </section>
    </div>
  );

  return (
    <div className="domain-view">
      {goals.length > 0 && <div className="domain-kpis">
        {currencySummaries.flatMap((summary) => {
          const showCurrency = currencySummaries.length > 1;
          return [
            <KpiTile key={`reserved-${summary.currency}`} label={`Reservado / apartado${showCurrency ? ` · ${summary.currency}` : ""}`} value={formatMoney(summary.reservedMinor, summary.currency)} detail={`${summary.percent}% de ${summary.goals} ${summary.goals === 1 ? "meta" : "metas"}${shared ? " · apartado en la cuenta común, así que sigue siendo de sus miembros" : ""}`} />,
            <KpiTile key={`target-${summary.currency}`} label={`Meta total${showCurrency ? ` · ${summary.currency}` : ""}`} value={formatMoney(summary.targetMinor, summary.currency)} detail={summary.currency
              // Una meta guardada sin moneda imprimía «Suma de tus metas en
              // undefined». Sin el dato, la frase se dice sin él.
              ? (shared ? `Suma de las metas de la casa en ${summary.currency}` : `Suma de tus metas en ${summary.currency}`)
              : (shared ? "Suma de las metas de la casa" : "Suma de tus metas")} />
          ];
        })}
        <KpiTile label="Metas activas" value={String(goals.length)} detail={namesOfCounted(goals.map((goal) => goal.name), "Todavía no creas ninguna meta")} />
      </div>}
      {overcommits.length > 0 && (
        <StatusBanner tone="error" icon={IconOutflow}>Reservaste más de lo que hay en {overcommits.map((o) => `${o.accountName} (${o.earmarkedLabel} sobre ${o.realLabel})`).join(", ")}.</StatusBanner>
      )}
      <DomainPanel className="savings-panel">
        <PanelHeading title="Metas activas">
          <div className="panel-actions">
            <button id="new-goal" className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(true)}>{<><IconAdd size={15} /> Nueva meta</>}</button>
          </div>
        </PanelHeading>
        <DetailSheet open={adding} title="Nueva meta" onClose={() => setAdding(false)}>
          <form className="inline-category-form panel-form goal-create-form" onSubmit={submitGoal}>
            <label className={`field ${goalErrors.name ? "is-error" : ""}`}><span>Nombre</span><input autoFocus value={name} onChange={(e) => { setName(e.target.value); setGoalErrors((current) => ({ ...current, name: undefined })); }} placeholder="Ej. Viaje" aria-invalid={Boolean(goalErrors.name)} aria-describedby={goalErrors.name ? `${goalFormId}-name-error` : undefined} /><FieldError id={`${goalFormId}-name-error`}>{goalErrors.name}</FieldError></label>
            <label className="field"><span>Cómo se fija</span><Select value={targetMode} onChange={(v) => { setTargetMode(v as typeof targetMode); setGoalErrors((current) => ({ ...current, target: undefined, months: undefined })); }} ariaLabel="Cómo se fija la meta" options={[{ value: "fixed", label: "Un monto que tú decides" }, { value: "monthsOfExpenses", label: "Meses de gastos cubiertos" }]} /></label>
            {targetMode === "fixed"
              ? <label className={`field ${goalErrors.target ? "is-error" : ""}`}><span>Meta</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={target} onChange={(e) => { setTarget(e.target.value); setGoalErrors((current) => ({ ...current, target: undefined })); }} placeholder="0.00" aria-invalid={Boolean(goalErrors.target)} aria-describedby={goalErrors.target ? `${goalFormId}-target-error` : undefined} /></span><FieldError id={`${goalFormId}-target-error`}>{goalErrors.target}</FieldError></label>
              /* La cifra derivada se enseña ANTES de guardar, con la base de la
                 que sale. Escribir «6» y no ver cuánto es sería pactar a
                 ciegas, y el objetivo se movería después sin que nadie hubiera
                 dicho de dónde salía. */
              : <label className={`field ${goalErrors.months ? "is-error" : ""}`}><span>Meses de gastos</span><input inputMode="numeric" value={months} onChange={(e) => { setMonths(e.target.value); setGoalErrors((current) => ({ ...current, months: undefined })); }} placeholder="6" aria-invalid={Boolean(goalErrors.months)} aria-describedby={goalErrors.months ? `${goalFormId}-months-error` : `${goalFormId}-months-hint`} /><FieldError id={`${goalFormId}-months-error`}>{goalErrors.months}</FieldError>{!goalErrors.months && <small id={`${goalFormId}-months-hint`} className="goal-derived-target">{gastoMedio > 0 && metaPorMeses > 0 ? `${formatMoney(metaPorMeses, "PEN")} con tu gasto medio de ${formatMoney(gastoMedio, "PEN")} al mes. La meta se moverá si cambia tu gasto.` : "Sin gastos registrados todavía no hay promedio del que sacar la meta."}</small>}</label>}
            <label className="field"><span>Tipo</span><Select value={funding} onChange={(v) => { setFunding(v as typeof funding); setGoalErrors((current) => ({ ...current, account: undefined })); }} ariaLabel="Tipo de meta" options={[{ value: "earmark", label: "Reserva (la plata se queda en tu cuenta)" }, { value: "backed", label: "Respaldada (aportas a una cuenta)" }]} /></label>
            <label className={`field ${goalErrors.account ? "is-error" : ""}`}><span>Cuenta</span><Select value={backingAccountId} onChange={(value) => { setBackingAccountId(value); setGoalErrors((current) => ({ ...current, account: undefined })); }} ariaLabel="Cuenta" options={accountSelectOptions(penAccounts)} invalid={Boolean(goalErrors.account)} describedBy={goalErrors.account ? `${goalFormId}-account-error` : undefined} /><FieldError id={`${goalFormId}-account-error`}>{goalErrors.account}</FieldError></label>
            <div className="field"><span>Fecha meta <small>opcional</small></span><DateField value={targetDate} onChange={setTargetDate} ariaLabel="Fecha meta" /></div>
            <button className="button-primary" type="submit">Crear meta</button>
          </form>
        </DetailSheet>
        <div className="panel-body savings-workspace">
          {goals.length ? (
            <>
              <div className="category-plan-list">
                {goals.map((goal) => <GoalRow key={goal.id} goal={goal} accounts={accounts} shared={shared} pace={goalFundingPace(doc, todayISO(), goal.currency, 3).find((p) => p.goalId === goal.id)} />)}
              </div>
              <section className="portfolio-summary goal-portfolio-summary" aria-label="Síntesis de tus metas">
                <header className="portfolio-summary-head">
                  <div><span>Panorama de metas</span><strong>Ritmo conjunto</strong></div>
                  <span>{goals.length} {goals.length === 1 ? "activa" : "activas"}</span>
                </header>
                <dl className="goal-summary-grid">
                  <div className="goal-summary-item">
                    <dt>Necesario al mes</dt>
                    <dd>
                      <strong>{monthlyCurrencySummaries.length ? monthlyCurrencySummaries.map((summary) => formatMoney(summary.monthlyNeededMinor, summary.currency)).join(" · ") : "Sin cuota"}</strong>
                      <span>{monthlyGoals.length} de {goals.length} con fecha y saldo pendiente</span>
                    </dd>
                  </div>
                  <div className="goal-summary-item">
                    <dt>Próxima fecha</dt>
                    <dd>
                      <strong>{nearestGoal?.targetDate ? <time dateTime={nearestGoal.targetDate}>{formatGoalDate(nearestGoal.targetDate)}</time> : "Sin fecha"}</strong>
                      <span>{nearestGoal?.name
                        ?? (vencidas.length ? `Ninguna por venir; ${vencidas.length === 1 ? "una meta venció" : `${vencidas.length} metas vencieron`} sin completarse` : "Ninguna meta fechada")}</span>
                    </dd>
                  </div>
                  <div className="goal-summary-item">
                    <dt>Más avanzada</dt>
                    <dd>
                      <strong>{mostAdvancedGoal?.name ?? "Sin metas"}</strong>
                      <span>{mostAdvancedGoal ? `${mostAdvancedGoal.percent}% alcanzado` : "Sin progreso registrado"}</span>
                    </dd>
                  </div>
                </dl>
              </section>
            </>
          ) : <PanelEmpty title="Aún no hay metas" detail="Una meta aparta dinero hacia algo concreto sin sacarlo de tu cuenta." actionLabel="Crear mi primera meta" onAction={() => setAdding(true)} />}
        </div>
      </DomainPanel>
    </div>
  );
}

function GoalRow({ goal, accounts, shared = false, pace }: { goal: ReturnType<typeof goalViews>[number]; accounts: ReturnType<typeof accountViews>; shared?: boolean; pace?: GoalFundingPacePoint }) {
  /* Editar la meta en su propia pantalla (revamp F4): antes sólo se podía
     aportar o retirar. */
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalName, setGoalName] = useState(goal.name);
  const [goalTarget, setGoalTarget] = useState((goal.targetMinor / 100).toFixed(2));
  const [goalDate, setGoalDate] = useState(goal.targetDate ?? "");
  const [goalError, setGoalError] = useState<string>();
  const openGoalEditor = () => { setGoalName(goal.name); setGoalTarget((goal.targetMinor / 100).toFixed(2)); setGoalDate(goal.targetDate ?? ""); setGoalError(undefined); setEditingGoal(true); };
  const saveGoal = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = parseMoneyToMinor(goalTarget, goal.currency);
    if (!goalName.trim()) { setGoalError("Escribe un nombre para la meta."); return; }
    if (!goal.monthsOfExpenses && (target == null || target <= 0)) { setGoalError("Ingresa un objetivo mayor que cero."); return; }
    const ok = store.upsertGoal({ id: goal.id, name: goalName.trim(), currency: goal.currency, ...(goal.monthsOfExpenses ? {} : { targetAmountMinor: target ?? 0 }), targetDate: goalDate || undefined });
    if (!ok) { setGoalError(store.getSnapshot().notice?.message ?? "No se pudo guardar la meta."); return; }
    setEditingGoal(false);
  };
  /* El ritmo: lo que vienes aportando al mes contra lo que hace falta al mes
     para llegar a la fecha. Palabra, ícono y cifras: el color no va solo. */
  const paceWord = !pace ? null
    : pace.overdue ? { tone: "bad", text: `Venció · faltan ${formatMoney(pace.remainingMinor, goal.currency)}` }
    : pace.recentAverageMinor >= pace.requiredMonthlyMinor ? { tone: "good", text: `Bien · aportas ${formatMoney(pace.recentAverageMinor, goal.currency)}/mes` }
    : { tone: "bad", text: `Va lento · aportas ${formatMoney(pace.recentAverageMinor, goal.currency)}/mes, necesitas ${formatMoney(pace.requiredMonthlyMinor, goal.currency)}` };
  const eligibleAccounts = accounts.filter((account) => account.currency === goal.currency);
  const sourceAccounts = goal.funding === "earmark"
    ? eligibleAccounts.filter((account) => account.id === goal.backingAccountId)
    : eligibleAccounts;
  const sourceOptions = sourceAccounts.map((account) => ({ value: account.id, label: `${account.name} · Disponible ${account.availableLabel}` }));
  const [contributing, setContributing] = useState(false);
  const [amount, setAmount] = useState("");
  const [fromId, setFromId] = useState(goal.backingAccountId ?? eligibleAccounts[0]?.id ?? "");
  const contributionFormId = useId();
  const [contributionErrors, setContributionErrors] = useState<{ from?: string; amount?: string }>({});
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const contribute = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, goal.currency);
    const nextErrors = {
      from: fromId ? undefined : `Elige la cuenta desde la que ${goal.funding === "earmark" ? "reservarás" : "aportarás"}.`,
      amount: !minor || minor <= 0 ? `Ingresa un monto para ${goal.funding === "earmark" ? "reservar" : "aportar"}.` : undefined
    };
    if (nextErrors.from || nextErrors.amount) {
      setContributionErrors(nextErrors);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const validMinor = minor ?? 0;
    if (goal.funding === "earmark") {
      const saved = store.allocateSavings(goal.id, validMinor, todayISO());
      if (!saved) {
        setContributionErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo registrar la reserva." });
        return;
      }
    } else if (fromId) {
      const saved = store.addMovement({ kind: "transfer", amountMinor: validMinor, date: todayISO(), from: { kind: "account", id: fromId }, to: { kind: "savings", id: goal.id }, goalId: goal.id });
      if (!saved) {
        setContributionErrors({ amount: store.getSnapshot().notice?.message ?? "No se pudo registrar el aporte." });
        return;
      }
    }
    setAmount(""); setContributionErrors({}); setContributing(false);
  };
  return (
    <div className="category-plan-group">
      <article className="category-plan-row goal-row">
        <span className="goal-ring"><ProgressRing percent={goal.percent} size={40} color={goal.color} label={`${goal.percent}% de ${goal.name}`} /></span>
        <div><strong>{goal.emoji && <span aria-hidden="true">{goal.emoji}</span>} {goal.name}</strong>{/* Con la fecha vencida no se propone una cuota mensual: repartir lo
                que falta en «un mes» es lo que hacía leer un plazo perdido como
                un plazo de treinta días. Se dice desde cuándo pasó y cuánto
                falta, que es lo que hay. */}
            <span>{goal.funding === "earmark" ? "Reserva" : "Respaldada"}{goal.monthsOfExpenses ? ` · ${goal.monthsOfExpenses} ${goal.monthsOfExpenses === 1 ? "mes" : "meses"} de gastos, así que se mueve con lo que gastes` : ""}{goal.overdue && goal.targetDate ? ` · la fecha pasó el ${formatGoalDate(goal.targetDate)} y ${shared ? "faltan" : "te faltan"} ${goal.remainingLabel}` : ""}{goal.monthlyNeededLabel && goal.targetDate ? ` · ${shared ? "hacen falta" : "necesitas"} ${goal.monthlyNeededLabel}/mes para el ${formatGoalDate(goal.targetDate)}` : ""}</span></div>
        <ProgressTrack
          label={`Progreso de ${goal.name}`}
          percent={goal.percent}
          color={goal.color}
          valueText={`${goal.percent}% de la meta alcanzado`}
        />
        <strong>{goal.reservedLabel} <small>/ {goal.targetLabel}</small></strong>
        {paceWord && <span className={`ref-line goal-pace tone-${paceWord.tone}`}>{paceWord.text}</span>}
        <div className="goal-row-actions">{/* Acciones con texto (fase 5): tres iconos sueltos no decían qué hacía cada uno. */}<button className="row-action is-text" onClick={() => setContributing(true)} aria-label={`Aportar a ${goal.name}`}>{goal.funding === "earmark" ? "Reservar" : "Aportar"}</button><button className="row-action is-text" onClick={openGoalEditor} aria-label={`Editar ${goal.name}`} aria-haspopup="dialog">Editar</button><button id={`remove-goal-${goal.id}`} className="row-action is-text danger" onClick={() => setConfirmingRemoval(!confirmingRemoval)} aria-label={`Retirar meta ${goal.name}`} aria-expanded={confirmingRemoval}>Retirar</button></div>
      </article>
      {confirmingRemoval && <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de la meta ${goal.name}`} title="¿Retirar esta meta?" detail={goal.reservedMinor > 0 ? (goal.funding === "earmark" ? `${goal.reservedLabel} se liberará en su cuenta de origen y quedará registrado.` : `${goal.reservedLabel} volverá a sus cuentas de origen. Si este saldo antiguo no tiene origen trazable, se descartará sin inventar una devolución.`) : "La meta se retirará; su historial permanecerá trazable."} confirmLabel={goal.reservedMinor > 0 ? (goal.funding === "earmark" ? "Retirar y liberar" : "Retirar a la fuerza") : "Retirar meta"} onCancel={() => { setConfirmingRemoval(false); window.requestAnimationFrame(() => document.getElementById(`remove-goal-${goal.id}`)?.focus()); }} onConfirm={() => { const removed = store.removeGoal(goal.id, { forceUntraceable: true }); if (removed) setConfirmingRemoval(false); window.requestAnimationFrame(() => document.getElementById(removed ? "new-goal" : `remove-goal-${goal.id}`)?.focus()); }} />}
      <DetailSheet open={editingGoal} title={`Editar ${goal.name}`} onClose={() => setEditingGoal(false)}>
        <form onSubmit={saveGoal}>
          <label className="field"><span>Nombre</span><input value={goalName} onChange={(e) => { setGoalName(e.target.value); setGoalError(undefined); }} /></label>
          {!goal.monthsOfExpenses && <label className="field"><span>Objetivo · {goal.currency}</span><span className="input-affix"><b>{simboloDeMoneda(goal.currency)}</b><input inputMode="decimal" value={goalTarget} onChange={(e) => { setGoalTarget(e.target.value); setGoalError(undefined); }} /></span></label>}
          <div className="field"><span>Fecha objetivo <small>opcional</small></span><DateField value={goalDate} onChange={setGoalDate} ariaLabel={`Fecha objetivo de ${goal.name}`} />{goalDate && <button type="button" className="button-secondary" onClick={() => setGoalDate("")}>Sin fecha</button>}</div>
          <FieldError id={`goal-edit-${goal.id}-error`}>{goalError}</FieldError>
          <button className="button-primary" type="submit">Guardar</button>
          <button className="button-secondary" type="button" onClick={() => setEditingGoal(false)}>Cancelar</button>
        </form>
      </DetailSheet>
      <DetailSheet open={contributing} title={`Aportar a ${goal.name}`} onClose={() => setContributing(false)}>
        <form className="category-edit-form goal-contribution-form" onSubmit={contribute}>
          <label className={`field ${contributionErrors.from ? "is-error" : ""}`}><span>Desde</span><Select value={fromId} onChange={(value) => { setFromId(value); setContributionErrors((current) => ({ ...current, from: undefined })); }} ariaLabel="Cuenta de origen" options={sourceOptions} invalid={Boolean(contributionErrors.from)} describedBy={contributionErrors.from ? `${contributionFormId}-from-error` : undefined} /><FieldError id={`${contributionFormId}-from-error`}>{contributionErrors.from}</FieldError></label>
          <label className={`field ${contributionErrors.amount ? "is-error" : ""}`}><span>{goal.funding === "earmark" ? "Reservar" : "Aportar"}</span><span className="input-affix"><b>{simboloDeMoneda(goal.currency)}</b><input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setContributionErrors((current) => ({ ...current, amount: undefined })); }} placeholder="0.00" autoFocus aria-invalid={Boolean(contributionErrors.amount)} aria-describedby={contributionErrors.amount ? `${contributionFormId}-amount-error` : undefined} /></span><FieldError id={`${contributionFormId}-amount-error`}>{contributionErrors.amount}</FieldError></label>
          <div className="category-edit-actions">
            <button className="button-secondary" type="button" onClick={() => setContributing(false)}>Cancelar</button>
            <button className="button-primary" type="submit"><IconAdd size={14} /> {goal.funding === "earmark" ? "Reservar" : "Aportar"}</button>
          </div>
        </form>
      </DetailSheet>
    </div>
  );
}
