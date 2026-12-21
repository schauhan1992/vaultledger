window.KV = window.KV || {};

KV.Store = (() => {
  const STORAGE_KEY = 'vaultledger_state_v1';
  let state = null;
  let vaultPassphrase = null; // Held ONLY in RAM while encrypted vault is unlocked
  let persistChain = Promise.resolve();
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        state = JSON.parse(raw);
        if (!state.version || !Array.isArray(state.entities)) {
          state = KV.Seed.buildSeedState();
        }
      } else {
        state = KV.Seed.buildSeedState();
        save();
      }
    } catch (_) {
      state = KV.Seed.buildSeedState();
    }
    // Ensure new security settings exist on older saved states
    state.settings = {
      autoLockMinutes: 2,
      lockOnHide: true,
      vaultEncrypted: false,
      vaultHint: '',
      ...state.settings
    };
    if (!Array.isArray(state.cards)) state.cards = [];
    if (!Array.isArray(state.credentials)) state.credentials = [];
    return state;
  }

  async function ensureDefaultPins() {
    if (!state) load();
    let changed = false;
    if (!state.settings.appPinHash) {
      state.settings.appPinHash = await KV.Utils.hashPin('1234');
      changed = true;
    }
    if (!state.settings.vaultPinHash) {
      state.settings.vaultPinHash = await KV.Utils.hashPin('9999');
      changed = true;
    }
    if (changed) save();
  }

  function extractVaultSlice(src) {
    const secretEntities = (src.entities || []).filter((e) => e.isSecret);
    const secretIds = new Set(secretEntities.map((e) => e.id));
    const secretTxs = (src.transactions || []).filter((t) => secretIds.has(t.entityId));
    const secretLogs = (src.auditLogs || []).filter((l) => l.entityId && secretIds.has(l.entityId));
    const secretLocks = {};
    Object.entries(src.monthLocks || {}).forEach(([k, v]) => {
      const eid = k.split('::')[0];
      if (secretIds.has(eid)) secretLocks[k] = v;
    });
    const secretCards = Array.isArray(src.cards) ? src.cards : [];
    const secretCreds = Array.isArray(src.credentials) ? src.credentials : [];
    return { secretEntities, secretIds, secretTxs, secretLogs, secretLocks, secretCards, secretCreds };
  }

  function stripVaultFromState(src) {
    const { secretIds, secretLocks } = extractVaultSlice(src);
    const cleanLocks = { ...(src.monthLocks || {}) };
    Object.keys(secretLocks).forEach((k) => delete cleanLocks[k]);
    return {
      ...src,
      entities: (src.entities || []).filter((e) => !secretIds.has(e.id)),
      transactions: (src.transactions || []).filter((t) => !secretIds.has(t.entityId)),
      auditLogs: (src.auditLogs || []).filter((l) => !l.entityId || !secretIds.has(l.entityId)),
      monthLocks: cleanLocks,
      cards: [],
      credentials: []
    };
  }

  function mergeVaultIntoState(slice) {
    const secretIds = new Set((slice.entities || []).map((e) => e.id));
    // Remove any stale duplicates before merging decrypted records
    state.entities = state.entities.filter((e) => !secretIds.has(e.id)).concat(slice.entities || []);
    const txIds = new Set((slice.transactions || []).map((t) => t.id));
    state.transactions = (slice.transactions || []).concat(state.transactions.filter((t) => !txIds.has(t.id)));
    const logIds = new Set((slice.auditLogs || []).map((l) => l.id));
    state.auditLogs = (slice.auditLogs || []).concat(state.auditLogs.filter((l) => !logIds.has(l.id)));
    state.auditLogs.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    state.monthLocks = { ...(state.monthLocks || {}), ...(slice.monthLocks || {}) };
    state.cards = Array.isArray(slice.cards) ? slice.cards : [];
    state.credentials = Array.isArray(slice.credentials) ? slice.credentials : [];
  }

  function writeToDisk(diskObj) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(diskObj));
    } catch (_) {
      KV.Utils.toast('Storage nearly full — consider exporting an encrypted backup and trimming large receipt images.', 'warn');
    }
  }

  function save() {
    if (!state) return;
    state.lastUpdated = new Date().toISOString();

    if (state.settings.vaultEncrypted) {
      if (vaultPassphrase && KV.Crypto.isAvailable()) {
        // Never write plaintext secret records, cards or credentials to localStorage!
        const { secretEntities, secretTxs, secretLogs, secretLocks, secretCards, secretCreds } = extractVaultSlice(state);
        const publicSnapshot = stripVaultFromState(state);
        const passCopy = vaultPassphrase;
        const payload = {
          entities: secretEntities,
          transactions: secretTxs,
          auditLogs: secretLogs,
          monthLocks: secretLocks,
          cards: secretCards,
          credentials: secretCreds
        };
        persistChain = persistChain.then(async () => {
          try {
            const envelope = await KV.Crypto.encryptJSON(payload, passCopy);
            state.encryptedVault = envelope;
            publicSnapshot.encryptedVault = envelope;
            writeToDisk(publicSnapshot);
          } catch (_) {
            writeToDisk({ ...publicSnapshot, encryptedVault: state.encryptedVault });
          }
        });
      } else {
        // Vault is encrypted & locked: persist only public state + existing ciphertext envelope
        const publicSnapshot = stripVaultFromState(state);
        publicSnapshot.encryptedVault = state.encryptedVault || null;
        writeToDisk(publicSnapshot);
      }
    } else {
      writeToDisk(state);
    }

    listeners.forEach((fn) => fn(state));
  }

  // ---------- Secret Vault AES-256-GCM Lifecycle ----------
  function isVaultEncrypted() {
    return Boolean(get().settings.vaultEncrypted && get().encryptedVault);
  }

  function isVaultDecryptedInMemory() {
    return !isVaultEncrypted() || Boolean(vaultPassphrase);
  }

  async function enableVaultEncryption(passphrase, hint = '') {
    if (!KV.Crypto.isAvailable()) {
      throw new Error('Web Crypto API unavailable. Open VaultLedger over http://localhost or https://.');
    }
    const { secretEntities, secretTxs, secretLogs, secretLocks, secretCards, secretCreds } = extractVaultSlice(state);
    const payload = {
      entities: secretEntities,
      transactions: secretTxs,
      auditLogs: secretLogs,
      monthLocks: secretLocks,
      cards: secretCards,
      credentials: secretCreds
    };
    const envelope = await KV.Crypto.encryptJSON(payload, passphrase);
    state.encryptedVault = envelope;
    state.settings.vaultEncrypted = true;
    state.settings.vaultHint = String(hint || '').trim();
    vaultPassphrase = passphrase;

    // Immediately overwrite localStorage with ciphertext-only state
    const publicSnapshot = stripVaultFromState(state);
    publicSnapshot.encryptedVault = envelope;
    writeToDisk(publicSnapshot);
    listeners.forEach((fn) => fn(state));
    return { count: secretEntities.length };
  }

  async function unlockEncryptedVault(passphrase) {
    if (!isVaultEncrypted()) return { ok: true, count: 0 };
    const decrypted = await KV.Crypto.decryptJSON(state.encryptedVault, passphrase);
    vaultPassphrase = passphrase;
    mergeVaultIntoState(decrypted);
    listeners.forEach((fn) => fn(state));
    return { ok: true, count: (decrypted.entities || []).length };
  }

  async function changeVaultPassphrase(currentPassphrase, newPassphrase, newHint = '') {
    if (!isVaultEncrypted()) throw new Error('Vault encryption is not enabled yet.');
    // Verify current passphrase first
    const decrypted = await KV.Crypto.decryptJSON(state.encryptedVault, currentPassphrase);
    if (vaultPassphrase) {
      // Re-encrypt live in-memory state if currently unlocked
      await enableVaultEncryption(newPassphrase, newHint);
    } else {
      const envelope = await KV.Crypto.encryptJSON(decrypted, newPassphrase);
      state.encryptedVault = envelope;
      state.settings.vaultHint = String(newHint || '').trim();
      const publicSnapshot = stripVaultFromState(state);
      publicSnapshot.encryptedVault = envelope;
      writeToDisk(publicSnapshot);
    }
    return true;
  }

  async function disableVaultEncryption(currentPassphrase) {
    if (!isVaultEncrypted()) return true;
    const decrypted = await KV.Crypto.decryptJSON(state.encryptedVault, currentPassphrase);
    if (!vaultPassphrase) mergeVaultIntoState(decrypted);
    vaultPassphrase = null;
    state.encryptedVault = null;
    state.settings.vaultEncrypted = false;
    state.settings.vaultHint = '';
    save();
    return true;
  }

  function lockVaultMemory() {
    if (!state) return;
    if (state.settings.vaultEncrypted && vaultPassphrase) {
      // Wipe plaintext secret records & cards from RAM immediately
      const stripped = stripVaultFromState(state);
      state.entities = stripped.entities;
      state.transactions = stripped.transactions;
      state.auditLogs = stripped.auditLogs;
      state.monthLocks = stripped.monthLocks;
      state.cards = [];
      state.credentials = [];
      vaultPassphrase = null;
    }
    listeners.forEach((fn) => fn(state));
  }

  // ---------- Encrypted Credit Card Vault CRUD ----------
  function getCards() {
    return Array.isArray(get().cards) ? get().cards : [];
  }

  function saveCard(data) {
    if (!Array.isArray(state.cards)) state.cards = [];
    const digits = KV.Cards.digitsOnly(data.number);
    const brand = data.brand && data.brand !== 'auto' ? data.brand : KV.Cards.detectBrand(digits);
    const now = new Date().toISOString();
    if (!data.id) {
      const card = {
        id: KV.Utils.uid('crd'),
        nickname: (data.nickname || '').trim() || `${KV.Cards.BRANDS[brand]?.label || 'Card'} •••• ${KV.Cards.last4(digits)}`,
        holderName: (data.holderName || '').trim(),
        number: digits,
        brand,
        expiry: KV.Cards.formatExpiry(data.expiry),
        cvv: String(data.cvv || '').replace(/\D/g, '').slice(0, 4),
        pin: String(data.pin || '').replace(/\D/g, '').slice(0, 6),
        bank: (data.bank || '').trim(),
        cardType: data.cardType || 'credit', // credit | debit | virtual
        scope: data.scope || 'business', // business | personal
        entityId: data.entityId || '',
        creditLimitPaise: KV.Utils.toPaise(data.creditLimit || 0),
        billingDay: data.billingDay ? Number(data.billingDay) : null,
        billingAddress: (data.billingAddress || '').trim(),
        notes: (data.notes || '').trim(),
        createdAt: now,
        updatedAt: now
      };
      state.cards.unshift(card);
      save();
      return card;
    } else {
      const idx = state.cards.findIndex((c) => c.id === data.id);
      if (idx === -1) return null;
      const updated = {
        ...state.cards[idx],
        nickname: (data.nickname || '').trim(),
        holderName: (data.holderName || '').trim(),
        number: digits,
        brand,
        expiry: KV.Cards.formatExpiry(data.expiry),
        cvv: String(data.cvv || '').replace(/\D/g, '').slice(0, 4),
        pin: String(data.pin || '').replace(/\D/g, '').slice(0, 6),
        bank: (data.bank || '').trim(),
        cardType: data.cardType || 'credit',
        scope: data.scope || 'business',
        entityId: data.entityId || '',
        creditLimitPaise: KV.Utils.toPaise(data.creditLimit || 0),
        billingDay: data.billingDay ? Number(data.billingDay) : null,
        billingAddress: (data.billingAddress || '').trim(),
        notes: (data.notes || '').trim(),
        updatedAt: now
      };
      state.cards[idx] = updated;
      save();
      return updated;
    }
  }

  function deleteCard(cardId) {
    if (!Array.isArray(state.cards)) return;
    state.cards = state.cards.filter((c) => c.id !== cardId);
    save();
  }

  // ---------- Encrypted Logins & Bank Accounts Vault CRUD ----------
  function getCredentials() {
    return Array.isArray(get().credentials) ? get().credentials : [];
  }

  function saveCredential(data) {
    if (!Array.isArray(state.credentials)) state.credentials = [];
    const now = new Date().toISOString();
    const record = {
      id: data.id || KV.Utils.uid('sec'),
      kind: data.kind === 'bank' ? 'bank' : 'login', // login | bank
      title: (data.title || '').trim(),
      url: (data.url || '').trim(),
      username: (data.username || '').trim(),
      password: String(data.password || ''),
      pin: String(data.pin || ''),
      bankName: (data.bankName || '').trim(),
      accountHolder: (data.accountHolder || '').trim(),
      accountNumber: (data.accountNumber || '').replace(/\s+/g, ''),
      routingCode: (data.routingCode || '').trim(), // IFSC / Routing / SWIFT
      upiId: (data.upiId || '').trim(),
      totpNote: (data.totpNote || '').trim(), // 2FA recovery notes
      entityId: data.entityId || '',
      scope: data.scope || 'business',
      notes: (data.notes || '').trim(),
      updatedAt: now
    };
    if (!data.id) {
      record.createdAt = now;
      state.credentials.unshift(record);
    } else {
      const idx = state.credentials.findIndex((c) => c.id === data.id);
      if (idx === -1) return null;
      record.createdAt = state.credentials[idx].createdAt || now;
      state.credentials[idx] = record;
    }
    save();
    return record;
  }

  function deleteCredential(credId) {
    if (!Array.isArray(state.credentials)) return;
    state.credentials = state.credentials.filter((c) => c.id !== credId);
    save();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function get() {
    if (!state) load();
    return state;
  }

  function getMember(id) {
    return get().members.find((m) => m.id === id) || null;
  }

  function memberName(id, short = false) {
    const m = getMember(id);
    if (!m) return 'Unknown';
    return short ? (m.shortName || m.name.split(' ')[0]) : m.name;
  }

  function getEntity(id) {
    return get().entities.find((e) => e.id === id) || null;
  }

  function getActiveUser() {
    return getMember(get().activeUserId) || get().members[0];
  }

  function visibleEntities(includeVault = false) {
    return get().entities.filter((e) => !e.isArchived && (includeVault || !e.isSecret));
  }

  function isMonthLocked(entityId, dateIso) {
    const mk = KV.Utils.monthKey(dateIso);
    return Boolean(get().monthLocks[`${entityId}::${mk}`]);
  }

  function toggleMonthLock(entityId, monthKey) {
    const key = `${entityId}::${monthKey}`;
    const actor = get().activeUserId;
    if (state.monthLocks[key]) {
      delete state.monthLocks[key];
      logAudit(entityId, null, actor, 'month_lock', `Unlocked month ${KV.Utils.monthLabel(monthKey)}`);
    } else {
      state.monthLocks[key] = { lockedBy: actor, lockedAt: new Date().toISOString() };
      logAudit(entityId, null, actor, 'month_lock', `Locked month ${KV.Utils.monthLabel(monthKey)} (reconciliation sign-off)`);
    }
    save();
  }

  function logAudit(entityId, txId, actorId, action, summary, diff = null) {
    state.auditLogs.unshift({
      id: KV.Utils.uid('al'),
      entityId,
      txId,
      actorId: actorId || state.activeUserId,
      action,
      summary,
      diff,
      at: new Date().toISOString()
    });
    if (state.auditLogs.length > 500) state.auditLogs.length = 500;
  }

  // Members CRUD
  function addMember({ name, phone = '', isPartner = false, color = null }) {
    const clean = name.trim();
    if (!clean) throw new Error('Member name is required');
    const m = {
      id: KV.Utils.uid('u'),
      name: clean,
      shortName: clean.split(/\s+/)[0],
      phone: phone.trim(),
      color: color || KV.Utils.PALETTE[state.members.length % KV.Utils.PALETTE.length],
      isPartner: !!isPartner,
      roleLabel: isPartner ? 'Partner' : 'Friend'
    };
    state.members.push(m);
    save();
    return m;
  }

  // Entities CRUD
  function saveEntity(data) {
    const isNew = !data.id;
    if (isNew) {
      const entity = {
        id: KV.Utils.uid('e'),
        name: data.name.trim(),
        type: data.type || 'company',
        icon: data.icon || KV.Utils.ENTITY_TYPES[data.type || 'company'].icon,
        color: data.color || KV.Utils.PALETTE[state.entities.length % KV.Utils.PALETTE.length],
        currency: data.currency || state.settings.defaultCurrency || 'INR',
        budgetPaise: KV.Utils.toPaise(data.budget || 0),
        isSecret: data.type === 'vault' || !!data.isSecret,
        isArchived: false,
        notes: (data.notes || '').trim(),
        members: data.members && data.members.length ? data.members : [{ userId: state.activeUserId, role: 'owner' }],
        createdAt: new Date().toISOString()
      };
      state.entities.push(entity);
      logAudit(entity.id, null, state.activeUserId, 'create', `Created entity "${entity.name}" (${entity.type})`);
      save();
      return entity;
    } else {
      const idx = state.entities.findIndex((e) => e.id === data.id);
      if (idx === -1) return null;
      const old = state.entities[idx];
      state.entities[idx] = {
        ...old,
        name: data.name.trim(),
        type: data.type || old.type,
        icon: data.icon || old.icon,
        color: data.color || old.color,
        currency: data.currency || old.currency,
        budgetPaise: data.budget !== undefined ? KV.Utils.toPaise(data.budget) : old.budgetPaise,
        isSecret: data.type === 'vault' || !!data.isSecret,
        notes: data.notes !== undefined ? data.notes.trim() : old.notes,
        members: data.members || old.members
      };
      logAudit(old.id, null, state.activeUserId, 'update', `Updated entity "${state.entities[idx].name}"`);
      save();
      return state.entities[idx];
    }
  }

  function archiveEntity(entityId, archived = true) {
    const e = getEntity(entityId);
    if (!e) return;
    e.isArchived = archived;
    logAudit(e.id, null, state.activeUserId, 'update', `${archived ? 'Archived' : 'Restored'} entity "${e.name}"`);
    save();
  }

  // Transactions CRUD with Inter-Entity Linked Mirroring & Edit Diff Audit
  function addTransaction(payload) {
    if (isMonthLocked(payload.entityId, payload.date)) {
      throw new Error(`Month ${KV.Utils.monthLabel(KV.Utils.monthKey(payload.date))} is locked for this entity.`);
    }

    const txId = KV.Utils.uid('tx');
    const entity = getEntity(payload.entityId);
    const tx = {
      id: txId,
      entityId: payload.entityId,
      type: payload.type || 'expense',
      title: payload.title.trim(),
      amountPaise: Number(payload.amountPaise || 0),
      mode: payload.mode || 'cash',
      category: payload.category || 'General',
      whereSpent: (payload.whereSpent || '').trim(),
      date: payload.date || KV.Utils.todayISO(),
      splitMode: payload.splitMode || 'equal',
      payers: payload.payers || [],
      splits: payload.splits || [],
      items: payload.items || [],
      fromUserId: payload.fromUserId || null,
      toUserId: payload.toUserId || null,
      linkedEntityId: payload.linkedEntityId || null,
      linkedTxId: null,
      isMirror: false,
      status: payload.autoConfirm ? 'confirmed' : 'pending',
      confirmedBy: [state.activeUserId],
      receiptData: payload.receiptData || null,
      notes: (payload.notes || '').trim(),
      createdBy: state.activeUserId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isDeleted: false
    };

    if (tx.type === 'inter_entity' && tx.linkedEntityId && tx.linkedEntityId !== tx.entityId) {
      const targetEntity = getEntity(tx.linkedEntityId);
      const mirrorId = KV.Utils.uid('txm');
      tx.linkedTxId = mirrorId;
      const mirrorTx = {
        ...tx,
        id: mirrorId,
        entityId: tx.linkedEntityId,
        linkedEntityId: tx.entityId,
        linkedTxId: tx.id,
        isMirror: true,
        title: `Received from ${entity?.name || 'Entity'}: ${tx.title}`,
        payers: [{ userId: tx.toUserId || state.activeUserId, paise: tx.amountPaise }],
        splits: [{ userId: tx.fromUserId || state.activeUserId, paise: tx.amountPaise }],
        notes: `Auto-linked mirror from ${entity?.name || 'Entity'}. ${tx.notes}`.trim()
      };
      state.transactions.unshift(mirrorTx);
      logAudit(targetEntity?.id || tx.linkedEntityId, mirrorId, state.activeUserId, 'create',
        `Mirror entry received from ${entity?.name || 'Entity'}: "${tx.title}" (${KV.Utils.formatMoney(tx.amountPaise, targetEntity?.currency || 'INR')})`);
    }

    state.transactions.unshift(tx);
    logAudit(tx.entityId, tx.id, state.activeUserId, 'create',
      `Created ${KV.Utils.TX_META[tx.type]?.label || tx.type}: "${tx.title}" (${KV.Utils.formatMoney(tx.amountPaise, entity?.currency || 'INR')})`);
    save();
    return tx;
  }

  function updateTransaction(txId, updates) {
    const idx = state.transactions.findIndex((t) => t.id === txId);
    if (idx === -1) throw new Error('Transaction not found');
    const old = state.transactions[idx];
    if (isMonthLocked(old.entityId, old.date)) {
      throw new Error(`Month ${KV.Utils.monthLabel(KV.Utils.monthKey(old.date))} is locked.`);
    }

    const diff = {};
    const fields = ['title', 'amountPaise', 'mode', 'category', 'whereSpent', 'date', 'type', 'notes'];
    fields.forEach((f) => {
      if (updates[f] !== undefined && updates[f] !== old[f]) {
        diff[f] = { from: old[f], to: updates[f] };
      }
    });

    const next = { ...old, ...updates, updatedAt: new Date().toISOString() };
    state.transactions[idx] = next;

    const entity = getEntity(next.entityId);
    const diffSummary = Object.keys(diff).length
      ? Object.entries(diff).map(([k, v]) => {
          if (k === 'amountPaise') {
            return `amount ${KV.Utils.formatMoney(v.from, entity?.currency)} → ${KV.Utils.formatMoney(v.to, entity?.currency)}`;
          }
          return `${k}: "${v.from}" → "${v.to}"`;
        }).join(', ')
      : 'updated split/details';

    logAudit(next.entityId, next.id, state.activeUserId, 'update',
      `Edited "${next.title}" (${diffSummary})`, diff);
    save();
    return next;
  }

  function softDeleteTransaction(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    if (isMonthLocked(tx.entityId, tx.date)) {
      throw new Error(`Month ${KV.Utils.monthLabel(KV.Utils.monthKey(tx.date))} is locked.`);
    }
    tx.isDeleted = true;
    tx.updatedAt = new Date().toISOString();
    if (tx.linkedTxId) {
      const m = state.transactions.find((t) => t.id === tx.linkedTxId);
      if (m) m.isDeleted = true;
    }
    logAudit(tx.entityId, tx.id, state.activeUserId, 'delete', `Soft-deleted "${tx.title}" (recoverable in Audit Log)`);
    save();
  }

  function restoreTransaction(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    tx.isDeleted = false;
    tx.updatedAt = new Date().toISOString();
    if (tx.linkedTxId) {
      const m = state.transactions.find((t) => t.id === tx.linkedTxId);
      if (m) m.isDeleted = false;
    }
    logAudit(tx.entityId, tx.id, state.activeUserId, 'restore', `Restored "${tx.title}"`);
    save();
  }

  function setTxStatus(txId, status) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    tx.status = status;
    tx.confirmedBy = tx.confirmedBy || [];
    if (status === 'confirmed' && !tx.confirmedBy.includes(state.activeUserId)) {
      tx.confirmedBy.push(state.activeUserId);
    }
    logAudit(tx.entityId, tx.id, state.activeUserId, status === 'confirmed' ? 'confirm' : 'dispute',
      `${status === 'confirmed' ? 'Confirmed (handshake)' : 'Flagged as disputed'}: "${tx.title}"`);
    save();
  }

  function setActiveUser(userId) {
    if (!getMember(userId)) return;
    state.activeUserId = userId;
    save();
  }

  function updateSettings(partial) {
    state.settings = { ...state.settings, ...partial };
    save();
  }

  function exportJSON() {
    return JSON.stringify(get(), null, 2);
  }

  async function exportEncryptedJSON(passphrase) {
    const env = await KV.Crypto.encryptJSON(get(), passphrase);
    return JSON.stringify(env, null, 2);
  }

  function importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (KV.Crypto.isEncryptedEnvelope(parsed)) {
      throw new Error('ENCRYPTED_BACKUP');
    }
    if (!parsed || !Array.isArray(parsed.entities) || !Array.isArray(parsed.transactions)) {
      throw new Error('Invalid VaultLedger backup file');
    }
    vaultPassphrase = null;
    state = parsed;
    save();
  }

  async function importEncryptedJSON(jsonText, passphrase) {
    const env = JSON.parse(jsonText);
    const decrypted = await KV.Crypto.decryptJSON(env, passphrase);
    if (!decrypted || !Array.isArray(decrypted.entities) || !Array.isArray(decrypted.transactions)) {
      throw new Error('Decrypted data is not a valid VaultLedger backup.');
    }
    vaultPassphrase = null;
    state = decrypted;
    save();
  }

  function resetDemo() {
    const appPinHash = state?.settings?.appPinHash;
    const vaultPinHash = state?.settings?.vaultPinHash;
    vaultPassphrase = null;
    state = KV.Seed.buildSeedState();
    state.settings.appPinHash = appPinHash;
    state.settings.vaultPinHash = vaultPinHash;
    save();
  }

  return {
    load, save, subscribe, get, ensureDefaultPins,
    isVaultEncrypted, isVaultDecryptedInMemory,
    enableVaultEncryption, unlockEncryptedVault, changeVaultPassphrase, disableVaultEncryption, lockVaultMemory,
    getCards, saveCard, deleteCard,
    getCredentials, saveCredential, deleteCredential,
    getMember, memberName, getEntity, getActiveUser, visibleEntities,
    isMonthLocked, toggleMonthLock,
    addMember, saveEntity, archiveEntity,
    addTransaction, updateTransaction, softDeleteTransaction, restoreTransaction, setTxStatus,
    setActiveUser, updateSettings, exportJSON, exportEncryptedJSON, importJSON, importEncryptedJSON, resetDemo
  };
})();
