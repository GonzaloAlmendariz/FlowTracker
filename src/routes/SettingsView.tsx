/* Movido desde App.tsx (antes vivía dentro del mismo archivo, que llegó a
   1 460 líneas). Sin cambios de comportamiento. */
import { publishAviso } from "../account/session";
import { useEffect, useRef, useSyncExternalStore, useState, type ReactNode } from "react";
import { IconBalance, IconDevice, IconDisclosure, IconTheme, IconPeriod } from "../visual-kit/icons";
import {
  DetailSheet,
  ProfilesPanel,
  Select,
  SectionHeading,
  SettingRow,
  Toggle,
  DataResilienceWorkspace,
  DateField,
  FieldError
} from "../visual-kit/components";
import { RemindersSetting } from "./RemindersSetting";
import { setTransparencia, useMaterial, useTransparencia, type Transparencia } from "../lib/material";
import { store } from "../state/useStore";
import { financialMonthKeyOf, financialMonthRange, todayISO } from "../data/dates";
import { deviceOwnerId, housemateIds } from "../data/ownership";
import { dateLong, dayMonthLabel, monthLabelLong } from "../data/format";
import type { ManualFxRate, Profile, ProfileDocument } from "../data/model";
import { NAVEGACION_DE_TELEFONO, useCoincide } from "../lib/viewport";
import { focusFirstInvalid } from "../components/FormFeedback";
import { SettingsIndex, settingsLabel } from "./SettingsIndex";
import { account } from "../account/controller";
import { PersonalSyncSettings } from "../sync/personal/surfaces";
import { HouseholdSyncSettings } from "../sync/household/surfaces";
import { usePersonalSync } from "../sync/personal/usePersonalSync";
import { householdSync } from "../sync/household/session";
import { AccountSettings, AtajosSettings, EspaciosCompartidos } from "../account/surfaces";
import { DayReturnToday } from "../account/DayReturn";
import { PreviousDays } from "../account/PreviousDays";
import { EstadoRespaldo, resumenDelRespaldo, useRespaldo } from "../account/EstadoRespaldo";
import { VoucherPhotos } from "../components/VoucherPhotos";
import { PreviousStateRows, readRestoreRequest, RestoreReviewSheet, type RestoreRequest } from "../components/RestoreAll";
import type { RestorePlan } from "../state/store";
import { readBackupFile } from "./appShared";
import { HouseFreshStartRemoveSheet, HouseFreshStartSheet } from "../components/HouseholdAgreements";
import { RetakeSheet } from "../components/RetakeSheet";
import { HojaPie } from "../components/HojaPie";

/** La tasa para volver a escribirla: dos decimales, o los cuatro que se
 *  guardaron. Recortada, cambiar sólo la fecha cambiaba también la tasa. */
export const rateInput = (value: number) => value.toFixed(4).replace(/0{1,2}$/, "");

/* Ajustes › Moneda (Gonzalo, 2026-09-26): «me preocupa que los gastos en
   dólares no estén incluidos en el resto de mis gastos». El tipo de cambio
   vivía en Perfiles, tres pantallas abajo, y sumar los dólares era otro
   selector. Aquí van juntos: la tasa grande, con − / + de un céntimo y su
   fecha, y un interruptor para leer todo en soles. */
