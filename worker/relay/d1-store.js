import { PART_CHARS, cortesDeCopias, diaDe, inicioDelDia, trocear } from "./documents.js";
import { classifyAgainstDeviceHead } from "./rules.js";
import { CAPTURE_RETENTION_DAYS } from "./capture.js";

const workspaceRow = (row) => row ? {
  workspaceId: row.workspace_id,
  readTokenHash: row.read_token_hash,
  writeTokenHash: row.write_token_hash,
  adminTokenHash: row.admin_token_hash,
  capabilityEpoch: row.capability_epoch,
  currentKeyVersion: row.current_key_version
} : null;

const eventFromRow = (row) => ({
  relaySequence: row.relay_sequence,
  eventId: row.event_id,
  deviceId: row.device_id,
  stamp: { wallTime: row.wall_time, counter: row.clock_counter, deviceId: row.device_id },
  deviceSequence: row.device_sequence,
  ...(row.previous_device_event_id ? { previousDeviceEventId: row.previous_device_event_id } : {}),
  keyVersion: row.key_version,
  ciphertext: row.ciphertext,
  contentHash: row.content_hash,
  signature: row.signature,
  receivedAt: row.received_at
});

export class D1RelayStore {
  constructor(db) {
    this.db = db;
  }

  async createWorkspace(record) {
    try {
      await this.db.prepare(`INSERT INTO sync_workspaces
        (workspace_id, read_token_hash, write_token_hash, admin_token_hash, capability_epoch, current_key_version, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?)`)
        .bind(record.workspaceId, record.readTokenHash, record.writeTokenHash, record.adminTokenHash, record.currentKeyVersion, record.createdAt, record.createdAt)
        .run();
      return true;
    } catch (error) {
      if (String(error?.message ?? error).toLowerCase().includes("unique")) return false;
      throw error;
    }
  }

  async workspace(workspaceId) {
    return workspaceRow(await this.db.prepare("SELECT * FROM sync_workspaces WHERE workspace_id = ?").bind(workspaceId).first());
  }

