/* Ajustes › Apariencia › Avisos: los mismos avisos, también con la app cerrada,
 * como notificaciones del sistema en ESTE dispositivo.
 * Es por aparato y no por perfil —el permiso de notificaciones es del
 * navegador—, así que vive en el dispositivo y no en el libro. */

import { useState } from "react";
import { remindersEnabled, remindersSupported, setRemindersEnabled } from "../lib/reminders";
import { IconRecurring } from "../visual-kit/icons";
import { SettingRow, Toggle } from "../visual-kit/components";

export function RemindersSetting({ onChanged, disabled = false }: { onChanged?: () => void; disabled?: boolean }) {
  const supported = remindersSupported();
  const [on, setOn] = useState(() => supported && remindersEnabled() && Notification.permission === "granted");
  const [note, setNote] = useState<string>();
  return (
    <SettingRow
      icon={IconRecurring}
      title="También con la app cerrada"
      detail={!supported
        ? "Este navegador no permite notificaciones."
        : disabled ? "Elegiste no avisar de los pagos fijos."
        : note ?? "Notificaciones en este dispositivo: lo fijo y el abono con la anticipación de arriba, la víspera del pago de tarjeta y el día del sueldo. Llegan con la app cerrada en Chrome o Edge con la app instalada."}
    >
      <Toggle
        checked={on && !disabled}
        disabled={!supported || disabled}
        label="Avisar también con la app cerrada"
        onChange={(value) => {
          void setRemindersEnabled(value).then((result) => {
            setOn(value && result.ok);
            setNote(result.ok ? undefined : result.message);
            if (result.ok) onChanged?.();
          });
        }}
      />
    </SettingRow>
  );
}