function MoneySettings({ document: doc, rate, onRate, currencies, currencyView, setCurrencyView }: { document: ProfileDocument; rate?: ManualFxRate; onRate: (rate: ManualFxRate | undefined) => void; currencies: string[]; currencyView: string; setCurrencyView: (value: string) => void }) {
  const combined = currencyView === "__combined__";
  const current = rate?.rates.USD;
  const [draft, setDraft] = useState<number | undefined>(current);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [asOf, setAsOf] = useState(todayISO());
  const [error, setError] = useState<string>();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { setDraft(current); }, [current]);
  const commit = (next: number) => {
    const rounded = Math.round(next * 10000) / 10000;
    if (!(rounded > 0)) return;
    setDraft(rounded);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onRate({ base: "PEN", rates: { USD: rounded }, asOf: todayISO() }), 500);
  };
  const edit = () => { setText(draft != null ? rateInput(draft) : ""); setAsOf(rate?.asOf ?? todayISO()); setError(undefined); setTyping(true); };
  /* Lo escrito manda sobre un − / + que todavía no se guardaba. */
  const save = (next: ManualFxRate | undefined) => { window.clearTimeout(timer.current); setDraft(next?.rates.USD); onRate(next); setTyping(false); };
  /* Los ejemplos salen de TUS dólares (Gonzalo, 2026-09-26): los últimos
     gastos en dólares y los fijos en dólares; sin ninguno, un ejemplo. */
  const isUsd = (m: ProfileDocument["movements"][number]) => m.kind === "expense"
    && (m.paymentMethod === "credit" ? m.cardCurrency === "USD" : doc.accounts.find((a) => a.id === m.accountId)?.currency === "USD");
  const usdRecent = doc.movements.filter((m) => m.deletedAt == null && isUsd(m) && !(m.kind === "expense" && m.refundOf))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const usdRules = doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "expense" && rule.cardCurrency === "USD");
  const labelOf = (m: ProfileDocument["movements"][number]) => m.note?.trim()
    || doc.categories.find((category) => "categoryId" in m && category.id === m.categoryId)?.name || "Gasto";
  const examples = [
    ...usdRecent.map((m) => ({ key: m.id, label: labelOf(m), detail: dayMonthLabel(m.date), amountMinor: m.amountMinor })),
    ...usdRules.map((rule) => ({ key: rule.id, label: rule.label, detail: `Fijo${rule.cardId ? ` en ${doc.creditCards.find((card) => card.id === rule.cardId)?.name ?? "tarjeta"}` : ""}`, amountMinor: rule.amountMinor }))
  ];
  const tasa = (value: number) => new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
  return (
    <section className="paper-section route-surface settings-section money-settings">
      <SectionHeading title="Tipo de cambio" />
      <div className="fx-dial">
        <button type="button" className="plan-step" aria-label="Bajar un céntimo" disabled={draft == null} onClick={() => draft != null && commit(draft - 0.01)}>−</button>
        <button type="button" className="fx-dial-value" onClick={edit} aria-haspopup="dialog"
          aria-label={draft != null ? `1 dólar equivale a ${tasa(draft)} soles. Escribir el tipo de cambio` : "Definir el tipo de cambio"}>
          <small>US$ 1 =</small><strong>{draft != null ? `S/ ${tasa(draft)}` : "Definir"}</strong>
        </button>
        <button type="button" className="plan-step" aria-label="Subir un céntimo" disabled={draft == null} onClick={() => draft != null && commit(draft + 0.01)}>+</button>
      </div>
      <p className="fx-dial-date">{rate ? `Del ${dateLong(rate.asOf)}` : "Sin tipo de cambio, los dólares se muestran aparte."}</p>
      <SettingRow icon={IconBalance} title="Sumar los dólares en soles" detail={combined ? "Inicio, Plan y Análisis usan esta tasa." : "Los dólares se muestran aparte."}>
        <Toggle checked={combined} onChange={(on) => setCurrencyView(on ? "__combined__" : (rate?.base ?? "PEN"))} label="Sumar los dólares a tus cifras en soles" disabled={draft == null} />
      </SettingRow>
      {!combined && currencies.length > 1 && (
        <SettingRow icon={IconBalance} title="Moneda de tus cifras" detail="La otra moneda se muestra aparte.">
          <div className="setting-period-select">
            <Select value={currencyView} onChange={setCurrencyView} ariaLabel="Moneda de tus cifras" options={currencies.map((code) => ({ value: code, label: code === "PEN" ? "Soles" : code === "USD" ? "Dólares" : code }))} />
          </div>
        </SettingRow>
      )}
      {draft != null && (
        <>
        <p className="fx-examples-title">{examples.length ? "Tus gastos en dólares" : "Ejemplo"}</p>
        <ul className="fx-examples" aria-label={examples.length ? "Tus gastos en dólares con esta tasa" : "Ejemplo con esta tasa"}>
          {examples.length
            ? examples.map((item) => <li key={item.key}><span>{item.label}<small>{item.detail}</small></span><strong>S/ {tasa(Math.round(item.amountMinor * draft) / 100)}<small>US$ {(item.amountMinor / 100).toFixed(2)}</small></strong></li>)
            : <li><span>Un gasto de US$ 10.00</span><strong>S/ {tasa(Math.round(1000 * draft) / 100)}</strong></li>}
        </ul>
        </>
      )}
      <DetailSheet open={typing} title="Tipo de cambio" onClose={() => setTyping(false)}>
        <form className="panel-form fx-form" onSubmit={(event) => {
          event.preventDefault();
          const parsed = Math.round(Number(text.replace(",", ".")) * 10000) / 10000;
          if (!(parsed > 0) || !Number.isFinite(parsed)) { setError("Escribe un monto mayor que cero, por ejemplo 3.75."); focusFirstInvalid(event.currentTarget); return; }
          save({ base: "PEN", rates: { USD: parsed }, asOf });
        }}>
          <label className={`field ${error ? "is-error" : ""}`.trim()}><span>1 dólar en soles</span>
            <span className="input-affix"><b>S/</b><input autoFocus inputMode="decimal" value={text} onChange={(event) => { setText(event.target.value); setError(undefined); }} placeholder="3.75" aria-label="Soles por cada dólar" aria-invalid={Boolean(error)} aria-describedby={error ? "fx-rate-error" : undefined} /></span>
            <FieldError id="fx-rate-error">{error}</FieldError>
          </label>
          <div className="field"><span>Fecha</span><DateField value={asOf} onChange={setAsOf} ariaLabel="Fecha del tipo de cambio" /></div>
          <HojaPie>
            {rate && <button className="button-secondary" type="button" onClick={() => save(undefined)}>Quitar</button>}
            <button className="button-primary" type="submit">Guardar</button>
          </HojaPie>
        </form>
      </DetailSheet>
    </section>
  );
}