  async pushEvents(workspaceId, events, receivedAt) {
    const workspace = await this.workspace(workspaceId);
    const accepted = [];
    const duplicates = [];
    const rejected = [];
    const ordered = [...events].sort((a, b) => a.deviceId.localeCompare(b.deviceId) || a.deviceSequence - b.deviceSequence);

    for (const event of ordered) {
      // La cabeza se lee ANTES que las filas del evento: las tres lecturas no son una
      // foto, y el lote de abajo escribe evento y cabeza juntos. Leída después, una
      // cabeza ya avanzada por otra subida junto a una fila de secuencia leída antes
      // de esa subida clasificaba la bifurcación como «sequence-gap» —que el cliente
      // reintenta— en vez de «device-sequence-fork» (X4).
      const headRow = await this.db.prepare(
        "SELECT device_sequence, event_id FROM sync_device_heads WHERE workspace_id = ? AND device_id = ?"
      ).bind(workspaceId, event.deviceId).first();
      const existingEventRow = await this.db.prepare(
        "SELECT event_id, content_hash FROM sync_events WHERE workspace_id = ? AND event_id = ?"
      ).bind(workspaceId, event.eventId).first();
      const existingSequenceRow = await this.db.prepare(
        "SELECT event_id, content_hash FROM sync_events WHERE workspace_id = ? AND device_id = ? AND device_sequence = ?"
      ).bind(workspaceId, event.deviceId, event.deviceSequence).first();
      const result = classifyAgainstDeviceHead(
        event,
        workspace,
        existingEventRow && { eventId: existingEventRow.event_id, contentHash: existingEventRow.content_hash },
        existingSequenceRow && { eventId: existingSequenceRow.event_id, contentHash: existingSequenceRow.content_hash },
        headRow && { deviceSequence: headRow.device_sequence, eventId: headRow.event_id }
      );
      if (result === "duplicate") {
        duplicates.push(event.eventId);
        continue;
      }
      if (result !== "accept") {
        rejected.push({ eventId: event.eventId, code: result });
        continue;
      }

      try {
        await this.db.batch([
          this.db.prepare(`INSERT INTO sync_events
            (workspace_id, event_id, device_id, wall_time, clock_counter, device_sequence,
             previous_device_event_id, key_version, ciphertext, content_hash, signature, received_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(workspaceId, event.eventId, event.deviceId, event.stamp.wallTime, event.stamp.counter,
              event.deviceSequence, event.previousDeviceEventId ?? null, event.keyVersion,
              event.ciphertext, event.contentHash, event.signature, receivedAt),
          this.db.prepare(`INSERT INTO sync_device_heads
            (workspace_id, device_id, device_sequence, event_id, updated_at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(workspace_id, device_id) DO UPDATE SET
              device_sequence = excluded.device_sequence,
              event_id = excluded.event_id,
              updated_at = excluded.updated_at`)
            .bind(workspaceId, event.deviceId, event.deviceSequence, event.eventId, receivedAt)
        ]);
        accepted.push(event.eventId);
      } catch (error) {
        // A concurrent request may have won after the reads above. Reclassify rather than
        // returning a false 500 or accepting a device-sequence fork.
        const winner = await this.db.prepare(
          "SELECT event_id, content_hash FROM sync_events WHERE workspace_id = ? AND device_id = ? AND device_sequence = ?"
        ).bind(workspaceId, event.deviceId, event.deviceSequence).first();
        if (winner?.event_id === event.eventId && winner?.content_hash === event.contentHash) {
          duplicates.push(event.eventId);
        } else if (winner) {
          rejected.push({ eventId: event.eventId, code: "device-sequence-fork" });
        } else {
          // No concurrent winner exists: propagate a genuine storage failure so the
          // client retries it instead of treating it as a malicious history fork.
          throw error;
        }
      }
    }
    return { accepted, duplicates, rejected };
  }

  async pullEvents(workspaceId, after, limit) {
    const result = await this.db.prepare(`SELECT * FROM sync_events
      WHERE workspace_id = ? AND relay_sequence > ? ORDER BY relay_sequence ASC LIMIT ?`)
      .bind(workspaceId, after, limit + 1).all();
    const rows = result.results ?? [];
    const selected = rows.slice(0, limit).map(eventFromRow);
    return {
      events: selected,
      nextCursor: selected.at(-1)?.relaySequence ?? after,
      hasMore: rows.length > limit
    };
  }

  async acknowledge(workspaceId, deviceId, cursor, updatedAt) {
    await this.db.prepare(`INSERT INTO sync_acks (workspace_id, device_id, cursor, updated_at)
      VALUES (?, ?, ?, ?) ON CONFLICT(workspace_id, device_id) DO UPDATE SET
      cursor = MAX(sync_acks.cursor, excluded.cursor), updated_at = excluded.updated_at`)
      .bind(workspaceId, deviceId, cursor, updatedAt).run();
  }

  async rotateCapabilities(workspaceId, expectedEpoch, next) {
    const result = await this.db.prepare(`UPDATE sync_workspaces SET
      read_token_hash = ?, write_token_hash = ?, admin_token_hash = ?,
      capability_epoch = capability_epoch + 1, current_key_version = ?, updated_at = ?
      WHERE workspace_id = ? AND capability_epoch = ? AND current_key_version <= ?`)
      .bind(next.readTokenHash, next.writeTokenHash, next.adminTokenHash, next.currentKeyVersion,
        next.updatedAt, workspaceId, expectedEpoch, next.currentKeyVersion).run();
    return result.meta?.changes === 1 ? expectedEpoch + 1 : null;
  }

  /* Y6: un sobre por espacio; volver a depositar lo reemplaza. */
  async putRecoveryVault(workspaceId, lookupId, vault, now) {
    await this.db.batch([
      this.db.prepare("DELETE FROM recovery_vaults WHERE workspace_id = ? OR lookup_id = ?").bind(workspaceId, lookupId),
      this.db.prepare("INSERT INTO recovery_vaults (workspace_id, lookup_id, vault, updated_at) VALUES (?, ?, ?, ?)").bind(workspaceId, lookupId, vault, now)
    ]);
  }

  async recoveryVault(lookupId) {
    const row = await this.db.prepare("SELECT workspace_id, vault FROM recovery_vaults WHERE lookup_id = ?").bind(lookupId).first();
    return row ? { workspaceId: row.workspace_id, vault: row.vault } : null;
  }

  async deleteWorkspace(workspaceId) {
    await this.db.batch([
      this.db.prepare("DELETE FROM recovery_vaults WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_acks WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_device_heads WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_events WHERE workspace_id = ?").bind(workspaceId),
      this.db.prepare("DELETE FROM sync_workspaces WHERE workspace_id = ?").bind(workspaceId)
    ]);
  }
}

/* Cuentas (ADR-0010). Va en el mismo store porque comparte la base y la
 * conexión, y separarlo obligaría a pasar dos objetos por todas partes sin
 * ganar nada. */
/* La fila manda, no la columna `carga`: un Worker anterior a la migración 0008
   escribe `payload` y no sabe de `carga`, así que tras volver atrás una versión
   podía quedar un perfil entero con la carga de uno viejo al lado. */
const MARCA_TROZOS = '{"enTrozos":';
const vaEnTrozos = (row) => Boolean(row.carga) && row.payload.startsWith(MARCA_TROZOS);

const accountRow = (row) => row ? {
  accountId: row.account_id,
  email: row.email,
  passwordHash: row.password_hash,
  passwordSalt: row.password_salt,
  passwordIterations: row.password_iterations,
  // Una base sin la migración 0004 no tiene la columna: se lee como verificada.
  emailVerifiedAt: row.email_verified_at === undefined ? row.created_at : row.email_verified_at
} : null;

const shareRow = (row) => ({
  ownerAccountId: row.owner_account_id, profileId: row.profile_id, memberAccountId: row.member_account_id,
  houseProfileId: row.house_profile_id ?? null, localProfileId: row.local_profile_id ?? null, memberName: row.member_name ?? null
});

const invitationRow = (row) => row ? {
  ownerAccountId: row.owner_account_id, profileId: row.profile_id, label: row.label, expiresAt: row.expires_at,
  inviteeEmail: row.invitee_email ?? null, inviteeName: row.invitee_name ?? null,
  inviterName: row.inviter_name ?? null, memberProfileId: row.member_profile_id ?? null
} : null;

const resumenDe = (texto) => {
  if (texto == null) return null;
  try { const valor = JSON.parse(texto); return valor && typeof valor === "object" ? valor : {}; }
  catch { return {}; }
};

Object.assign(D1RelayStore.prototype, {
  async createAccount(record) {
    try {
      await this.db.prepare(`INSERT INTO accounts
        (account_id, email, password_hash, password_salt, password_iterations, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(record.accountId, record.email, record.passwordHash, record.passwordSalt, record.passwordIterations, record.createdAt, record.createdAt)
        .run();
      return true;
    } catch (error) {
      // Un correo repetido es una respuesta, no una caída.
      if (String(error?.message ?? error).toLowerCase().includes("unique")) return false;
      throw error;
    }
  },

  async accountByEmail(email) {
    return accountRow(await this.db.prepare("SELECT * FROM accounts WHERE email = ?").bind(email).first());
  },

  async markVerified(accountId, now) {
    await this.db.prepare("UPDATE accounts SET email_verified_at = ?, updated_at = ? WHERE account_id = ?").bind(now, now, accountId).run();
  },

  async putVerification(accountId, v) {
    await this.db.prepare(`INSERT INTO account_verifications (account_id, code_hash, sent_at, expires_at, attempts) VALUES (?, ?, ?, ?, 0)
      ON CONFLICT(account_id) DO UPDATE SET code_hash = excluded.code_hash, sent_at = excluded.sent_at, expires_at = excluded.expires_at, attempts = 0`)
      .bind(accountId, v.codeHash, v.sentAt, v.expiresAt).run();
  },

  async verification(accountId) {
    const row = await this.db.prepare("SELECT * FROM account_verifications WHERE account_id = ?").bind(accountId).first();
    return row ? { codeHash: row.code_hash, sentAt: row.sent_at, expiresAt: row.expires_at, attempts: row.attempts } : null;
  },

  /* Reservar un intento en una sola sentencia: comparar y contar después
     dejaba pasar los intentos simultáneos. */
  async claimVerificationAttempt(accountId, max) {
    const r = await this.db.prepare("UPDATE account_verifications SET attempts = attempts + 1 WHERE account_id = ? AND attempts < ?")
      .bind(accountId, max).run();
    return Number(r.meta?.changes ?? 0) === 1;
  },

  async deleteVerification(accountId) {
    await this.db.prepare("DELETE FROM account_verifications WHERE account_id = ?").bind(accountId).run();
  },

  async accountById(accountId) {
    return accountRow(await this.db.prepare("SELECT * FROM accounts WHERE account_id = ?").bind(accountId).first());
  },

  async setPassword(accountId, derived, now) {
    await this.db.prepare("UPDATE accounts SET password_hash = ?, password_salt = ?, password_iterations = ?, updated_at = ? WHERE account_id = ?")
      .bind(derived.hash, derived.salt, derived.iterations, now, accountId).run();
  },

  async attempt(email) {
    const row = await this.db.prepare("SELECT * FROM account_attempts WHERE email = ?").bind(email).first();
    return row ? { failures: row.failures, blockedUntil: row.blocked_until } : null;
  },

  async saveAttempt(email, next) {
    await this.db.prepare(`INSERT INTO account_attempts (email, failures, blocked_until) VALUES (?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET failures = excluded.failures, blocked_until = excluded.blocked_until`)
      .bind(email, next.failures, next.blockedUntil).run();
  },

  /* El fallo se cobra por adelantado y atómicamente (el alta de la fila y el
     incremento son sentencias condicionales, sin leer antes); si la contraseña
     era buena, `saveAttempt` lo devuelve. */
  async claimLoginAttempt(email, now, max, blockMs) {
    const sumar = () => this.db.prepare(`UPDATE account_attempts
      SET failures = failures + 1, blocked_until = CASE WHEN failures + 1 >= ? THEN ? ELSE NULL END
      WHERE email = ? AND (blocked_until IS NULL OR blocked_until <= ?)`).bind(max, now + blockMs, email, now).run();
    if (Number((await sumar()).meta?.changes ?? 0) === 1) return true;
    const nueva = await this.db.prepare("INSERT OR IGNORE INTO account_attempts (email, failures, blocked_until) VALUES (?, 1, ?)")
      .bind(email, 1 >= max ? now + blockMs : null).run();
    if (Number(nueva.meta?.changes ?? 0) === 1) return true;
    // Otra petición creó la fila entre medias: se intenta sumar una vez más.
    return Number((await sumar()).meta?.changes ?? 0) === 1;
  },

  async createSession(accountId, session) {
    await this.db.prepare("INSERT INTO account_sessions (token_hash, account_id, created_at, expires_at, device, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(session.tokenHash, accountId, session.createdAt, session.expiresAt, session.device ?? null, session.createdAt).run();
  },

  async sessionByHash(tokenHash, now) {
    const row = await this.db.prepare("SELECT * FROM account_sessions WHERE token_hash = ? AND expires_at > ?").bind(tokenHash, now).first();
    return row ? { accountId: row.account_id, expiresAt: row.expires_at, lastSeenAt: row.last_seen_at ?? null } : null;
  },

  async touchSession(tokenHash, now, device) {
    await this.db.prepare("UPDATE account_sessions SET last_seen_at = ?, device = COALESCE(?, device) WHERE token_hash = ?").bind(now, device ?? null, tokenHash).run();
  },

  async sessionsOf(accountId, now) {
    const { results } = await this.db.prepare("SELECT * FROM account_sessions WHERE account_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen_at, created_at) DESC").bind(accountId, now).all();
    return (results ?? []).map((row) => ({ tokenHash: row.token_hash, device: row.device ?? null, createdAt: row.created_at, lastSeenAt: row.last_seen_at ?? null, expiresAt: row.expires_at }));
  },

  /** Sólo una sesión de ESTA cuenta: el id de otra no la cierra. */
  async deleteSessionOf(accountId, tokenHash) {
    const r = await this.db.prepare("DELETE FROM account_sessions WHERE account_id = ? AND token_hash = ?").bind(accountId, tokenHash).run();
    return Number(r.meta?.changes ?? 0) > 0;
  },

  async deleteSession(tokenHash) {
    await this.db.prepare("DELETE FROM account_sessions WHERE token_hash = ?").bind(tokenHash).run();
  },

  /** Al cambiar la contraseña caen TODAS las sesiones: si alguien entró con la
   *  vieja, cambiarla tiene que echarlo. */
  /* Borrar la cuenta y todo lo suyo. D1 aplica las claves foráneas (ON
     DELETE CASCADE), pero se borra explícito igual: no depender de un PRAGMA
     para algo que no se puede deshacer. */
  async deleteAccount(accountId) {
    const cuenta = await this.accountById(accountId);
    await this.db.batch([
      this.db.prepare("DELETE FROM account_sessions WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_resets WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_verifications WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_documents WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_document_parts WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_document_copies WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_registry WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM account_profile_shares WHERE owner_account_id = ? OR member_account_id = ?").bind(accountId, accountId),
      this.db.prepare("DELETE FROM account_invitations WHERE owner_account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM capture_items WHERE account_id = ?").bind(accountId),
      this.db.prepare("DELETE FROM capture_keys WHERE account_id = ?").bind(accountId),
      ...["push_subscriptions", "push_agendas", "push_sent"].map((tabla) => this.db.prepare(`DELETE FROM ${tabla} WHERE account_id = ?`).bind(accountId)),
      this.db.prepare("DELETE FROM account_attempts WHERE email IN (?, ?)").bind(cuenta?.email ?? "", `dentro:${accountId}`),
      this.db.prepare("DELETE FROM accounts WHERE account_id = ?").bind(accountId)
    ]);
  },

  async deleteSessionsExcept(accountId, keepHash) {
    await this.db.prepare("DELETE FROM account_sessions WHERE account_id = ? AND token_hash <> ?").bind(accountId, keepHash).run();
  },

  async deleteSessionsOf(accountId) {
    await this.db.prepare("DELETE FROM account_sessions WHERE account_id = ?").bind(accountId).run();
  },

  /* Limpieza periódica (el `scheduled` del Worker): lo vencido no sirve a
     nadie y la base crecía para siempre. Las cuentas sin confirmar se van a
     los 7 días —con lo que dependa de ellas—; las confirmadas nunca. */
  async purgeExpired(now) {
    const semana = now - 7 * 86_400_000;
    const sinConfirmar = "SELECT account_id FROM accounts WHERE email_verified_at IS NULL AND created_at < ?";
    await this.db.batch([
      this.db.prepare(`DELETE FROM account_verifications WHERE expires_at <= ? OR account_id IN (${sinConfirmar})`).bind(now, semana),
      this.db.prepare(`DELETE FROM account_sessions WHERE expires_at <= ? OR account_id IN (${sinConfirmar})`).bind(now, semana),
      this.db.prepare(`DELETE FROM account_resets WHERE expires_at <= ? OR used_at IS NOT NULL OR account_id IN (${sinConfirmar})`).bind(now, semana),
      this.db.prepare("DELETE FROM account_invitations WHERE expires_at <= ?").bind(now - 30 * 86_400_000),
      // Lo del buzón de Atajos que nadie miró a tiempo (ADR-0012).
      this.db.prepare("DELETE FROM capture_items WHERE received_at < ?").bind(now - CAPTURE_RETENTION_DAYS * 86_400_000),
      // Avisos: aparatos sin sesión, listas sin aparato y lo avisado hace medio año.
      this.db.prepare("DELETE FROM push_subscriptions WHERE session_hash NOT IN (SELECT token_hash FROM account_sessions)"),
      this.db.prepare("DELETE FROM push_agendas WHERE account_id NOT IN (SELECT account_id FROM push_subscriptions)"),
      this.db.prepare("DELETE FROM push_sent WHERE sent_at < ?").bind(now - 180 * 86_400_000),
      this.db.prepare("DELETE FROM accounts WHERE email_verified_at IS NULL AND created_at < ?").bind(semana)
    ]);
  },

  async invalidateResetsOf(accountId, now) {
    await this.db.prepare("UPDATE account_resets SET used_at = ? WHERE account_id = ? AND used_at IS NULL").bind(now, accountId).run();
  },

  async latestResetAt(accountId) {
    const row = await this.db.prepare("SELECT MAX(created_at) AS ultimo FROM account_resets WHERE account_id = ?").bind(accountId).first();
    return row?.ultimo ?? null;
  },

  async pendingInvitationsOf(ownerAccountId, now) {
    const { results } = await this.db.prepare("SELECT * FROM account_invitations WHERE owner_account_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC")
      .bind(ownerAccountId, now).all();
    return (results ?? []).map((row) => ({ ...invitationRow(row), tokenHash: row.token_hash, createdAt: row.created_at }));
  },

  /** Las vivas dirigidas a un correo, la más nueva primero. */
  async invitationsFor(inviteeEmail, now) {
    const { results } = await this.db.prepare("SELECT * FROM account_invitations WHERE invitee_email = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 20")
      .bind(inviteeEmail, now).all();
    return (results ?? []).map((row) => ({ ...invitationRow(row), tokenHash: row.token_hash, createdAt: row.created_at }));
  },

  /** Gasta todas las vivas de una casa para un correo, sin tope. */
  async consumeInvitationsFor(inviteeEmail, ownerAccountId, profileId, now) {
    await this.db.prepare("UPDATE account_invitations SET used_at = ? WHERE invitee_email = ? AND owner_account_id = ? AND profile_id = ? AND used_at IS NULL")
      .bind(now, inviteeEmail, ownerAccountId, profileId).run();
  },

  async cancelInvitation(ownerAccountId, tokenHash) {
    const r = await this.db.prepare("DELETE FROM account_invitations WHERE owner_account_id = ? AND token_hash = ?").bind(ownerAccountId, tokenHash).run();
    return Number(r.meta?.changes ?? 0) > 0;
  },

  async emailedInvitationsSince(ownerAccountId, since) {
    const row = await this.db.prepare("SELECT COUNT(*) AS n FROM account_invitations WHERE owner_account_id = ? AND invitee_email IS NOT NULL AND created_at >= ?")
      .bind(ownerAccountId, since).first();
    return Number(row?.n ?? 0);
  },

  async createReset(accountId, reset) {
    await this.db.prepare("INSERT INTO account_resets (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .bind(reset.tokenHash, accountId, reset.createdAt, reset.expiresAt).run();
  },

  /* Marcar y leer, en ese orden: el UPDATE condicional es el que decide quién
     se lo queda, así que dos peticiones simultáneas no pueden usarlo las dos. */
  async consumeReset(tokenHash, now) {
    const marcado = await this.db.prepare("UPDATE account_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
      .bind(now, tokenHash, now).run();
    if (Number(marcado.meta?.changes ?? 0) !== 1) return null;
    const row = await this.db.prepare("SELECT account_id FROM account_resets WHERE token_hash = ?").bind(tokenHash).first();
    return row ? { accountId: row.account_id } : null;
  },

  /* Escribe sólo si nadie escribió desde lo que el cliente leyó (Y4):
     `baseRevision` numérica → CAS por revisión (0 = aún no existe);
     sin ella (cliente viejo) → sólo si no es más viejo que lo guardado.
     Devuelve la revisión nueva, o `null` si no se escribió. */
  async putDocument(accountId, profileId, payload, documentUpdatedAt, now, baseRevision = null) {
    if (baseRevision != null) return await this.escribirDocumento(accountId, profileId, payload, documentUpdatedAt, now, baseRevision);
    /* Sin revisión: se lee la que hay y se escribe encima de ESA. Si otra
       subida entra en medio, se vuelve a mirar en vez de pisarla. */
    for (let intento = 0; intento < 5; intento += 1) {
      const actual = await this.db.prepare("SELECT revision, document_updated_at FROM account_documents WHERE account_id = ? AND profile_id = ?").bind(accountId, profileId).first();
      if (actual && documentUpdatedAt < actual.document_updated_at) return null;
      const revision = await this.escribirDocumento(accountId, profileId, payload, documentUpdatedAt, now, actual?.revision ?? 0);
      if (revision != null) return revision;
    }
    return null;
  },

  /* Todo en un lote, que en D1 es una transacción: la copia de cómo estaba, el
     documento sobre su revisión, sus trozos si no cabe en una fila, y fuera los
     trozos que ya nadie nombra. Los trozos sólo entran si el documento de ESTA
     subida quedó escrito: con un conflicto, el lote no cambia nada de nadie. */
  async escribirDocumento(accountId, profileId, payload, documentUpdatedAt, now, baseRevision) {
    const trozos = payload.length > PART_CHARS ? trocear(payload) : [];
    const carga = trozos.length ? crypto.randomUUID() : null;
    /* Lo que quedaría en la fila si un Worker anterior la leyera: no es un
       documento, así que ese Worker no puede confundirlo con uno vacío. */
    const enFila = carga ? `${MARCA_TROZOS}${trozos.length}}` : payload;
    const dia = diaDe(now);
    const lote = [];
    if (baseRevision > 0) {
      lote.push(this.db.prepare(`INSERT INTO account_document_copies (account_id, profile_id, dia, payload, carga, document_updated_at, revision, stored_at)
        SELECT account_id, profile_id, ?, payload, carga, document_updated_at, revision, stored_at FROM account_documents
        WHERE account_id = ? AND profile_id = ? AND revision = ? AND stored_at < ?
          AND NOT EXISTS (SELECT 1 FROM account_document_copies WHERE account_id = ? AND profile_id = ? AND dia = ?)`)
        .bind(dia, accountId, profileId, baseRevision, inicioDelDia(now), accountId, profileId, dia));
    }
    const enEscritura = lote.length;
    lote.push(baseRevision === 0
      ? this.db.prepare(`INSERT INTO account_documents (account_id, profile_id, payload, carga, document_updated_at, revision, stored_at)
          VALUES (?, ?, ?, ?, ?, 1, ?) ON CONFLICT(account_id, profile_id) DO NOTHING`)
        .bind(accountId, profileId, enFila, carga, documentUpdatedAt, now)
      : this.db.prepare(`UPDATE account_documents SET payload = ?, carga = ?, document_updated_at = ?, revision = revision + 1, stored_at = ?
          WHERE account_id = ? AND profile_id = ? AND revision = ?`)
        .bind(enFila, carga, documentUpdatedAt, now, accountId, profileId, baseRevision));
    trozos.forEach((trozo, part) => lote.push(this.db.prepare(`INSERT INTO account_document_parts (carga, part, account_id, profile_id, payload)
      SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM account_documents WHERE account_id = ? AND profile_id = ? AND carga = ?)`)
      .bind(carga, part, accountId, profileId, trozo, accountId, profileId, carga)));
    lote.push(this.db.prepare(`DELETE FROM account_document_parts WHERE account_id = ? AND profile_id = ? AND carga NOT IN (
        SELECT carga FROM account_documents WHERE account_id = ? AND profile_id = ? AND carga IS NOT NULL
        UNION SELECT carga FROM account_document_copies WHERE account_id = ? AND profile_id = ? AND carga IS NOT NULL)`)
      .bind(accountId, profileId, accountId, profileId, accountId, profileId));
    const resultados = await this.db.batch(lote);
    return Number(resultados[enEscritura]?.meta?.changes ?? 0) === 1 ? baseRevision + 1 : null;
  },

  /* El documento y sus trozos en UNA consulta: en dos, una subida en medio
     dejaba leer la fila nueva con los trozos de la anterior. */
  async leerDocumentos(donde, ...valores) {
    const { results } = await this.db.prepare(`SELECT d.profile_id, d.payload, d.carga, d.document_updated_at, d.revision, t.payload AS trozo
      FROM account_documents d LEFT JOIN account_document_parts t ON t.carga = d.carga WHERE ${donde} ORDER BY d.profile_id, t.part`).bind(...valores).all();
    const salida = new Map();
    for (const row of results ?? []) {
      const previo = salida.get(row.profile_id);
      if (previo) { if (vaEnTrozos(row)) previo.payload += row.trozo; continue; }
      salida.set(row.profile_id, { profileId: row.profile_id, payload: vaEnTrozos(row) ? row.trozo : row.payload, documentUpdatedAt: row.document_updated_at, revision: row.revision });
    }
    return [...salida.values()];
  },

  async documents(accountId) {
    return await this.leerDocumentos("d.account_id = ?", accountId);
  },

  /** La revisión de un documento sin traerlo; `null` si no existe. */
  async revisionOf(accountId, profileId) {
    const row = await this.db.prepare("SELECT revision FROM account_documents WHERE account_id = ? AND profile_id = ?").bind(accountId, profileId).first();
    return row?.revision ?? null;
  },

  // ---- copias de días anteriores ---------------------------------------------

  async copiesOf(accountId, profileId) {
    const { results } = await this.db.prepare("SELECT dia, stored_at FROM account_document_copies WHERE account_id = ? AND profile_id = ? ORDER BY dia DESC").bind(accountId, profileId).all();
    return (results ?? []).map((row) => ({ dia: row.dia, storedAt: row.stored_at }));
  },

  async copyOf(accountId, profileId, dia) {
    const { results } = await this.db.prepare(`SELECT c.payload, c.carga, c.stored_at, t.payload AS trozo FROM account_document_copies c
      LEFT JOIN account_document_parts t ON t.carga = c.carga WHERE c.account_id = ? AND c.profile_id = ? AND c.dia = ? ORDER BY t.part`).bind(accountId, profileId, dia).all();
    if (!results?.length) return null;
    return { payload: vaEnTrozos(results[0]) ? results.map((r) => r.trozo).join("") : results[0].payload, storedAt: results[0].stored_at };
  },

  /** Quedan todas las recientes, una por semana hasta el corte, y siempre la
   *  última de cada perfil (la misma regla que `copiasQueQuedan`). */
  async purgeCopies(now) {
    const { fin, diarias } = cortesDeCopias(now);
    const semana = "CAST((julianday(X.dia) - julianday('1970-01-01') + 3) / 7 AS INTEGER)";
    await this.db.batch([
      this.db.prepare(`DELETE FROM account_document_copies WHERE dia < ?
        AND dia <> (SELECT MAX(u.dia) FROM account_document_copies u WHERE u.account_id = account_document_copies.account_id AND u.profile_id = account_document_copies.profile_id)
        AND (dia < ? OR EXISTS (SELECT 1 FROM account_document_copies a WHERE a.account_id = account_document_copies.account_id AND a.profile_id = account_document_copies.profile_id
          AND a.dia < account_document_copies.dia AND ${semana.replace("X", "a")} = ${semana.replace("X", "account_document_copies")}))`).bind(diarias, fin),
      this.db.prepare(`DELETE FROM account_document_parts WHERE carga NOT IN (
        SELECT carga FROM account_documents WHERE carga IS NOT NULL UNION SELECT carga FROM account_document_copies WHERE carga IS NOT NULL)`)
    ]);
  },

  /** Los documentos propios y los que se ven por invitación, sólo con su revisión.
   *  Con un id en los dos lados manda el propio, igual que al bajar. */
  async visibleRevisions(accountId) {
    const { results } = await this.db.prepare(`SELECT profile_id, revision, 1 AS propio FROM account_documents WHERE account_id = ?
      UNION ALL
      SELECT d.profile_id, d.revision, 0 AS propio FROM account_profile_shares s
        JOIN account_documents d ON d.account_id = s.owner_account_id AND d.profile_id = s.profile_id
        WHERE s.member_account_id = ?`).bind(accountId, accountId).all();
    const filas = new Map();
    for (const row of [...(results ?? [])].sort((a, b) => a.propio - b.propio)) filas.set(row.profile_id, { profileId: row.profile_id, revision: row.revision });
    return [...filas.values()];
  },

  async putRegistry(accountId, payload, now) {
    await this.db.prepare(`INSERT INTO account_registry (account_id, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`)
      .bind(accountId, payload, now).run();
  },

  async registry(accountId) {
    const row = await this.db.prepare("SELECT payload, updated_at FROM account_registry WHERE account_id = ?").bind(accountId).first();
    return row ? { payload: row.payload, updatedAt: row.updated_at } : null;
  },

  // ---- perfiles compartidos entre cuentas ----------------------------------

  async createInvitation(record) {
    await this.db.prepare(`INSERT INTO account_invitations
      (token_hash, owner_account_id, profile_id, label, created_at, expires_at, invitee_email, invitee_name, inviter_name, member_profile_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(record.tokenHash, record.ownerAccountId, record.profileId, record.label, record.createdAt, record.expiresAt,
        record.inviteeEmail ?? null, record.inviteeName ?? null, record.inviterName ?? null, record.memberProfileId ?? null).run();
  },

  /** Leer una invitación vigente SIN gastarla: es lo que deja decir «Gonzalo
   *  te invitó a La casa» antes de que la persona tenga cuenta. */
  async invitationByHash(tokenHash, now) {
    return invitationRow(await this.db.prepare("SELECT * FROM account_invitations WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
      .bind(tokenHash, now).first());
  },

  /** Un documento propio, y sólo propio: el de una casa vive en la fila de su
   *  dueño. Se va con sus trozos y sus copias. */
  async deleteDocument(accountId, profileId) {
    await this.db.batch(["account_documents", "account_document_copies", "account_document_parts"]
      .map((tabla) => this.db.prepare(`DELETE FROM ${tabla} WHERE account_id = ? AND profile_id = ?`).bind(accountId, profileId)));
  },

  /** ¿Invitó alguna vez esta cuenta a ese espacio? Usadas y vencidas cuentan. */
  async hasInvitedTo(ownerAccountId, profileId) {
    return Boolean(await this.db.prepare("SELECT 1 AS si FROM account_invitations WHERE owner_account_id = ? AND profile_id = ? LIMIT 1").bind(ownerAccountId, profileId).first());
  },

  /** Consume la invitación: sólo sirve una vez y sólo si no venció. */
  async consumeInvitation(tokenHash, now) {
    const marcado = await this.db.prepare("UPDATE account_invitations SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
      .bind(now, tokenHash, now).run();
    if (Number(marcado.meta?.changes ?? 0) !== 1) return null;
    return invitationRow(await this.db.prepare("SELECT * FROM account_invitations WHERE token_hash = ?").bind(tokenHash).first());
  },

  async addShare(ownerAccountId, profileId, memberAccountId, now, member = {}) {
    await this.db.prepare(`INSERT INTO account_profile_shares (owner_account_id, profile_id, member_account_id, created_at, house_profile_id, local_profile_id, member_name)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner_account_id, profile_id, member_account_id) DO UPDATE SET
        house_profile_id = excluded.house_profile_id, local_profile_id = excluded.local_profile_id, member_name = excluded.member_name`)
      .bind(ownerAccountId, profileId, memberAccountId, now, member.houseProfileId ?? null, member.localProfileId ?? null, member.memberName ?? null).run();
  },

  /** Los perfiles que esta cuenta puede ver por invitación, no por ser suyos. */
  async sharesFor(memberAccountId) {
    const { results } = await this.db.prepare(`SELECT s.*, a.email
      FROM account_profile_shares s JOIN accounts a ON a.account_id = s.owner_account_id
      WHERE s.member_account_id = ?`).bind(memberAccountId).all();
    return (results ?? []).map((row) => ({ ...shareRow(row), ownerEmail: row.email }));
  },

  /** A quién dio acceso esta cuenta, y quién es cada uno dentro de la casa. */
  async sharesOwnedBy(ownerAccountId) {
    const { results } = await this.db.prepare(`SELECT s.*, a.email
      FROM account_profile_shares s JOIN accounts a ON a.account_id = s.member_account_id
      WHERE s.owner_account_id = ?`).bind(ownerAccountId).all();
    return (results ?? []).map((row) => ({ ...shareRow(row), memberEmail: row.email }));
  },

  async removeShare(ownerAccountId, profileId, memberAccountId) {
    const r = await this.db.prepare("DELETE FROM account_profile_shares WHERE owner_account_id = ? AND profile_id = ? AND member_account_id = ?")
      .bind(ownerAccountId, profileId, memberAccountId).run();
    return Number(r.meta?.changes ?? 0) > 0;
  },

  /** ¿Puede esta cuenta escribir este perfil sin ser su dueña? */
  async shareOwnerOf(memberAccountId, profileId) {
    const row = await this.db.prepare("SELECT owner_account_id FROM account_profile_shares WHERE member_account_id = ? AND profile_id = ?")
      .bind(memberAccountId, profileId).first();
    return row ? row.owner_account_id : null;
  },

  /** Desde cuándo una cuenta está en la casa de otra; `null` si no está. */
  async shareSince(memberAccountId, profileId) {
    const row = await this.db.prepare("SELECT created_at FROM account_profile_shares WHERE member_account_id = ? AND profile_id = ?").bind(memberAccountId, profileId).first();
    return row ? row.created_at : null;
  },

  async documentOf(accountId, profileId) {
    return (await this.leerDocumentos("d.account_id = ? AND d.profile_id = ?", accountId, profileId))[0] ?? null;
  }
});

/* El buzón de Atajos (ADR-0012). */
const categoriasDe = (texto) => {
  try { const lista = JSON.parse(texto ?? "[]"); return Array.isArray(lista) ? lista.filter((c) => typeof c === "string") : []; }
  catch { return []; }
};

Object.assign(D1RelayStore.prototype, {
  /** Crear otra clave reemplaza a la anterior y conserva las categorías. El
   *  total del mes vuelve a apagarse: si se cambió el enlace porque alguien
   *  más lo tenía, no se le sigue mostrando nada a nadie sin volver a decidir. */
  async putCaptureKey(accountId, keyHash, now) {
    await this.db.prepare(
      "INSERT INTO capture_keys (account_id, key_hash, created_at, last_used_at) VALUES (?, ?, ?, NULL) "
      + "ON CONFLICT(account_id) DO UPDATE SET key_hash = excluded.key_hash, created_at = excluded.created_at, last_used_at = NULL, summary = NULL"
    ).bind(accountId, keyHash, now).run();
  },

  async captureKeyOf(accountId) {
    const row = await this.db.prepare("SELECT categories, created_at, last_used_at, summary FROM capture_keys WHERE account_id = ?").bind(accountId).first();
    return row ? { createdAt: row.created_at, lastUsedAt: row.last_used_at ?? null, categories: categoriasDe(row.categories), total: row.summary != null } : null;
  },

  async captureKeyByHash(keyHash) {
    const row = await this.db.prepare("SELECT account_id, categories, summary FROM capture_keys WHERE key_hash = ?").bind(keyHash).first();
    return row ? { accountId: row.account_id, categories: categoriasDe(row.categories), summary: resumenDe(row.summary) } : null;
  },

  /** Enciende (con lo que sabe la app, o `{}`) o apaga (`null`) el total. */
  async setCaptureTotal(accountId, summary) {
    await this.db.prepare("UPDATE capture_keys SET summary = ? WHERE account_id = ?")
      .bind(summary == null ? null : JSON.stringify(summary), accountId).run();
  },

  /** Lo que sube la app al abrirse. Sólo se guarda si el total está encendido:
   *  apagado, la columna sigue vacía y el número no queda en ninguna parte. */
  async updateCaptureSummary(accountId, summary) {
    await this.db.prepare("UPDATE capture_keys SET summary = ? WHERE account_id = ? AND summary IS NOT NULL")
      .bind(JSON.stringify(summary), accountId).run();
  },

  async deleteCaptureKey(accountId) {
    await this.db.prepare("DELETE FROM capture_keys WHERE account_id = ?").bind(accountId).run();
  },

  async setCaptureCategories(accountId, categories) {
    await this.db.prepare("UPDATE capture_keys SET categories = ? WHERE account_id = ?").bind(JSON.stringify(categories), accountId).run();
  },

  /** Suma un envío a la ventana y devuelve cuántos van. En una sola sentencia,
   *  para que dos envíos a la vez no lean la misma cuenta: SQLite evalúa cada
   *  CASE con los valores de antes del UPDATE. */
  async countCaptureAttempt(accountId, now, windowMs) {
    const row = await this.db.prepare(
      "UPDATE capture_keys SET "
      + "window_count = CASE WHEN window_start < ? THEN 1 ELSE window_count + 1 END, "
      + "window_start = CASE WHEN window_start < ? THEN ? ELSE window_start END "
      + "WHERE account_id = ? RETURNING window_count"
    ).bind(now - windowMs, now - windowMs, now, accountId).first();
    return row ? row.window_count : 0;
  },

  async touchCaptureKey(accountId, now) {
    await this.db.prepare("UPDATE capture_keys SET last_used_at = ? WHERE account_id = ?").bind(now, accountId).run();
  },

  /** El tope se comprueba en la misma sentencia que inserta: leer la cuenta y
   *  luego insertar dejaba pasar a dos atajos que llegaran a la vez. */
  async addCaptureItem(accountId, item, max) {
    /* Con número de operación, la misma sentencia comprueba que no haya otra
       pendiente igual: dos envíos de la misma constancia a la vez dejaban
       pasar a los dos si se miraba primero y se insertaba después. */
    const operacion = item.operacion ?? null;
    const result = await this.db.prepare(
      "INSERT INTO capture_items (item_id, account_id, payload, received_at) "
      + "SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM capture_items WHERE account_id = ?) < ? "
      + "AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM capture_items WHERE account_id = ? AND json_extract(payload, '$.operacion') = ?))"
    ).bind(item.id, accountId, item.payload, item.receivedAt, accountId, max, operacion, accountId, operacion).run();
    return Number(result?.meta?.changes ?? 0) > 0;
  },

  async captureIdByOperation(accountId, operacion) {
    const row = await this.db.prepare("SELECT item_id FROM capture_items WHERE account_id = ? AND json_extract(payload, '$.operacion') = ? LIMIT 1")
      .bind(accountId, operacion).first();
    return row ? row.item_id : null;
  },

  async recentCaptureId(accountId, payload, since) {
    const row = await this.db.prepare("SELECT item_id FROM capture_items WHERE account_id = ? AND payload = ? AND received_at >= ? LIMIT 1")
      .bind(accountId, payload, since).first();
    return row ? row.item_id : null;
  },

  async captureItems(accountId) {
    const { results } = await this.db.prepare("SELECT item_id, payload, received_at FROM capture_items WHERE account_id = ? ORDER BY received_at ASC")
      .bind(accountId).all();
    return (results ?? []).map((row) => ({ id: row.item_id, payload: row.payload, receivedAt: row.received_at }));
  },

  async deleteCaptureItem(accountId, itemId) {
    const result = await this.db.prepare("DELETE FROM capture_items WHERE account_id = ? AND item_id = ?").bind(accountId, itemId).run();
    return Number(result?.meta?.changes ?? 0) > 0;
  },

  async purgeCaptures(now, retentionDays) {
    await this.db.prepare("DELETE FROM capture_items WHERE received_at < ?").bind(now - retentionDays * 86_400_000).run();
  }
});

/* Avisos con la app cerrada (ADR-0015). */
const agendaDe = (texto) => {
  try { const lista = JSON.parse(texto); return Array.isArray(lista) ? lista : []; } catch { return []; }
};

Object.assign(D1RelayStore.prototype, {
  async pushKeys() {
    const row = await this.db.prepare("SELECT public_key, private_jwk FROM push_keys WHERE id = 1").first();
    return row ? { publicKey: row.public_key, privateJwk: row.private_jwk } : null;
  },
  async addPushKeys(llaves, now) {
    await this.db.prepare("INSERT OR IGNORE INTO push_keys (id, public_key, private_jwk, created_at) VALUES (1, ?, ?, ?)").bind(llaves.publicKey, llaves.privateJwk, now).run();
  },
  /** El mismo aparato con otra cuenta o con una sesión nueva reemplaza al anterior. */
  async putPushSubscription(accountId, sessionHash, s, now) {
    await this.db.prepare(`INSERT INTO push_subscriptions (endpoint, account_id, session_hash, p256dh, auth, origin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET account_id = excluded.account_id, session_hash = excluded.session_hash, p256dh = excluded.p256dh, auth = excluded.auth, origin = excluded.origin`)
      .bind(s.endpoint, accountId, sessionHash, s.p256dh, s.auth, s.origin, now).run();
  },
  /** Sólo las de una sesión viva. */
  async pushSubscriptionsOf(accountId, now) {
    const { results } = await this.db.prepare(`SELECT p.* FROM push_subscriptions p JOIN account_sessions s ON s.token_hash = p.session_hash AND s.account_id = p.account_id
      WHERE p.account_id = ? AND s.expires_at > ?`).bind(accountId, now).all();
    return (results ?? []).map((row) => ({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth, origin: row.origin }));
  },
  async deletePushSubscription(accountId, endpoint) {
    await this.db.prepare("DELETE FROM push_subscriptions WHERE account_id = ? AND endpoint = ?").bind(accountId, endpoint).run();
  },
  async putPushAgenda(accountId, items, now) {
    await this.db.prepare(`INSERT INTO push_agendas (account_id, items, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET items = excluded.items, updated_at = excluded.updated_at`).bind(accountId, JSON.stringify(items), now).run();
  },
  async deletePushAgenda(accountId) {
    await this.db.prepare("DELETE FROM push_agendas WHERE account_id = ?").bind(accountId).run();
  },
  async pushAgendas(now) {
    const { results } = await this.db.prepare(`SELECT account_id, items FROM push_agendas WHERE account_id IN (
      SELECT p.account_id FROM push_subscriptions p JOIN account_sessions s ON s.token_hash = p.session_hash WHERE s.expires_at > ?)`).bind(now).all();
    return (results ?? []).map((row) => ({ accountId: row.account_id, items: agendaDe(row.items) }));
  },
  /** Reserva un aviso antes de mandarlo: dos envíos a la vez no lo repiten. */
  async claimPushSent(accountId, key, now) {
    const r = await this.db.prepare("INSERT OR IGNORE INTO push_sent (account_id, key, sent_at) VALUES (?, ?, ?)").bind(accountId, key, now).run();
    return Number(r.meta?.changes ?? 0) === 1;
  },
  async releasePushSent(accountId, key) {
    await this.db.prepare("DELETE FROM push_sent WHERE account_id = ? AND key = ?").bind(accountId, key).run();
  },
  async markPushSent(accountId, keys, now) {
    if (keys.length) await this.db.batch(keys.map((key) => this.db.prepare("INSERT OR IGNORE INTO push_sent (account_id, key, sent_at) VALUES (?, ?, ?)").bind(accountId, key, now)));
  },
  async pushSentAmong(accountId, keys) {
    const { results } = await this.db.prepare("SELECT key FROM push_sent WHERE account_id = ? AND key IN (SELECT value FROM json_each(?))").bind(accountId, JSON.stringify(keys)).all();
    return new Set((results ?? []).map((row) => row.key));
  }
});
