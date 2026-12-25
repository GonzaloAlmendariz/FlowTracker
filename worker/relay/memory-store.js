import { copiasQueQuedan, diaDe, inicioDelDia } from "./documents.js";
import { classifyAgainstDeviceHead } from "./rules.js";
import { CAPTURE_RETENTION_DAYS } from "./capture.js";

export class MemoryRelayStore {
  constructor() {
    this.workspaces = new Map();
    this.events = new Map();
    this.heads = new Map();
    this.acks = new Map();
    this.cursor = 0;
  }

  async createWorkspace(record) {
    if (this.workspaces.has(record.workspaceId)) return false;
    this.workspaces.set(record.workspaceId, { ...record, capabilityEpoch: 1 });
    return true;
  }

  async workspace(workspaceId) {
    return this.workspaces.get(workspaceId) ?? null;
  }

  async pushEvents(workspaceId, events, receivedAt) {
    const workspace = await this.workspace(workspaceId);
    const accepted = [];
    const duplicates = [];
    const rejected = [];
    const ordered = [...events].sort((a, b) => a.deviceId.localeCompare(b.deviceId) || a.deviceSequence - b.deviceSequence);
    for (const event of ordered) {
      const all = this.events.get(workspaceId) ?? [];
      const existingEvent = all.find((candidate) => candidate.eventId === event.eventId);
      const existingSequence = all.find((candidate) => candidate.deviceId === event.deviceId && candidate.deviceSequence === event.deviceSequence);
      const head = this.heads.get(`${workspaceId}:${event.deviceId}`);
      const result = classifyAgainstDeviceHead(event, workspace, existingEvent, existingSequence, head);
      if (result === "duplicate") {
        duplicates.push(event.eventId);
        continue;
      }
      if (result !== "accept") {
        rejected.push({ eventId: event.eventId, code: result });
        continue;
      }
      const stored = { ...event, relaySequence: ++this.cursor, receivedAt };
      this.events.set(workspaceId, [...all, stored]);
      this.heads.set(`${workspaceId}:${event.deviceId}`, { deviceSequence: event.deviceSequence, eventId: event.eventId });
      accepted.push(event.eventId);
    }
    return { accepted, duplicates, rejected };
  }

  async pullEvents(workspaceId, after, limit) {
    const all = (this.events.get(workspaceId) ?? []).filter((event) => event.relaySequence > after);
    const selected = all.slice(0, limit);
    return {
      events: selected,
      nextCursor: selected.at(-1)?.relaySequence ?? after,
      hasMore: all.length > selected.length
    };
  }

  async acknowledge(workspaceId, deviceId, cursor, updatedAt) {
    const key = `${workspaceId}:${deviceId}`;
    const current = this.acks.get(key);
    this.acks.set(key, { cursor: Math.max(current?.cursor ?? 0, cursor), updatedAt });
  }

  async rotateCapabilities(workspaceId, expectedEpoch, next) {
    const workspace = await this.workspace(workspaceId);
    if (!workspace || workspace.capabilityEpoch !== expectedEpoch || next.currentKeyVersion < workspace.currentKeyVersion) return null;
    const updated = { ...workspace, ...next, capabilityEpoch: expectedEpoch + 1 };
    this.workspaces.set(workspaceId, updated);
    return updated.capabilityEpoch;
  }

  /* Y6: un sobre por espacio; volver a depositar lo reemplaza. */
  async putRecoveryVault(workspaceId, lookupId, vault, now) {
    this.vaults ??= new Map();
    for (const [clave, valor] of this.vaults) if (valor.workspaceId === workspaceId) this.vaults.delete(clave);
    this.vaults.set(lookupId, { workspaceId, vault, updatedAt: now });
  }

  async recoveryVault(lookupId) {
    const valor = this.vaults?.get(lookupId);
    return valor ? { workspaceId: valor.workspaceId, vault: valor.vault } : null;
  }

  async deleteWorkspace(workspaceId) {
    for (const [clave, valor] of this.vaults ?? []) if (valor.workspaceId === workspaceId) this.vaults.delete(clave);
    this.workspaces.delete(workspaceId);
    this.events.delete(workspaceId);
    for (const key of [...this.heads.keys()]) if (key.startsWith(`${workspaceId}:`)) this.heads.delete(key);
    for (const key of [...this.acks.keys()]) if (key.startsWith(`${workspaceId}:`)) this.acks.delete(key);
  }
}

