/* Ajustes › Avisos: los avisos con la app cerrada, como notificaciones de ESTE
 * aparato. El permiso es del navegador, así que vive en el aparato y no en el
 * libro. Con cuenta los manda el servidor (ADR-0015); sin ella, sólo Chrome y
 * Edge con la app instalada. */

import { useState, useSyncExternalStore } from "react";
import { avisosPorServidor, cambiarAvisos, pushDisponible } from "../account/avisos";
import { account } from "../account/controller";
import { abiertaComoApp, nombreDelAparato } from "../account/device";
import { deviceOwnerId } from "../data/ownership";
import { remindersEnabled, remindersSupported } from "../lib/reminders";
import { store, useStore } from "../state/useStore";
import { IconRecurring } from "../visual-kit/icons";
import { SettingRow, Toggle } from "../visual-kit/components";

export function RemindersSetting({ onChanged }: { onChanged?: () => void }) {
  const { registry, document: doc } = useStore();
  useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const conCuenta = account.hasSession();
  const iphone = nombreDelAparato() !== "aparato";
  const porServidor = pushDisponible() && conCuenta;
  const supported = porServidor || (remindersSupported() && !iphone);
  /* La anticipación es de la persona, también con la casa abierta. */
  const persona = deviceOwnerId(registry);
  const libro = persona && persona !== doc.profileId ? store.documentOf(persona) : doc;
  const sinPagos = (libro?.preferences.dueReminderDays ?? 3) < 0;
  const disabled = !supported || (sinPagos && !porServidor);
  const [on, setOn] = useState(() => avisosPorServidor() || (remindersSupported() && remindersEnabled() && Notification.permission === "granted"));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const detail = !supported
    ? iphone && !abiertaComoApp() ? `Disponible con FlowTracker en la pantalla de inicio del ${nombreDelAparato()}.`
      : iphone && !conCuenta ? "Requiere una cuenta."
      : "Este navegador no permite notificaciones."
    : note ? note
    : porServidor ? sinPagos ? "Devoluciones por aceptar, sin montos." : "Pagos por vencer a las 9:00\u00a0a.\u00a0m. y devoluciones por aceptar. Sin montos."
    : sinPagos ? "Los avisos de pagos fijos están desactivados." : "Notificaciones de este aparato, en Chrome o Edge con la app instalada.";
  return (
    <SettingRow icon={IconRecurring} title="Con la app cerrada" detail={detail}>
      <Toggle
        checked={on && !disabled}
        disabled={disabled || busy}
        label="Avisar también con la app cerrada"
        onChange={(value) => {
          setBusy(true);
          setNote(undefined);
          void cambiarAvisos(value).then((result) => {
            setOn(value && result.ok);
            setNote(result.ok ? undefined : result.message);
            if (result.ok) onChanged?.();
          }).finally(() => setBusy(false));
        }}
      />
    </SettingRow>
  );
}
