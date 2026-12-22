/* Movido desde App.tsx (antes vivía dentro del mismo archivo, que llegó a
   1 460 líneas). Sin cambios de comportamiento. */
import { LockSetting } from "../components/PasskeyLock";
import { useEffect, useRef, useSyncExternalStore, useState } from "react";
import { IconBalance, IconTheme, IconPeriod, IconRecurring } from "../visual-kit/icons";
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
import { tabsForRoute } from "../navigation";
import { account } from "../account/controller";
import { PersonalSyncSettings } from "../sync/personal/surfaces";
import { HouseholdSyncSettings } from "../sync/household/surfaces";
import { AccountSettings } from "../account/surfaces";
import { DayReturn } from "../account/DayReturn";
import { PreviousDays } from "../account/PreviousDays";
import { VoucherPhotos } from "../components/VoucherPhotos";
import { readBackupFile } from "./appShared";
import { HouseFreshStartSheet } from "../components/HouseholdAgreements";
import { RetakeSheet } from "../components/RetakeSheet";

function ExchangeRateRow({ rate, onChange }: { rate?: ManualFxRate; onChange: (rate: ManualFxRate | undefined) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(rate?.rates.USD != null ? String(rate.rates.USD) : "");
  const [asOf, setAsOf] = useState(rate?.asOf ?? todayISO());
  const [error, setError] = useState<string | undefined>(undefined);

  const save = () => {
    const parsed = Number(value.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Ingresa un tipo de cambio mayor que cero, por ejemplo 3.75.");
      return;
    }
    onChange({ base: "PEN", rates: { USD: parsed }, asOf });
    setError(undefined);
    setEditing(false);
  };

  /* La tasa se escribía interpolando el número crudo y la fecha en ISO:
     «1 USD = S/ 3.5 · declarado el 2026-09-20». Dos fugas en una línea. El
     precio lleva al menos dos decimales, como todo importe de la app, y
     hasta cuatro, que es como se cotiza una tasa; la fecha se dice en el
     mismo idioma que el resto. */
  const tasa = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const detail = rate?.rates.USD != null
    ? `1 USD = S/ ${tasa.format(rate.rates.USD)} · declarado el ${dateLong(rate.asOf)}`
    : "Sin definir: los totales en dólares no se convierten";

  return (
    <>
      <SettingRow icon={IconBalance} title="Tipo de cambio manual" detail={detail}>
        <button className="button-secondary" type="button" onClick={() => setEditing(true)} aria-haspopup="dialog">
          {rate ? "Cambiar" : "Definir"}
        </button>
      </SettingRow>
      <DetailSheet open={editing} title="Tipo de cambio" onClose={() => setEditing(false)}>
        <form
          className="inline-category-form panel-form fx-form"
          onSubmit={(event) => { event.preventDefault(); save(); }}
        >
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>1 USD equivale a</span>
            <span className="input-affix">
              <b>S/</b>
              <input
                inputMode="decimal"
                value={value}
                onChange={(event) => { setValue(event.target.value); setError(undefined); }}
                placeholder="3.75"
                aria-label="Soles por cada dólar"
                aria-invalid={Boolean(error)}
              />
            </span>
            <FieldError id="fx-rate-error">{error}</FieldError>
          </label>
          <div className="field">
            <span>Vigente desde</span>
            <DateField value={asOf} onChange={setAsOf} ariaLabel="Fecha del tipo de cambio" />
          </div>
          <button className="button-primary" type="submit">Guardar tipo de cambio</button>
          {rate && (
            <button
              className="button-secondary"
              type="button"
              onClick={() => { onChange(undefined); setValue(""); setEditing(false); }}
            >Quitar</button>
          )}
        </form>
      </DetailSheet>
    </>
  );
}

/* Ajustes › Moneda (Gonzalo, 2026-09-26): «me preocupa que los gastos en
   dólares no estén incluidos en el resto de mis gastos». El tipo de cambio
   vivía en Perfiles, tres pantallas abajo, y sumar los dólares era otro
   selector. Aquí van juntos: la tasa grande, con − / + de un céntimo y su
   fecha, y un interruptor para leer todo en soles. */
function MoneySettings({ document: doc, rate, onRate, combined, onCombined }: { document: ProfileDocument; rate?: ManualFxRate; onRate: (rate: ManualFxRate) => void; combined: boolean; onCombined: (on: boolean) => void }) {
  const current = rate?.rates.USD;
  const [draft, setDraft] = useState<number | undefined>(current);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState(current != null ? current.toFixed(2) : "");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { setDraft(current); }, [current]);
  const commit = (next: number) => {
    const rounded = Math.round(next * 10000) / 10000;
    if (!(rounded > 0)) return;
    setDraft(rounded);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onRate({ base: "PEN", rates: { USD: rounded }, asOf: todayISO() }), 500);
  };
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
    ...usdRecent.map((m) => ({ key: m.id, label: `${labelOf(m)} · ${dayMonthLabel(m.date)}`, amountMinor: m.amountMinor })),
    ...usdRules.map((rule) => ({ key: rule.id, label: `${rule.label} · fijo${rule.cardId ? ` en ${doc.creditCards.find((card) => card.id === rule.cardId)?.name ?? "tarjeta"}` : ""}`, amountMinor: rule.amountMinor }))
  ];
  const tasa = (value: number) => new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
  return (
    <section className="paper-section route-surface settings-section money-settings">
      <SectionHeading eyebrow="MONEDA" title="Tipo de cambio" />
      <div className="fx-dial">
        <button type="button" className="plan-step" aria-label="Bajar un céntimo" disabled={draft == null} onClick={() => draft != null && commit(draft - 0.01)}>−</button>
        <button type="button" className="fx-dial-value" onClick={() => { setText(draft != null ? draft.toFixed(2) : ""); setTyping(true); }} aria-haspopup="dialog"
          aria-label={draft != null ? `1 dólar equivale a ${tasa(draft)} soles. Escribir el tipo de cambio` : "Definir el tipo de cambio"}>
          <small>US$ 1 =</small><strong>{draft != null ? `S/ ${tasa(draft)}` : "Definir"}</strong>
        </button>
        <button type="button" className="plan-step" aria-label="Subir un céntimo" disabled={draft == null} onClick={() => draft != null && commit(draft + 0.01)}>+</button>
      </div>
      <p className="fx-dial-date">{rate ? `Actualizado el ${dateLong(rate.asOf)}` : "Sin tipo de cambio: los dólares se leen aparte."}</p>
      <SettingRow icon={IconBalance} title="Sumar los dólares a tus cifras en soles" detail={combined ? "Inicio, Plan y Análisis leen todo en soles, con esta tasa." : "Los dólares se muestran aparte."}>
        <Toggle checked={combined} onChange={onCombined} label="Sumar los dólares a tus cifras en soles" disabled={draft == null} />
      </SettingRow>
      {draft != null && (
        <>
        <p className="fx-examples-title">{examples.length ? "Tus gastos en dólares, con esta tasa" : "Aún no tienes gastos en dólares. Con esta tasa:"}</p>
        <ul className="fx-examples" aria-label={examples.length ? "Tus gastos en dólares con esta tasa" : "Ejemplo con esta tasa"}>
          {examples.length
            ? examples.map((item) => <li key={item.key}><span>{item.label}</span><strong>US$ {(item.amountMinor / 100).toFixed(2)} ≈ S/ {tasa(Math.round(item.amountMinor * draft) / 100)}</strong></li>)
            : <li><span>Por ejemplo</span><strong>US$ 10.00 ≈ S/ {tasa(Math.round(1000 * draft) / 100)}</strong></li>}
        </ul>
        </>
      )}
      <DetailSheet open={typing} title="Tipo de cambio" onClose={() => setTyping(false)}>
        <form className="panel-form house-detail" onSubmit={(event) => { event.preventDefault(); const parsed = Number(text.replace(",", ".")); if (parsed > 0) { commit(parsed); setTyping(false); } }}>
          <label className="field"><span>1 dólar equivale a</span>
            <span className="input-affix"><b>S/</b><input autoFocus inputMode="decimal" value={text} onChange={(event) => setText(event.target.value)} placeholder="3.75" /></span>
          </label>
          <button className="button-primary" type="submit">Guardar</button>
        </form>
      </DetailSheet>
    </section>
  );
}

