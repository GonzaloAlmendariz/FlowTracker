/* El voucher dentro del diálogo del movimiento: ver, añadir y quitar. En un
 * movimiento nuevo los archivos esperan a que se guarde (todavía no tiene id);
 * en uno existente se guardan al elegirlos. Siempre sólo en este dispositivo. */

import { useEffect, useId, useRef, useState } from "react";
import { addAttachment, attachmentsOf, movementsWithAttachments, onAttachmentsChange, removeAttachment, type Attachment } from "../data/attachments";
import { IconDelete } from "../visual-kit/icons";

export function useAttachedIds(profileId: string): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    let alive = true;
    const load = () => { void movementsWithAttachments(profileId).then((next) => { if (alive) setIds(next); }); };
    load();
    const off = onAttachmentsChange(load);
    return () => { alive = false; off(); };
  }, [profileId]);
  return ids;
}

function Thumb({ name, type, blob, onRemove }: { name: string; type: string; blob: Blob; onRemove: () => void }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return (
    <li className="attachment-thumb">
      <a href={url} target="_blank" rel="noreferrer" aria-label={`Abrir ${name}`}>
        {type.startsWith("image/") && url ? <img src={url} alt="" /> : <span className="attachment-pdf" aria-hidden="true">PDF</span>}
      </a>
      <button type="button" className="row-action danger" aria-label={`Quitar ${name}`} onClick={onRemove}><IconDelete /></button>
    </li>
  );
}

export function AttachmentField({ profileId, movementId, pending, onPendingChange }: {
  profileId: string;
  /** Presente al editar: los archivos se guardan de inmediato. */
  movementId?: string;
  pending: File[];
  onPendingChange: (files: File[]) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Attachment[]>([]);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!movementId) { setSaved([]); return; }
    let alive = true;
    const load = () => { void attachmentsOf(profileId, movementId).then((rows) => { if (alive) setSaved(rows); }); };
    load();
    const off = onAttachmentsChange(load);
    return () => { alive = false; off(); };
  }, [profileId, movementId]);

  const onFiles = async (files: FileList | null) => {
    setError(undefined);
    const list = [...(files ?? [])];
    if (!list.length) return;
    if (!movementId) { onPendingChange([...pending, ...list]); return; }
    for (const file of list) {
      const result = await addAttachment(profileId, movementId, file);
      if (!result.ok) { setError(result.error); break; }
    }
  };

  const count = saved.length + pending.length;
  return (
    <div className="field field-wide attachment-field">
      <span id={`${inputId}-label`}>Voucher <small>(opcional · sólo en este dispositivo)</small></span>
      {count > 0 && (
        <ul className="attachment-list" aria-labelledby={`${inputId}-label`}>
          {saved.map((item) => <Thumb key={item.id} name={item.name} type={item.type} blob={item.blob} onRemove={() => { void removeAttachment(item.id); }} />)}
          {pending.map((file, index) => <Thumb key={`${file.name}-${index}`} name={file.name} type={file.type} blob={file} onRemove={() => onPendingChange(pending.filter((_, i) => i !== index))} />)}
        </ul>
      )}
      {/* Un botón de verdad que abre el selector: el `input` de archivo queda
          fuera del orden de tabulación para no tener dos paradas. */}
      <button type="button" className="button-secondary attachment-add" onClick={() => inputRef.current?.click()}>{count ? "Añadir otro" : "Adjuntar foto o PDF"}</button>
      <input ref={inputRef} id={inputId} className="sr-only" type="file" accept="image/*,application/pdf" multiple tabIndex={-1} aria-hidden="true"
        onChange={(event) => { void onFiles(event.target.files); event.target.value = ""; }} />
      {error && <small className="field-message error" role="alert">{error}</small>}
    </div>
  );
}