/* El mismo contrato de cuentas, en memoria: es lo que permite probar el
 * recorrido entero sin wrangler ni base, como ya hace el e2e del hogar. */
Object.assign(MemoryRelayStore.prototype, {
  cuentas() { return (this._accounts ??= new Map()); },
  sesiones() { return (this._sessions ??= new Map()); },
  reposiciones() { return (this._resets ??= new Map()); },
  intentos() { return (this._attempts ??= new Map()); },
  docs() { return (this._documents ??= new Map()); },
  registros() { return (this._registries ??= new Map()); },

  async createAccount(record) {
    for (const cuenta of this.cuentas().values()) if (cuenta.email === record.email) return false;
    this.cuentas().set(record.accountId, { emailVerifiedAt: null, ...record });
    return true;
  },
  async markVerified(accountId, now) {
    const cuenta = this.cuentas().get(accountId);
    if (cuenta) cuenta.emailVerifiedAt = now;
  },
  verificaciones() { return (this._verifications ??= new Map()); },
  async putVerification(accountId, v) { this.verificaciones().set(accountId, { codeHash: v.codeHash, sentAt: v.sentAt, expiresAt: v.expiresAt, attempts: 0 }); },
  async verification(accountId) { const v = this.verificaciones().get(accountId); return v ? { ...v } : null; },
  /* Reservar un intento ANTES de comparar el código, de una vez: si se
     comparaba y se contaba después, los intentos simultáneos se colaban. */
  async claimVerificationAttempt(accountId, max) {
    const v = this.verificaciones().get(accountId);
    if (!v || v.attempts >= max) return false;
    v.attempts += 1;
    return true;
  },
  async deleteVerification(accountId) { this.verificaciones().delete(accountId); },
  async accountByEmail(email) {
    for (const cuenta of this.cuentas().values()) if (cuenta.email === email) return { ...cuenta };
    return null;
  },
  async accountById(accountId) {
    const cuenta = this.cuentas().get(accountId);
    return cuenta ? { ...cuenta } : null;
  },
  async setPassword(accountId, derived) {
    const cuenta = this.cuentas().get(accountId);
    if (cuenta) Object.assign(cuenta, { passwordHash: derived.hash, passwordSalt: derived.salt, passwordIterations: derived.iterations });
  },
  async attempt(email) { return this.intentos().get(email) ?? null; },
  async saveAttempt(email, next) { this.intentos().set(email, next); },
  /* El intento se cobra por adelantado y de una vez (se devuelve si la
     contraseña era buena): así ningún intento se evalúa sin contar. */
  async claimLoginAttempt(email, now, max, blockMs) {
    const previo = this.intentos().get(email);
    if (previo?.blockedUntil && previo.blockedUntil > now) return false;
    const failures = (previo?.failures ?? 0) + 1;
    this.intentos().set(email, { failures, blockedUntil: failures >= max ? now + blockMs : null });
    return true;
  },
  async createSession(accountId, session) { this.sesiones().set(session.tokenHash, { accountId, createdAt: session.createdAt, expiresAt: session.expiresAt, device: session.device ?? null, lastSeenAt: session.createdAt }); },
  async touchSession(tokenHash, now, device) {
    const s = this.sesiones().get(tokenHash);
    if (s) Object.assign(s, { lastSeenAt: now, device: device ?? s.device });
  },
  async sessionsOf(accountId, now) {
    return [...this.sesiones()].filter(([, s]) => s.accountId === accountId && s.expiresAt > now)
      .map(([tokenHash, s]) => ({ tokenHash, ...s }))
      .sort((a, b) => (b.lastSeenAt ?? b.createdAt) - (a.lastSeenAt ?? a.createdAt));
  },
  async deleteSessionOf(accountId, tokenHash) {
    if (this.sesiones().get(tokenHash)?.accountId !== accountId) return false;
    return this.sesiones().delete(tokenHash);
  },
  async sessionByHash(tokenHash, now) {
    const s = this.sesiones().get(tokenHash);
    return s && s.expiresAt > now ? { ...s } : null;
  },
  async deleteSession(tokenHash) { this.sesiones().delete(tokenHash); },
  async deleteSessionsExcept(accountId, keepHash) {
    for (const [hash, sesion] of this.sesiones()) if (sesion.accountId === accountId && hash !== keepHash) this.sesiones().delete(hash);
  },
  /* Borrar la cuenta y todo lo suyo: lo que tiene, lo que comparte y lo que
     le compartieron. Las casas de otros no se tocan; sólo deja de estar. */
  async deleteAccount(accountId) {
    const cuenta = this.cuentas().get(accountId);
    this.cuentas().delete(accountId);
    for (const [k, v] of this.sesiones()) if (v.accountId === accountId) this.sesiones().delete(k);
    for (const [k, v] of this.reposiciones()) if (v.accountId === accountId) this.reposiciones().delete(k);
    this.verificaciones().delete(accountId);
    for (const k of [...this.docs().keys()]) if (k.startsWith(`${accountId}::`)) this.docs().delete(k);
    for (const k of [...this.copias().keys()]) if (k.startsWith(`${accountId}::`)) this.copias().delete(k);
    this.registros().delete(accountId);
    this._captureKeys?.delete(accountId);
    for (const [k, v] of this.aparatosConAvisos()) if (v.accountId === accountId) this.aparatosConAvisos().delete(k);
    this.agendas().delete(accountId);
    for (const k of [...this.avisados().keys()]) if (k.startsWith(`${accountId}::`)) this.avisados().delete(k);
    this._captureItems = (this._captureItems ?? []).filter((i) => i.accountId !== accountId);
    this._shares = this.comparticiones().filter((s) => s.ownerAccountId !== accountId && s.memberAccountId !== accountId);
    for (const [k, v] of this.invitaciones()) if (v.ownerAccountId === accountId) this.invitaciones().delete(k);
    if (cuenta) this.intentos().delete(cuenta.email);
    this.intentos().delete(`dentro:${accountId}`);
  },
  async deleteSessionsOf(accountId) {
    for (const [hash, s] of this.sesiones()) if (s.accountId === accountId) this.sesiones().delete(hash);
  },
  async createReset(accountId, reset) { this.reposiciones().set(reset.tokenHash, { accountId, createdAt: reset.createdAt, expiresAt: reset.expiresAt, usedAt: null }); },
  async purgeExpired(now) {
    const semana = now - 7 * 86_400_000;
    const fuera = new Set([...this.cuentas().values()].filter((c) => !c.emailVerifiedAt && c.createdAt < semana).map((c) => c.accountId));
    for (const id of fuera) { this.cuentas().delete(id); this.verificaciones().delete(id); }
    for (const [k, v] of this.verificaciones()) if (v.expiresAt <= now) this.verificaciones().delete(k);
    for (const [k, s] of this.sesiones()) if (s.expiresAt <= now || fuera.has(s.accountId)) this.sesiones().delete(k);
    for (const [k, r] of this.reposiciones()) if (r.expiresAt <= now || r.usedAt || fuera.has(r.accountId)) this.reposiciones().delete(k);
    for (const [k, i] of this.invitaciones()) if (i.expiresAt <= now - 30 * 86_400_000) this.invitaciones().delete(k);
    await this.purgeCaptures?.(now, CAPTURE_RETENTION_DAYS);
  },
  async invalidateResetsOf(accountId, now) {
    for (const r of this.reposiciones().values()) if (r.accountId === accountId && !r.usedAt) r.usedAt = now;
  },
  async latestResetAt(accountId) {
    let ultimo = null;
    for (const r of this.reposiciones().values()) if (r.accountId === accountId && (ultimo == null || r.createdAt > ultimo)) ultimo = r.createdAt;
    return ultimo;
  },
  async consumeReset(tokenHash, now) {
    const r = this.reposiciones().get(tokenHash);
    if (!r || r.usedAt || r.expiresAt <= now) return null;
    r.usedAt = now;
    return { accountId: r.accountId };
  },
  copias() { return (this._copies ??= new Map()); },
  async revisionOf(accountId, profileId) { return this.docs().get(`${accountId}::${profileId}`)?.revision ?? null; },
  async copiesOf(accountId, profileId) {
    return [...(this.copias().get(`${accountId}::${profileId}`) ?? [])].map(([dia, c]) => ({ dia, storedAt: c.storedAt })).sort((a, b) => b.dia.localeCompare(a.dia));
  },
  async copyOf(accountId, profileId, dia) { return this.copias().get(`${accountId}::${profileId}`)?.get(dia) ?? null; },
  async purgeCopies(now) {
    for (const porDia of this.copias().values()) {
      const quedan = new Set(copiasQueQuedan(porDia.keys(), now));
      for (const dia of [...porDia.keys()]) if (!quedan.has(dia)) porDia.delete(dia);
    }
  },
  async putDocument(accountId, profileId, payload, documentUpdatedAt, now, baseRevision = null) {
    const clave = `${accountId}::${profileId}`;
    const previo = this.docs().get(clave);
    // Mismas reglas que D1 (Y4): CAS por revisión, o «no más viejo» sin ella.
    if (baseRevision != null ? (previo?.revision ?? 0) !== baseRevision : previo && documentUpdatedAt < previo.documentUpdatedAt) return null;
    const copias = this.copias().get(clave) ?? new Map();
    if (previo && previo.storedAt < inicioDelDia(now) && !copias.has(diaDe(now))) this.copias().set(clave, copias.set(diaDe(now), { payload: previo.payload, storedAt: previo.storedAt }));
    const revision = (previo?.revision ?? 0) + 1;
    this.docs().set(clave, { profileId, payload, documentUpdatedAt, revision, storedAt: now });
    return revision;
  },
  async documents(accountId) {
    return [...this.docs().entries()]
      .filter(([clave]) => clave.startsWith(`${accountId}::`))
      .map(([, valor]) => ({ profileId: valor.profileId, payload: valor.payload, documentUpdatedAt: valor.documentUpdatedAt, revision: valor.revision }));
  },
  async putRegistry(accountId, payload, now) { this.registros().set(accountId, { payload, updatedAt: now }); },
  async registry(accountId) { const r = this.registros().get(accountId); return r ? { ...r } : null; },

  // ---- perfiles compartidos entre cuentas ----------------------------------
  invitaciones() { return (this._invitations ??= new Map()); },
  comparticiones() { return (this._shares ??= []); },

  async createInvitation(record) { this.invitaciones().set(record.tokenHash, { ...record }); },
  async pendingInvitationsOf(ownerAccountId, now) {
    return [...this.invitaciones().values()]
      .filter((i) => i.ownerAccountId === ownerAccountId && !i.usedAt && i.expiresAt > now)
      .map((i) => ({ ...i }));
  },
  async invitationsFor(inviteeEmail, now) {
    return [...this.invitaciones().values()]
      .filter((i) => i.inviteeEmail === inviteeEmail && !i.usedAt && i.expiresAt > now)
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, 20)
      .map((i) => ({ ...i }));
  },
  async consumeInvitationsFor(inviteeEmail, ownerAccountId, profileId, now) {
    for (const i of this.invitaciones().values()) if (i.inviteeEmail === inviteeEmail && i.ownerAccountId === ownerAccountId && i.profileId === profileId && !i.usedAt) i.usedAt = now;
  },
  async cancelInvitation(ownerAccountId, tokenHash) {
    const inv = this.invitaciones().get(tokenHash);
    if (!inv || inv.ownerAccountId !== ownerAccountId) return false;
    this.invitaciones().delete(tokenHash);
    return true;
  },
  async emailedInvitationsSince(ownerAccountId, since) {
    let n = 0;
    for (const inv of this.invitaciones().values()) if (inv.ownerAccountId === ownerAccountId && inv.inviteeEmail && inv.createdAt >= since) n += 1;
    return n;
  },

  async invitationByHash(tokenHash, now) {
    const inv = this.invitaciones().get(tokenHash);
    if (!inv || inv.usedAt || inv.expiresAt <= now) return null;
    return { ...inv };
  },

  async visibleRevisions(accountId) {
    const filas = new Map();
    for (const share of this.comparticiones().filter((s) => s.memberAccountId === accountId)) {
      const doc = await this.documentOf(share.ownerAccountId, share.profileId);
      if (doc) filas.set(doc.profileId, { profileId: doc.profileId, revision: doc.revision });
    }
    for (const doc of await this.documents(accountId)) filas.set(doc.profileId, { profileId: doc.profileId, revision: doc.revision });
    return [...filas.values()];
  },

  async deleteDocument(accountId, profileId) {
    this.docs().delete(`${accountId}::${profileId}`);
    this.copias().delete(`${accountId}::${profileId}`);
  },

  async hasInvitedTo(ownerAccountId, profileId) {
    return [...this.invitaciones().values()].some((i) => i.ownerAccountId === ownerAccountId && i.profileId === profileId);
  },

  async consumeInvitation(tokenHash, now) {
    const inv = this.invitaciones().get(tokenHash);
    if (!inv || inv.usedAt || inv.expiresAt <= now) return null;
    inv.usedAt = now;
    return { ...inv };
  },

  async addShare(ownerAccountId, profileId, memberAccountId, now, member = {}) {
    const ya = this.comparticiones().find((s) => s.ownerAccountId === ownerAccountId && s.profileId === profileId && s.memberAccountId === memberAccountId);
    const datos = { houseProfileId: member.houseProfileId ?? null, localProfileId: member.localProfileId ?? null, memberName: member.memberName ?? null };
    if (ya) Object.assign(ya, datos);
    else this.comparticiones().push({ ownerAccountId, profileId, memberAccountId, createdAt: now, ...datos });
  },

  async sharesFor(memberAccountId) {
    return this.comparticiones()
      .filter((s) => s.memberAccountId === memberAccountId)
      .map((s) => ({ ...s, ownerEmail: this.cuentas().get(s.ownerAccountId)?.email }));
  },

  async sharesOwnedBy(ownerAccountId) {
    return this.comparticiones()
      .filter((s) => s.ownerAccountId === ownerAccountId)
      .map((s) => ({ ...s, memberEmail: this.cuentas().get(s.memberAccountId)?.email }));
  },

  async removeShare(ownerAccountId, profileId, memberAccountId) {
    const antes = this.comparticiones().length;
    this._shares = this.comparticiones().filter((s) => !(s.ownerAccountId === ownerAccountId && s.profileId === profileId && s.memberAccountId === memberAccountId));
    return this._shares.length < antes;
  },
  async shareOwnerOf(memberAccountId, profileId) {
    return this.comparticiones().find((s) => s.memberAccountId === memberAccountId && s.profileId === profileId)?.ownerAccountId ?? null;
  },

  async shareSince(memberAccountId, profileId) {
    return this.comparticiones().find((s) => s.memberAccountId === memberAccountId && s.profileId === profileId)?.createdAt ?? null;
  },

  async documentOf(accountId, profileId) {
    return (await this.documents(accountId)).find((d) => d.profileId === profileId) ?? null;
  }
});

