/* El voucher dentro del diálogo del movimiento: ver, añadir y quitar. En un
 * movimiento nuevo los archivos esperan a que se guarde (todavía no tiene id);
 * en uno existente se guardan al elegirlos. Quitar uno guardado espera a que se
 * guarde el movimiento; donde no hay qué guardar, se ofrece «Deshacer». Siempre
 * sólo en este dispositivo. */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { addAttachment, esAdjuntable, putAttachments, takeOutAttachments } from "../data/attachments";
import { publishAviso } from "../account/session";
import { IconAdd, IconClose, IconPhoto } from "../visual-kit/icons";
import { nombreDelAparato } from "../account/device";
import { MiniaturaVoucher, useUrlDe } from "./MiniaturaVoucher";
import { VisorVouchers } from "./VisorVouchers";
import { comoVoucher, useVouchersDe, type Voucher } from "./voucherDatos";

function Thumb({ voucher, onOpen, onRemove }: { voucher: Voucher; onOpen: () => void; onRemove: () => void }) {
  const url = useUrlDe(voucher.blob);
  return (
    <li className="attachment-thumb">
      <button type="button" className="attachment-open" aria-haspopup="dialog" aria-label={`Ver ${voucher.name}`} onClick={onOpen}><MiniaturaVoucher type={voucher.type} url={url} datos={voucher.datos} /></button>
      <button type="button" className="attachment-remove" aria-label={`Quitar ${voucher.name}`} onClick={onRemove}><span><IconClose aria-hidden="true" /></span></button>
    </li>
  );
}

const NINGUNO: readonly string[] = [];

const quitarAhora = async (voucher: Voucher) => {
  const rows = await takeOutAttachments([voucher.id]);
  if (rows.length) publishAviso({ message: "Archivo eliminado.", onUndo: () => { void putAttachments(rows); } });
};

export function AttachmentField({ profileId, movementId, pending, onPendingChange, removed = NINGUNO, onRemove, label = "Voucher" }: {
  profileId: string;
  /** Presente al editar: los archivos se guardan de inmediato. */
  movementId?: string;
  pending: File[];
  onPendingChange: (files: File[]) => void;
  /** Los guardados que se quitarán al guardar el formulario. */
  removed?: readonly string[];
  /** Sin ella no hay formulario que guardar: se quita en el momento. */
  onRemove?: (id: string) => void;
  label?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const stored = useVouchersDe(profileId, movementId);
  const saved = useMemo(() => stored.filter((voucher) => !removed.includes(voucher.id)), [stored, removed]);
  const [error, setError] = useState<string>();
  const [viendo, setViendo] = useState<number | null>(null);
  const [encima, setEncima] = useState(false);
  const vouchers = useMemo<Voucher[]>(() => [
    ...saved.map(comoVoucher),
    ...pending.map((file, i) => ({ id: `espera-${i}-${file.name}`, name: file.name, type: file.type, blob: file, datos: { titulo: file.name } }))
  ], [saved, pending]);

  const onFiles = async (files: Iterable<File> | null) => {
    setError(undefined);
    const list = [...(files ?? [])];
    if (!list.length) return;
    if (!movementId) { onPendingChange([...pending, ...list]); return; }
    for (const file of list) {
      const result = await addAttachment(profileId, movementId, file);
      if (!result.ok) { setError(result.error); break; }
    }
  };

  /* Una captura copiada se pega directo en el formulario; el texto sigue
     pegándose en su campo. */
  const alPegar = useRef(onFiles);
  alPegar.current = onFiles;
  useEffect(() => {
    const pegar = (event: ClipboardEvent) => {
      const archivos = [...(event.clipboardData?.files ?? [])].filter((file) => esAdjuntable(file.type));
      if (!archivos.length) return;
      event.preventDefault();
      void alPegar.current(archivos);
    };
    document.addEventListener("paste", pegar);
    return () => document.removeEventListener("paste", pegar);
  }, []);

  const count = vouchers.length;
  return (
    <div className={`field field-wide attachment-field ${encima ? "is-over" : ""}`.trim()}
      onDragOver={(event) => { if ([...event.dataTransfer.types].includes("Files")) { event.preventDefault(); setEncima(true); } }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setEncima(false); }}
      onDrop={(event) => { event.preventDefault(); setEncima(false); void onFiles(event.dataTransfer.files); }}>
      <span id={`${inputId}-label`}>{label} <small>{count ? `solo en ${nombreDelAparato(true)}, sin copia` : `opcional, solo en ${nombreDelAparato(true)}`}</small></span>
      <ul className="attachment-list" aria-labelledby={`${inputId}-label`}>
        {vouchers.map((voucher, i) => <Thumb key={voucher.id} voucher={voucher} onOpen={() => setViendo(i)}
          onRemove={() => { if (i < saved.length) { if (onRemove) onRemove(voucher.id); else void quitarAhora(voucher); } else onPendingChange(pending.filter((_, n) => n !== i - saved.length)); }} />)}
        {/* Un botón de verdad que abre el selector: el `input` de archivo queda
            fuera del orden de tabulación para no tener dos paradas. */}
        <li className={count ? "attachment-more" : "attachment-first"}>
          <button type="button" className="attachment-add" onClick={() => inputRef.current?.click()}>
            {count ? <><IconAdd aria-hidden="true" /><span>Añadir</span></> : (
              <><span className="attachment-add-icon"><IconPhoto aria-hidden="true" /></span><span><strong>Adjuntar foto o PDF</strong><small className="attachment-hint-desk">Arrastra o pega aquí</small></span></>
            )}
          </button>
        </li>
      </ul>
      <input ref={inputRef} id={inputId} className="sr-only" type="file" accept="image/*,application/pdf" multiple tabIndex={-1} aria-hidden="true"
        onChange={(event) => { void onFiles(event.target.files); event.target.value = ""; }} />
      {error && <small className="field-message error" role="alert">{error}</small>}
      <VisorVouchers vouchers={vouchers} abierto={viendo} onClose={() => setViendo(null)} />
    </div>
  );
}
