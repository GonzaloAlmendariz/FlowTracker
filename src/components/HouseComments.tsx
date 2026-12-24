/* Comentarios en los gastos de la casa (Gonzalo, 2026-12-12). Viven en el
 * libro compartido: cada uno lleva quién lo escribió y cuándo, y sólo su autor
 * lo cambia o lo borra. Lo que ya se leyó es de cada aparato (lib/commentsSeen). */
import { useEffect, useMemo, useState } from "react";
import type { MovementComment } from "../data/model";
import { MOVEMENT_COMMENT_MAX } from "../data/model";
import { deviceOwnerId } from "../data/ownership";
import { dayMonthLabel } from "../data/format";
import { APP_TIME_ZONE, peruDateOf, todayISO } from "../data/dates";
import { motivoDelRechazo, store, useStore } from "../state/useStore";
import { hasUnseen, markCommentsSeen, useCommentsSeen } from "../lib/commentsSeen";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";

export interface HouseComments {
  houseId: string;
  me: string | undefined;
  /** Los comentarios vivos de cada gasto, del más antiguo al más nuevo. */
  of: (movementId: string) => MovementComment[];
  unseen: (movementId: string) => boolean;
  nameOf: (profileId: string) => string;
}

/** Los comentarios del libro abierto, o nada si no es el libro de una casa. */
export function useHouseComments(): HouseComments | null {
  const { registry, document: doc } = useStore();
  const seen = useCommentsSeen();
  return useMemo(() => {
    const house = registry.profiles.find((profile) => profile.id === doc.profileId);
    if (house?.kind !== "shared") return null;
    const byMovement = new Map<string, MovementComment[]>();
    for (const comment of doc.movementComments ?? []) {
      if (comment.deletedAt != null) continue;
      const list = byMovement.get(comment.movementId) ?? [];
      list.push(comment);
      byMovement.set(comment.movementId, list);
    }
    for (const list of byMovement.values()) list.sort((a, b) => a.createdAt - b.createdAt);
    const me = deviceOwnerId(registry);
    const names = new Map(registry.profiles.map((profile) => [profile.id, profile.name]));
    return {
      houseId: house.id,
      me,
      of: (movementId) => byMovement.get(movementId) ?? [],
      unseen: (movementId) => hasUnseen(byMovement.get(movementId) ?? [], me, seen[house.id]?.[movementId]),
      nameOf: (profileId) => names.get(profileId) ?? "Alguien de la casa"
    };
  }, [registry, doc, seen]);
}

export const commentCountLabel = (count: number) => (count === 1 ? "1 comentario" : `${count} comentarios`);

const hora = new Intl.DateTimeFormat("es-PE", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false });
const whenLabel = (t: number): string => {
  const day = peruDateOf(t);
  return `${day === todayISO() ? "hoy" : dayMonthLabel(day)}, ${hora.format(new Date(t))}`;
};

/** El hilo de un gasto: lo escrito, y el campo para escribir. */
export function CommentThread({ movementId, comments }: { movementId: string; comments: HouseComments }) {
  const list = comments.of(movementId);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const latest = list.reduce((max, comment) => Math.max(max, comment.updatedAt), 0);

  /* Abrir el gasto es leer lo que tiene; y lo que llega mientras está abierto
     también se da por visto. */
  useEffect(() => {
    if (latest > 0) markCommentsSeen(comments.houseId, movementId, latest);
  }, [comments.houseId, movementId, latest]);

  const send = () => {
    if (store.addMovementComment(movementId, draft)) setDraft("");
  };
  const saveEdit = (id: string) => {
    if (store.editMovementComment(id, editText)) setEditingId(null);
  };

  return (
    <section className="house-comments" aria-label="Comentarios">
      <h3 className="house-comments-title">Comentarios</h3>
      {list.length === 0
        ? <p className="house-comments-empty">Sin comentarios</p>
        : (
          <ol className="house-comments-list">
            {list.map((comment) => {
              const mine = comment.authorProfileId === comments.me;
              return (
                <li key={comment.id} className={`house-comment ${mine ? "is-mine" : ""}`.trim()}>
                  <p className="house-comment-head">
                    <strong>{comments.nameOf(comment.authorProfileId)}</strong>
                    <span>{whenLabel(comment.createdAt)}{comment.editedAt ? " (editado)" : ""}</span>
                  </p>
                  {editingId === comment.id
                    ? (
                      <form className="house-comment-edit" onSubmit={(event) => { event.preventDefault(); saveEdit(comment.id); }}>
                        <label className="sr-only" htmlFor={`edit-${comment.id}`}>Cambiar comentario</label>
                        <textarea id={`edit-${comment.id}`} value={editText} maxLength={MOVEMENT_COMMENT_MAX} rows={3} autoFocus onChange={(event) => setEditText(event.target.value)} />
                        <div className="house-comment-actions">
                          <button type="submit" className="button-primary" disabled={!editText.trim()}>Guardar</button>
                          <button type="button" className="button-secondary" onClick={() => setEditingId(null)}>Cancelar</button>
                        </div>
                      </form>
                    )
                    : <p className="house-comment-text">{comment.text}</p>}
                  {mine && editingId !== comment.id && (deletingId === comment.id
                    ? <InlineDeleteConfirmation ariaLabel="Confirmar eliminación del comentario" title="¿Eliminar este comentario?"
                        detail="Se elimina también en el teléfono de la otra persona." confirmLabel="Eliminar"
                        onCancel={() => setDeletingId(null)} onConfirm={() => { if (store.removeMovementComment(comment.id)) setDeletingId(null); else return motivoDelRechazo("No se pudo eliminar el comentario."); }} />
                    : (
                      <div className="house-comment-tools">
                        <button type="button" className="button-secondary" onClick={() => { setDeletingId(null); setEditText(comment.text); setEditingId(comment.id); }}>Editar</button>
                        <button type="button" className="button-secondary" onClick={() => setDeletingId(comment.id)}>Eliminar</button>
                      </div>
                    ))}
                </li>
              );
            })}
          </ol>
        )}
      {comments.me
        ? (
          <form className="house-comment-new" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <label htmlFor={`comment-${movementId}`}>Escribe un comentario</label>
            <textarea id={`comment-${movementId}`} value={draft} maxLength={MOVEMENT_COMMENT_MAX} rows={2}
              placeholder="Ej. cena del sábado"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); } }} />
            <button type="submit" className="button-primary" disabled={!draft.trim()}>Comentar</button>
          </form>
        )
        : <p className="house-comments-empty">Para comentar, elige cuál es tu perfil en Ajustes › Perfiles.</p>}
    </section>
  );
}