export function SettingsView({ tab, document, theme, startDayOfMonth, manualFxRate, setManualFxRate, currencies, currencyView, setCurrencyView, canCombine, setTheme, dueReminderDays, setDueReminderDays, setStartDayOfMonth, onExport, onExportEverything, onRestoreEverything, onRestore, onReturnToDay, onReset, profiles, activeProfileId, houseMemberIds }: { tab: string; document: ProfileDocument; theme: "light" | "dark"; startDayOfMonth: number; manualFxRate?: ManualFxRate; setManualFxRate: (rate: ManualFxRate | undefined) => void; currencies: string[]; currencyView: string; setCurrencyView: (value: string) => void; canCombine: boolean; setTheme: (value: "light" | "dark") => void; dueReminderDays: number; setDueReminderDays: (value: number) => void; setStartDayOfMonth: (value: number) => void; onExport: () => void; onExportEverything: () => void; onRestoreEverything: (file: File) => void; onRestore: (data: ProfileDocument) => boolean; onReturnToDay: (data: ProfileDocument, message: string) => boolean; onReset: () => boolean; profiles: Profile[]; activeProfileId: string; houseMemberIds?: string[] }) {
  /* Con cuenta hay dónde alojar un espacio compartido; sin ella, invitar no
     tendría a qué apuntar, así que el botón ni siquiera aparece. */
  const estadoCuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const cuentaActiva = estadoCuenta.phase !== "anonymous";
  const previewKey = financialMonthKeyOf(todayISO(), startDayOfMonth);
  const previewRange = financialMonthRange(previewKey, startDayOfMonth);
  /* El mismo rango que dibuja el selector de mes, con el mismo formato. Aquí
     salía «septiembre 2026: 26-ago. – 25-set.» y arriba «26 ago – 25 sep»: dos
     maneras de escribir la misma fecha en la misma pantalla. Y el rango va
     SIEMPRE: con inicio el día 1 la etiqueta del ciclo es el nombre del mes y
     la fila decía «septiembre 2026: septiembre 2026». */
  const preview = `${monthLabelLong(previewKey)}: ${dayMonthLabel(previewRange.startDate)} – ${dayMonthLabel(previewRange.endDate)}`;
  return (
    <div className={`settings-grid ${tab === "datos-respaldo" ? "is-backup" : ""}`.trim()} id="settings-panel" role="tabpanel" aria-label={`${tabsForRoute("settings").find((item) => item.id === tab)?.label ?? "Apariencia"} de Ajustes`}>
      {tab === "cuenta" && <div className="settings-main"><AccountSettings /></div>}
      {tab === "moneda" && <div className="settings-main">
        <MoneySettings document={document} rate={manualFxRate} onRate={setManualFxRate} combined={currencyView === "__combined__"}
          onCombined={(on) => setCurrencyView(on ? "__combined__" : (manualFxRate?.base ?? "PEN"))} />
      </div>}
      {tab === "apariencia" && <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="APARIENCIA" title="Tema" />
          <SettingRow icon={IconTheme} title="Tema oscuro" detail="Cambia entre claro y oscuro"><Toggle checked={theme === "dark"} onChange={(v) => setTheme(v ? "dark" : "light")} label="Activar tema oscuro" /></SettingRow>
          <TransparenciaRow />
        </section>
        {/* «Animaciones» y «Vista compacta» salieron (Gonzalo, 2026-09-25): el
            movimiento sigue a la opción de «reducir movimiento» del teléfono.
            En su lugar, algo que sí sirve a diario: cuándo avisar de lo fijo. */}
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="AVISOS" title="Pagos fijos" />
          <SettingRow icon={IconRecurring} title="Avisarme de un pago fijo" detail="Al abrir la app, si un gasto fijo o tu abono a la casa vence pronto o quedó sin registrar">
            <Select value={String(dueReminderDays)} onChange={(value) => setDueReminderDays(Number(value))} ariaLabel="Cuándo avisar de un pago fijo"
              options={[{ value: "0", label: "El mismo día" }, { value: "1", label: "1 día antes" }, { value: "3", label: "3 días antes" }, { value: "7", label: "1 semana antes" }, { value: "-1", label: "No avisar" }]} />
          </SettingRow>
          {/* Lo mismo, también con la app CERRADA: notificaciones del sistema
              en este aparato (el permiso es del navegador, no del perfil).
              Sólo en un libro personal: la casa no cobra sueldo ni tiene tarjetas. */}
          {profiles.find((profile) => profile.id === activeProfileId)?.kind !== "shared" && (
            <RemindersSetting disabled={dueReminderDays < 0} onChanged={() => window.dispatchEvent(new Event("flowtracker:reminders"))} />
          )}
        </section>
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="ESTE APARATO" title="Cerrojo" />
          <LockSetting />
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
          onCreate={(name, kind, linkedProfileIds) => Boolean(store.createProfile(name, kind, linkedProfileIds))}
          onSwitch={(profileId) => store.switchProfile(profileId)}
          onRename={(profileId, name) => store.upsertProfile({ id: profileId, name })}
          onSetAvatar={(profileId, avatar) => store.setProfileAvatar(profileId, avatar)}
          onInvite={cuentaActiva ? (datos) => account.invite(datos) : undefined}
        />
        <section className="paper-section route-surface settings-section profile-rules">
          <SectionHeading eyebrow="PERFIL ABIERTO" title={`Reglas de ${profiles.find((profile) => profile.id === activeProfileId)?.name ?? "este perfil"}`} />
          <SettingRow icon={IconBalance} title="Moneda" detail="Sol peruano"><span className="setting-value">PEN</span></SettingRow>
          <ExchangeRateRow rate={manualFxRate} onChange={setManualFxRate} />
          {currencies.length > 1 && (
            <SettingRow
              icon={IconBalance}
              title="Cómo ver tus montos"
              detail={currencyView === "__combined__"
                ? `Todo convertido a ${manualFxRate?.base ?? "PEN"} con tu tipo de cambio`
                : `Solo los movimientos en ${currencyView}; las otras monedas se leen aparte`}
            >
              <div className="setting-period-select">
                <Select
                  value={currencyView}
                  onChange={setCurrencyView}
                  ariaLabel="Cómo ver tus montos"
                  options={[
                    ...(canCombine ? [{ value: "__combined__", label: `Todo en ${manualFxRate?.base ?? "PEN"}` }] : []),
                    ...currencies.map((code) => ({ value: code, label: `Solo ${code}` }))
                  ]}
                />
              </div>
            </SettingRow>
          )}
          <SettingRow icon={IconPeriod} title="Inicio del ciclo mensual" detail={preview}>
            <div className="setting-period-select">
              <Select
                value={String(startDayOfMonth)}
                onChange={(value) => setStartDayOfMonth(Number(value))}
                ariaLabel="Día de inicio del ciclo mensual"
                options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${String(index + 1).padStart(2, "0")}` }))}
              />
            </div>
          </SettingRow>
          <FreshStartRow doc={document} houseMemberIds={houseMemberIds} currency={document.preferences.preferredCurrency ?? "PEN"} />
        </section>
      </div>}
      {tab === "datos-respaldo" && (
        <>
          <PreviousDays profileId={document.profileId} shared={Boolean(houseMemberIds)} onReturn={onReturnToDay} />
          <DataResilienceWorkspace
            onExport={onExport}
            onExportEverything={onExportEverything}
            onRestoreEverything={onRestoreEverything}
            onInspectBackup={async (file) => {
              const data = await readBackupFile(file);
              return { data, movementCount: data.movements.filter((movement) => movement.deletedAt == null).length, detail: <DayReturn ahora={store.getSnapshot().document} antes={data} shared={Boolean(houseMemberIds)} /> };
            }}
            onRestore={onRestore}
            onReset={onReset}
            profileCount={profiles.length}
            movementCount={document.movements.filter((movement) => movement.deletedAt == null).length}
            connections={<>
              <PersonalSyncSettings profile={profiles.find((profile) => profile.id === activeProfileId)} document={document} />
              {/* Debajo de la personal y sólo con la casa activa: son dos espacios
                  con dos claves distintas, y verlos juntos es lo que deja clara la
                  diferencia entre conectar TU teléfono y compartir el libro. */}
              <HouseholdSyncSettings profile={profiles.find((profile) => profile.id === activeProfileId)} document={document} profiles={profiles} />
            </>}
          >
            <VoucherPhotos />
          </DataResilienceWorkspace>
        </>
      )}
    </div>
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
  const cut = houseMemberIds ? doc.preferences.householdFreshStartOn : undefined;
  const detail = houseMemberIds
    ? cut
      ? `Cuentas limpias desde el ${dateLong(cut)}. Lo anterior queda como historial y no cuenta en lo que se deben.`
      : "Elige un día: desde ahí nadie le debe nada a nadie. Lo anterior queda como historial."
    : "Escribe lo que muestra tu banco en cada cuenta y tarjeta. La app sigue desde ahí y lo anterior queda como historial.";
  return (
    <>
      <SettingRow icon={IconPeriod} title="Empezar de cero" detail={detail}>
        {cut
          ? <button type="button" className="button-secondary" onClick={() => store.setHouseholdFreshStart({})}>Quitar el corte</button>
          : <button type="button" className="button-secondary" onClick={() => setOpen(true)} aria-haspopup="dialog">Empezar de cero</button>}
      </SettingRow>
      {houseMemberIds
        ? <HouseFreshStartSheet doc={doc} memberIds={houseMemberIds} currency={currency} open={open} onClose={() => setOpen(false)} />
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
    <SettingRow icon={IconTheme} title="Transparencia" detail="Cuánto se ve lo de abajo a través de la cabecera, las pestañas y la barra">
      <Select value={value} onChange={(next) => setTransparencia(next as Transparencia)} ariaLabel="Transparencia del vidrio"
        options={[{ value: "claro", label: "Claro" }, { value: "tintado", label: "Tintado" }, { value: "solido", label: "Sólido" }]} />
    </SettingRow>
  );
}
