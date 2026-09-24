/* Ajustes › Teléfono y respaldo › Avisos: encender los avisos en ESTE dispositivo.
 * Es por aparato y no por perfil —el permiso de notificaciones es del
 * navegador—, así que vive en el dispositivo y no en el libro. */

import { useState } from "react";
import { remindersEnabled, remindersSupported, setRemindersEnabled } from "../lib/reminders";
import { IconRecurring } from "../visual-kit/icons";
import { SettingRow, Toggle } from "./ProductPrimitives";

export function RemindersSetting({ onChanged }: { onChanged?: () => void }) {
  const supported = remindersSupported();
  const [on, setOn] = useState(() => supported && remindersEnabled() && Notification.permission === "granted");
  const [note, setNote] = useState<string>();
  return (
    <SettingRow
      icon={IconRecurring}
      title="Avisos en este dispositivo"
      detail={!supported
        ? "Este navegador no permite avisos."
        : note ?? "La víspera de un pago de tarjeta o del abono a la casa, el día de un gasto fijo y el día del sueldo. Con la app instalada en Chrome o Edge llegan aunque esté cerrada; en otros, al abrirla."}
    >
      <Toggle
        checked={on}
        disabled={!supported}
        label="Activar avisos en este dispositivo"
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