export interface SettingsViewProps {
  tab: string;
  onTab: (tab: string) => void;
  document: ProfileDocument;
  /** `undefined`: el tema del aparato. */
  theme?: "light" | "dark";
  setTheme: (value: "light" | "dark" | undefined) => void;
  startDayOfMonth: number;
  setStartDayOfMonth: (value: number) => void;
  manualFxRate?: ManualFxRate;
  setManualFxRate: (rate: ManualFxRate | undefined) => void;
  currencies: string[];
  currencyView: string;
  setCurrencyView: (value: string) => void;
  dueReminderDays: number;
  setDueReminderDays: (value: number) => void;
  onExport: () => void;
  onExportCsv: () => void;
  onExportEverything: () => void;
  onRestoreEverything: (plan: RestorePlan) => boolean;
  onRestore: (data: ProfileDocument) => boolean;
  onReturnToDay: (data: ProfileDocument, message: string) => boolean;
  onReset: () => boolean;
  onAskReset?: () => void;
  profiles: Profile[];
  activeProfileId: string;
  /** La casa de la que forma parte el perfil personal abierto. */
  houseName?: string;
  houseMemberIds?: string[];
}

const DUE_OPTIONS = [{ value: "0", label: "El mismo día" }, { value: "1", label: "1 día antes" }, { value: "3", label: "3 días antes" }, { value: "7", label: "1 semana antes" }, { value: "-1", label: "No avisar" }];
const THEME_OPTIONS = [["auto", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]] as const;
const PHASE_LABEL: Record<string, string> = { anonymous: "Sin cuenta", working: "Sincronizando", offline: "Sin conexión", error: "Con un problema", ready: "Al día" };