/* El buzón de Atajos (ADR-0012), en memoria: mismo contrato que D1. */
Object.assign(MemoryRelayStore.prototype, {
  clavesBuzon() { return (this._captureKeys ??= new Map()); },
  itemsBuzon() { return (this._captureItems ??= []); },
  async putCaptureKey(accountId, keyHash, now) {
    const previa = this.clavesBuzon().get(accountId);
    this.clavesBuzon().set(accountId, { keyHash, categories: previa?.categories ?? [], createdAt: now, lastUsedAt: null, summary: null });
  },
  async captureKeyOf(accountId) {
    const clave = this.clavesBuzon().get(accountId);
    return clave ? { createdAt: clave.createdAt, lastUsedAt: clave.lastUsedAt, categories: [...clave.categories], total: clave.summary != null } : null;
  },
  async captureKeyByHash(keyHash) {
    for (const [accountId, clave] of this.clavesBuzon()) {
      if (clave.keyHash === keyHash) return { accountId, categories: [...clave.categories], summary: clave.summary == null ? null : structuredClone(clave.summary) };
    }
    return null;
  },
  async setCaptureTotal(accountId, summary) {
    const clave = this.clavesBuzon().get(accountId);
    if (clave) clave.summary = summary == null ? null : structuredClone(summary);
  },
  async updateCaptureSummary(accountId, summary) {
    const clave = this.clavesBuzon().get(accountId);
    if (clave && clave.summary != null) clave.summary = structuredClone(summary);
  },
  async deleteCaptureKey(accountId) { this.clavesBuzon().delete(accountId); },
  async setCaptureCategories(accountId, categories) {
    const clave = this.clavesBuzon().get(accountId);
    if (clave) clave.categories = [...categories];
  },
  async countCaptureAttempt(accountId, now, windowMs) {
    const clave = this.clavesBuzon().get(accountId);
    if (!clave) return 0;
    if (!clave.windowStart || clave.windowStart < now - windowMs) { clave.windowStart = now; clave.windowCount = 0; }
    clave.windowCount = (clave.windowCount ?? 0) + 1;
    return clave.windowCount;
  },
  async touchCaptureKey(accountId, now) {
    const clave = this.clavesBuzon().get(accountId);
    if (clave) clave.lastUsedAt = now;
  },
  async addCaptureItem(accountId, item, max) {
    if (this.itemsBuzon().filter((i) => i.accountId === accountId).length >= max) return false;
    if (item.operacion && this.itemsBuzon().some((i) => i.accountId === accountId && JSON.parse(i.payload).operacion === item.operacion)) return false;
    const { operacion: _operacion, ...guardado } = item;
    this.itemsBuzon().push({ accountId, ...guardado });
    return true;
  },
  async captureIdByOperation(accountId, operacion) {
    for (const i of this.itemsBuzon()) {
      if (i.accountId !== accountId) continue;
      try { if (JSON.parse(i.payload).operacion === operacion) return i.id; } catch { /* fila rara: se ignora */ }
    }
    return null;
  },
  async recentCaptureId(accountId, payload, since) {
    return this.itemsBuzon().find((i) => i.accountId === accountId && i.payload === payload && i.receivedAt >= since)?.id ?? null;
  },
  async captureItems(accountId) {
    return this.itemsBuzon().filter((i) => i.accountId === accountId)
      .sort((a, b) => a.receivedAt - b.receivedAt)
      .map(({ id, payload, receivedAt }) => ({ id, payload, receivedAt }));
  },
  async deleteCaptureItem(accountId, itemId) {
    const antes = this.itemsBuzon().length;
    this._captureItems = this.itemsBuzon().filter((i) => !(i.accountId === accountId && i.id === itemId));
    return this._captureItems.length < antes;
  },
  async purgeCaptures(now, retentionDays) {
    const limite = now - retentionDays * 86_400_000;
    this._captureItems = this.itemsBuzon().filter((i) => i.receivedAt >= limite && this.cuentas().has(i.accountId));
    for (const accountId of [...this.clavesBuzon().keys()]) if (!this.cuentas().has(accountId)) this.clavesBuzon().delete(accountId);
  }
});