export function SettingsView({ tab: requested, onTab, document, theme, setTheme, startDayOfMonth, setStartDayOfMonth, manualFxRate, setManualFxRate, currencies, currencyView, setCurrencyView, dueReminderDays, setDueReminderDays, onExport, onExportCsv, onExportEverything, onRestoreEverything, onRestore, onReturnToDay, onReset, onAskReset, profiles, activeProfileId, houseMemberIds, houseName }: SettingsViewProps) {
  const [restoring, setRestoring] = useState<RestoreRequest | null>(null);
  /* Con cuenta hay dónde alojar un espacio compartido; sin ella, invitar no
     tendría a qué apuntar, así que el botón ni siquiera aparece. */
  const estadoCuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const cuentaActiva = estadoCuenta.phase !== "anonymous";
  const respaldo = useRespaldo();
  const previewKey = financialMonthKeyOf(todayISO(), startDayOfMonth);
  const previewRange = financialMonthRange(previewKey, startDayOfMonth);
  /* El mismo rango que dibuja el selector de mes, con el mismo formato. Aquí
     salía «septiembre 2026: 26-ago. – 25-set.» y arriba «26 ago – 25 sep»: dos
     maneras de escribir la misma fecha en la misma pantalla. Y el rango va
     SIEMPRE: con inicio el día 1 la etiqueta del ciclo es el nombre del mes y
     la fila decía «septiembre 2026: septiembre 2026». */
  const previewMonth = monthLabelLong(previewKey);
  const preview = `${previewMonth.charAt(0).toUpperCase()}${previewMonth.slice(1)}: del ${dayMonthLabel(previewRange.startDate)} al ${dayMonthLabel(previewRange.endDate)}`;
  /* En el teléfono la lista y el detalle son dos pantallas; con más ancho van
     lado a lado y la lista sola no existe: abre Cuenta. */
  const angosto = useCoincide(NAVEGACION_DE_TELEFONO);
  const enLista = requested === "menu";
  const tab = enLista && !angosto ? "cuenta" : requested;
  const propios = profiles.filter((profile) => !profile.remote).length;
  const tasa = manualFxRate?.rates.USD;
  const details: Record<string, string> = {
    cuenta: PHASE_LABEL[estadoCuenta.phase] ?? "Al día",
    perfiles: propios === 1 ? "1 perfil" : `${propios} perfiles`,
    iphone: "Gastos automáticos",
    moneda: tasa ? `US$ 1 = S/ ${tasa.toFixed(2)}` : "Sin tipo de cambio",
    avisos: DUE_OPTIONS.find((option) => option.value === String(dueReminderDays))?.label ?? "",
    apariencia: THEME_OPTIONS.find(([value]) => value === (theme ?? "auto"))![1],
    "datos-respaldo": respaldo.conCuenta ? resumenDelRespaldo(respaldo) : "Copias y archivos"
  };
  if (enLista && angosto) return <div className="ajustes is-lista"><SettingsIndex details={details} onOpen={onTab} /></div>;
  return (
    <div className="ajustes">
    {!angosto && <SettingsIndex current={tab} details={details} onOpen={onTab} />}
    <section className={`settings-grid ${tab === "datos-respaldo" ? "is-backup" : ""}`.trim()} id="settings-panel" aria-label={settingsLabel(tab)}>
      {tab === "cuenta" && <div className="settings-main"><AccountSettings /></div>}
      {tab === "iphone" && <div className="settings-main"><section className="paper-section route-surface settings-section"><AtajosSettings /></section></div>}
      {tab === "moneda" && <div className="settings-main">
        <MoneySettings document={document} rate={manualFxRate} onRate={setManualFxRate} currencies={currencies} currencyView={currencyView} setCurrencyView={setCurrencyView} />
        <section className="paper-section route-surface settings-section">
          <SectionHeading title="Ciclo mensual" />
          <SettingRow icon={IconPeriod} title="Inicio del ciclo" detail={preview}>
            <div className="setting-period-select">
              <Select
                value={String(startDayOfMonth)}
                onChange={(value) => setStartDayOfMonth(Number(value))}
                ariaLabel="Día de inicio del ciclo mensual"
                options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${index + 1}` }))}
              />
            </div>
          </SettingRow>
          <FreshStartRow doc={document} houseMemberIds={houseMemberIds} currency={document.preferences.preferredCurrency ?? "PEN"} />
        </section>
      </div>}
      {tab === "avisos" && <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading title="Pagos por vencer" />
          <SettingRow icon={IconPeriod} title="Al abrir la app" detail={houseMemberIds ? "Pagos fijos y tu aporte a la casa." : "Pagos fijos, tarjetas y tu aporte a la casa."}>
            <Select value={String(dueReminderDays)} onChange={(value) => setDueReminderDays(Number(value))} ariaLabel="Anticipación del aviso" options={DUE_OPTIONS} />
          </SettingRow>
          {/* También con la app CERRADA: notificaciones de este aparato. Son de la
              persona, así que se ven igual en su perfil y en el de la casa. */}
          <RemindersSetting onChanged={() => window.dispatchEvent(new Event("flowtracker:reminders"))} />
        </section>
      </div>}
      {tab === "apariencia" && <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading title="Tema" />
          <div className="tema-opciones" role="radiogroup" aria-label="Tema">
            {THEME_OPTIONS.map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={(theme ?? "auto") === value} className="tema-opcion" onClick={() => setTheme(value === "auto" ? undefined : value)}>
                <span className={`tema-muestra is-${value}`} aria-hidden="true"><i /><i /></span>
                <span>{label}</span>
              </button>
            ))}
          </div>
          <TransparenciaRow />
        </section>
      </div>}
      {tab === "perfiles" && <div className="settings-main">
        <ProfilesPanel
          profiles={profiles.filter((profile) => !profile.remote)}
          people={profiles.map((profile) => ({ id: profile.id, name: profile.name, remote: profile.remote }))}
          activeProfileId={activeProfileId}
          ownerId={deviceOwnerId(store.getSnapshot().registry)}
          housemates={housemateIds(store.getSnapshot().registry)}
          onSetOwner={(profileId) => store.setDeviceOwner(profileId)}
          joined={estadoCuenta.houses ? new Map(profiles.filter((profile) => profile.kind === "shared" && !profile.sharedFrom)
            .map((profile) => [profile.id, new Set(estadoCuenta.houses!.find((house) => house.owned && house.profileId === profile.id)?.members.map((member) => member.id))])) : undefined}
          onKeepHouse={(profileId) => Boolean(store.keepHouse(profileId))}
          onForgetHouse={(profileId) => store.forgetHouse(profileId)}
          removable={(profileId) => store.canRemoveProfile(profileId)}
          onRemoveProfile={(profileId) => {
            const nombre = store.getSnapshot().registry.profiles.find((profile) => profile.id === profileId)?.name.trim() || "Perfil";
            if (!store.removeBlankProfile(profileId)) return false;
            publishAviso({ message: `${nombre}: perfil eliminado.` });
            return true;
          }}
          onCreate={(name, kind, linkedProfileIds) => store.createProfile(name, kind, linkedProfileIds)?.id ?? null}
          onSwitch={(profileId) => store.switchProfile(profileId)}
          onRename={(profileId, name) => store.upsertProfile({ id: profileId, name })}
          onSetAvatar={(profileId, avatar) => store.setProfileAvatar(profileId, avatar)}
          onInvite={cuentaActiva ? (datos) => account.invite(datos) : undefined}
        />
        <EspaciosCompartidos />
      </div>}
      {tab === "datos-respaldo" && (
        <>
          <EstadoRespaldo hechos={respaldo} />
          <PreviousDays profileId={document.profileId} shared={Boolean(houseMemberIds)} onReturn={onReturnToDay} />
          <DataResilienceWorkspace
            onExport={onExport}
            onExportCsv={onExportCsv}
            onExportEverything={onExportEverything}
            onRestoreEverything={async (file) => setRestoring(await readRestoreRequest(file))}
            previousState={<PreviousStateRows onPick={setRestoring} />}
            onInspectBackup={async (file) => {
              const data = await readBackupFile(file);
              const suyo = data.profileId !== document.profileId ? profiles.find((profile) => profile.id === data.profileId) : undefined;
              if (suyo) throw new Error(`Ese respaldo es de "${suyo.name}". Abre ese perfil y restáuralo ahí.`);
              return { data, movementCount: data.movements.filter((movement) => movement.deletedAt == null).length, detail: <DayReturnToday antes={data} shared={Boolean(houseMemberIds)} /> };
            }}
            onRestore={onRestore}
            onReset={houseMemberIds ? undefined : onReset}
            onAskReset={onAskReset}
            houseName={houseName}
            profileCount={propios}
            movementCount={document.movements.filter((movement) => movement.deletedAt == null).length}
            connections={
              /* Con cuenta, otro aparato se conecta entrando en ella. El código
                 QR y los dos códigos de la casa siguen para quien ya los usa. */
              <section className="paper-section route-surface settings-section otros-aparatos">
                <SectionHeading title="En otro aparato" />
                {cuentaActiva && <SettingRow icon={IconDevice} title="Inicio de sesión" detail={`Abre FlowTracker en el otro aparato e inicia sesión${estadoCuenta.email ? ` con ${estadoCuenta.email}` : ""}.`}>{null}</SettingRow>}
                <ConectarConCodigo cuentaActiva={cuentaActiva}>
                  <PersonalSyncSettings profile={profiles.find((profile) => profile.id === activeProfileId)} document={document} />
                  <HouseholdSyncSettings profile={profiles.find((profile) => profile.id === activeProfileId)} document={document} profiles={profiles} />
                </ConectarConCodigo>
              </section>
            }
          >
            <VoucherPhotos />
          </DataResilienceWorkspace>
          <RestoreReviewSheet request={restoring} onRestore={onRestoreEverything} onClose={() => setRestoring(null)} />
        </>
      )}
    </section>
    </div>
  );
}

const escucharCasa = (listener: () => void) => householdSync.subscribe(() => listener());
const leerCasa = () => householdSync.getSnapshot();

/* Plegado sólo para quien tiene cuenta y nunca conectó nada con un código:
   una conexión en marcha se ve sin tener que abrirla. */
function ConectarConCodigo({ cuentaActiva, children }: { cuentaActiva: boolean; children: ReactNode }) {
  const personal = usePersonalSync();
  const casa = useSyncExternalStore(escucharCasa, leerCasa);
  return (
    <details className="pliegue-ajuste" open={!cuentaActiva || personal.configured || casa.phase !== "disabled"}>
      <summary>Conectar con un código<IconDisclosure aria-hidden="true" /></summary>
      {children}
    </details>
  );
}

/* Empezar de cero (Gonzalo, 2026-12-12: «debe estar en ajustes», «misma
   lógica en ambos tipos de perfiles»). Una sola fila en los dos perfiles: lo
   anterior queda como historial y la app sigue desde un punto de partida. En
   tu perfil, el saldo de cada cuenta y tarjeta según tu banco; en la casa, el
   día del corte (desde ahí nadie le debe nada a nadie) y el saldo real de la
   cuenta común. */
function FreshStartRow({ doc, houseMemberIds, currency }: { doc: ProfileDocument; houseMemberIds?: string[]; currency: string }) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const cut = houseMemberIds ? doc.preferences.householdFreshStartOn : undefined;
  const detail = houseMemberIds
    ? cut
      ? `Desde el ${dateLong(cut)}. El historial se conserva.`
      : "Los saldos entre integrantes vuelven a cero. El historial se conserva."
    : "Usa los saldos de tu banco. El historial se conserva.";
  return (
    <>
      <SettingRow icon={IconPeriod} title="Empezar de cero" detail={detail}>
        {cut
          ? <button type="button" className="button-secondary" onClick={() => setRemoving(true)} aria-haspopup="dialog">Quitar el corte</button>
          : <button type="button" className="button-secondary" onClick={() => setOpen(true)} aria-haspopup="dialog">Empezar</button>}
      </SettingRow>
      {houseMemberIds
        ? <>
            <HouseFreshStartSheet doc={doc} memberIds={houseMemberIds} currency={currency} open={open} onClose={() => setOpen(false)} />
            <HouseFreshStartRemoveSheet doc={doc} memberIds={houseMemberIds} currency={currency} open={removing} onClose={() => setRemoving(false)} />
          </>
        : <RetakeSheet doc={doc} open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

/* Cuánto vidrio en lo que flota (cabecera, pestañas, barra y hojas). Sólo con
   el vidrio puesto: en «actual» no hay transparencias que ajustar. */
function TransparenciaRow() {
  const material = useMaterial();
  const value = useTransparencia();
  if (material === "actual") return null;
  return (
    <SettingRow icon={IconTheme} title="Transparencia" detail="Cabecera, pestañas y barra.">
      <Select value={value} onChange={(next) => setTransparencia(next as Transparencia)} ariaLabel="Transparencia del vidrio"
        options={[{ value: "claro", label: "Claro" }, { value: "tintado", label: "Tintado" }, { value: "solido", label: "Sólido" }]} />
    </SettingRow>
  );
}