/* Avisos con la app cerrada (ADR-0015), en memoria: mismo contrato que D1. */
Object.assign(MemoryRelayStore.prototype, {
  aparatosConAvisos() { return (this._pushSubs ??= new Map()); },
  agendas() { return (this._pushAgendas ??= new Map()); },
  avisados() { return (this._pushSent ??= new Map()); },
  async pushKeys() { return this._pushKeys ?? null; },
  async addPushKeys(llaves) { this._pushKeys ??= { ...llaves }; },
  async putPushSubscription(accountId, sessionHash, s) { this.aparatosConAvisos().set(s.endpoint, { ...s, accountId, sessionHash }); },
  async pushSubscriptionsOf(accountId, now) {
    return [...this.aparatosConAvisos().values()]
      .filter((s) => { const sesion = this.sesiones().get(s.sessionHash); return s.accountId === accountId && sesion?.accountId === accountId && sesion.expiresAt > now; })
      .map(({ endpoint, p256dh, auth, origin }) => ({ endpoint, p256dh, auth, origin }));
  },
  async deletePushSubscription(accountId, endpoint) { if (this.aparatosConAvisos().get(endpoint)?.accountId === accountId) this.aparatosConAvisos().delete(endpoint); },
  async putPushAgenda(accountId, items) { this.agendas().set(accountId, structuredClone(items)); },
  async deletePushAgenda(accountId) { this.agendas().delete(accountId); },
  async pushAgendas(now) {
    const salida = [];
    for (const [accountId, items] of this.agendas()) if ((await this.pushSubscriptionsOf(accountId, now)).length) salida.push({ accountId, items: structuredClone(items) });
    return salida;
  },
  async claimPushSent(accountId, key, now) {
    const clave = `${accountId}::${key}`;
    if (this.avisados().has(clave)) return false;
    this.avisados().set(clave, now);
    return true;
  },
  async releasePushSent(accountId, key) { this.avisados().delete(`${accountId}::${key}`); },
  async markPushSent(accountId, keys, now) { for (const key of keys) await this.claimPushSent(accountId, key, now); },
  async pushSentAmong(accountId, keys) { return new Set(keys.filter((key) => this.avisados().has(`${accountId}::${key}`))); }
});
