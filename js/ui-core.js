window.KV = window.KV || {};

KV.UI = (() => {
  const ctx = {
    view: 'dashboard',
    selectedEntityId: null,
    vaultUnlocked: false,
    entityTab: 'ledger',
    entityFilter: 'all',
    ledgerFilters: { entityId: 'all', type: 'all', mode: 'all', status: 'all', q: '', showDeleted: false },
    vaultTab: 'ledgers',
    cardFilter: { q: '', scope: 'all' },
    credFilter: { q: '', kind: 'all' },
    splitsEntityId: 'master'
  };

  let lockMode = null; // 'app' | 'vault' | null
  let pinBuffer = '';
  let onVaultUnlockCb = null;
  let idleTimer = null;
  let lastActivityAt = Date.now();

  const VIEW_META = {
    dashboard: { title: 'Master Ledger', sub: 'Unified partner balances across companies, cash & trips' },
    entities: { title: 'Entities & Groups', sub: 'Unlimited companies, trips & private ledgers' },
    entity: { title: 'Entity Ledger', sub: 'Transactions, Splitwise splits & monthly lock' },
    ledger: { title: 'Full Ledger', sub: 'Every transaction — cash, bank, UPI, card & transfers' },
    splits: { title: 'Splitwise & Settle', sub: 'Smart debt simplification & one-click settle up' },
    people: { title: 'Partners & Cash', sub: 'Cash-in-hand wallets, bank movement & contact directory' },
    approvals: { title: 'Approvals & Audit', sub: 'Two-party handshake confirmation & immutable history' },
    reports: { title: 'Reports & Export', sub: 'Group summaries, CSV/Excel & print-ready PDF' },
    vault: { title: 'Secret Vault', sub: 'Protected private ledgers unlocked via Vault PIN / passphrase' }
  };

  function applyThemeAndStealth() {
    const { theme, stealthMode } = KV.Store.get().settings;
    document.documentElement.setAttribute('data-theme', theme || 'dark');
    document.body.classList.toggle('stealth-active', !!stealthMode);
    const themeBtn = document.getElementById('btn-theme');
    if (themeBtn) themeBtn.textContent = theme === 'light' ? '☾' : '☀';
    ['btn-stealth', 'btn-stealth-mobile'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.classList.toggle('active', !!stealthMode);
    });
  }

  function refreshChrome() {
    const state = KV.Store.get();
    const visible = KV.Store.visibleEntities(ctx.vaultUnlocked);
    const countEl = document.getElementById('nav-entity-count');
    if (countEl) countEl.textContent = String(visible.length);

    const pendingCount = state.transactions.filter((t) => !t.isDeleted && t.status === 'pending').length;
    const pBadge = document.getElementById('nav-pending-count');
    if (pBadge) {
      pBadge.textContent = String(pendingCount);
      pBadge.classList.toggle('hidden', pendingCount === 0);
    }

    // Active nav states
    document.querySelectorAll('.nav-item').forEach((btn) => {
      const v = btn.dataset.view;
      btn.classList.toggle('active', v === ctx.view || (ctx.view === 'entity' && v === 'entities'));
    });
    document.querySelectorAll('.bnav-item').forEach((btn) => {
      const v = btn.dataset.view;
      btn.classList.toggle('active', v === ctx.view || (ctx.view === 'entity' && v === 'entities'));
    });

    // Sidebar quick entity list
    const listEl = document.getElementById('sidebar-entity-list');
    if (listEl) {
      listEl.innerHTML = visible.map((e) => {
        const isActive = ctx.view === 'entity' && ctx.selectedEntityId === e.id;
        return `
          <button class="se-item ${isActive ? 'active' : ''}" data-open-entity="${KV.Utils.esc(e.id)}">
            <span class="se-dot" style="background:${KV.Utils.esc(e.color)}"></span>
            <span class="se-name">${KV.Utils.esc(e.name)}</span>
            <span class="se-type">${e.isSecret ? '🔒' : e.type === 'trip' ? '✈️' : ''}</span>
          </button>`;
      }).join('');
      listEl.querySelectorAll('[data-open-entity]').forEach((b) => {
        b.addEventListener('click', () => openEntity(b.dataset.openEntity));
      });
    }

    // Active user selector
    const uSel = document.getElementById('active-user-select');
    if (uSel) {
      uSel.innerHTML = state.members.map((m) =>
        `<option value="${KV.Utils.esc(m.id)}" ${m.id === state.activeUserId ? 'selected' : ''}>${KV.Utils.esc(m.name)}${m.isPartner ? ' ★' : ''}</option>`
      ).join('');
    }

    // Topbar title
    const meta = VIEW_META[ctx.view] || VIEW_META.dashboard;
    let title = meta.title;
    let sub = meta.sub;
    if (ctx.view === 'entity') {
      const ent = KV.Store.getEntity(ctx.selectedEntityId);
      if (ent) {
        title = `${ent.icon} ${ent.name}`;
        sub = ent.notes || `${KV.Utils.ENTITY_TYPES[ent.type]?.label || ent.type} • ${ent.currency}`;
      }
    }
    const tEl = document.getElementById('page-title');
    const sEl = document.getElementById('page-subtitle');
    if (tEl) tEl.textContent = title;
    if (sEl) sEl.textContent = sub;
  }

  function closeDrawer() {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.add('hidden');
  }

  function lockVaultNow({ silent = false } = {}) {
    KV.Store.lockVaultMemory();
    ctx.vaultUnlocked = false;
    if (ctx.view === 'vault') ctx.view = 'dashboard';
    if (ctx.view === 'entity' && (!ctx.selectedEntityId || !KV.Store.getEntity(ctx.selectedEntityId))) {
      ctx.view = 'dashboard';
    }
    if (!silent) KV.Utils.toast('Secret Vault locked & memory cleared');
    render();
  }

  function requestVaultUnlock(onSuccess) {
    if (KV.Store.isVaultEncrypted()) {
      KV.Modals.openVaultUnlockModal(() => {
        ctx.vaultUnlocked = true;
        if (onSuccess) onSuccess();
      });
    } else {
      showLock('vault', () => {
        ctx.vaultUnlocked = true;
        if (onSuccess) onSuccess();
      });
    }
  }

  function resetIdleTimer() {
    lastActivityAt = Date.now();
    if (idleTimer) clearTimeout(idleTimer);
    const mins = Number(KV.Store.get().settings.autoLockMinutes || 0);
    if (mins <= 0) return;
    idleTimer = setTimeout(() => {
      if (lockMode === 'app') return; // already locked
      const s = KV.Store.get().settings;
      const hadVault = ctx.vaultUnlocked || (KV.Store.isVaultEncrypted() && KV.Store.isVaultDecryptedInMemory());
      if (hadVault) {
        lockVaultNow({ silent: true });
      }
      if (s.pinEnabled) {
        showLock('app');
        KV.Utils.toast(`Auto-locked after ${mins} min inactivity`, 'warn');
      } else if (hadVault) {
        KV.Utils.toast(`Secret Vault auto-locked after ${mins} min inactivity`, 'warn');
      }
    }, mins * 60 * 1000);
  }

  function bindAutoLock() {
    let lastReset = 0;
    const bump = () => {
      const now = Date.now();
      if (now - lastReset < 1000) return;
      lastReset = now;
      resetIdleTimer();
    };
    ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'].forEach((ev) => {
      document.addEventListener(ev, bump, { passive: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        const s = KV.Store.get().settings;
        if (!s.lockOnHide) return;
        const hadVault = ctx.vaultUnlocked && KV.Store.isVaultEncrypted();
        if (hadVault) lockVaultNow({ silent: true });
        if (s.pinEnabled && !lockMode) showLock('app');
      } else {
        resetIdleTimer();
      }
    });
    resetIdleTimer();
  }

  function navigate(view, opts = {}) {
    if (view === 'vault' && !ctx.vaultUnlocked) {
      requestVaultUnlock(() => {
        ctx.view = 'vault';
        render();
      });
      return;
    }
    ctx.view = view;
    if (opts.entityId) ctx.selectedEntityId = opts.entityId;
    if (opts.entityTab) ctx.entityTab = opts.entityTab;
    closeDrawer();
    render();
    document.getElementById('content')?.scrollTo({ top: 0 });
  }

  function openEntity(entityId, tab = 'ledger') {
    const ent = KV.Store.getEntity(entityId);
    if (!ent) return;
    if (ent.isSecret && !ctx.vaultUnlocked) {
      requestVaultUnlock(() => {
        ctx.selectedEntityId = entityId;
        ctx.entityTab = tab;
        ctx.view = 'entity';
        render();
      });
      return;
    }
    ctx.selectedEntityId = entityId;
    ctx.entityTab = tab;
    ctx.view = 'entity';
    closeDrawer();
    render();
  }

  function render() {
    applyThemeAndStealth();
    refreshChrome();
    const root = document.getElementById('content');
    if (!root) return;
    KV.Views.renderView(root, ctx);
  }

  // ---------- Modal Engine ----------
  let modalCloseCb = null;
  function openModal(html, { size = '', onClose = null, onMount = null } = {}) {
    const root = document.getElementById('modal-root');
    const dialog = document.getElementById('modal-dialog');
    dialog.className = `modal-dialog ${size}`.trim();
    dialog.innerHTML = html;
    modalCloseCb = onClose;
    root.classList.remove('hidden');
    dialog.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
    if (onMount) onMount(dialog);
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    root.classList.add('hidden');
    document.getElementById('modal-dialog').innerHTML = '';
    if (modalCloseCb) {
      const fn = modalCloseCb;
      modalCloseCb = null;
      fn();
    }
  }

  // ---------- Lock Screen (App PIN & Separate Vault PIN) ----------
  function showLock(mode = 'app', onUnlock = null) {
    lockMode = mode;
    pinBuffer = '';
    onVaultUnlockCb = onUnlock;
    const screen = document.getElementById('lock-screen');
    const title = document.getElementById('lock-title');
    const sub = document.getElementById('lock-subtitle');
    const err = document.getElementById('pin-error');
    const cancel = document.getElementById('lock-cancel-btn');
    const hint = document.getElementById('lock-hint');

    err.textContent = '';
    if (mode === 'vault') {
      title.textContent = '🔒 Secret Vault Locked';
      sub.textContent = 'Enter your separate Secret Vault PIN to reveal hidden ledgers';
      cancel.classList.remove('hidden');
      hint.innerHTML = 'Default Secret Vault PIN: <strong>9999</strong> (changeable in Settings)';
    } else {
      title.textContent = 'VaultLedger Locked';
      sub.textContent = 'Enter your 4-digit App PIN to continue';
      cancel.classList.add('hidden');
      hint.innerHTML = 'Default App PIN: <strong>1234</strong> &bull; Secret Vault PIN: <strong>9999</strong>';
    }
    updatePinDots();
    screen.classList.remove('hidden');
  }

  function hideLock() {
    document.getElementById('lock-screen').classList.add('hidden');
    pinBuffer = '';
    lockMode = null;
  }

  function updatePinDots() {
    document.querySelectorAll('#pin-dots span').forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < pinBuffer.length);
    });
  }

  async function handlePinKey(key) {
    if (!lockMode) return;
    const err = document.getElementById('pin-error');
    err.textContent = '';
    if (key === 'clear') {
      pinBuffer = '';
    } else if (key === 'back') {
      pinBuffer = pinBuffer.slice(0, -1);
    } else if (/^\d$/.test(key) && pinBuffer.length < 4) {
      pinBuffer += key;
    }
    updatePinDots();

    if (pinBuffer.length === 4) {
      const h = await KV.Utils.hashPin(pinBuffer);
      const settings = KV.Store.get().settings;
      if (lockMode === 'vault') {
        if (h === settings.vaultPinHash) {
          const cb = onVaultUnlockCb;
          onVaultUnlockCb = null;
          hideLock();
          KV.Utils.toast('Secret Vault unlocked');
          if (cb) cb();
        } else {
          err.textContent = 'Incorrect Secret Vault PIN';
          pinBuffer = '';
          updatePinDots();
        }
      } else {
        if (h === settings.appPinHash) {
          hideLock();
          KV.Utils.toast('Welcome back');
        } else if (h === settings.vaultPinHash) {
          // Entering Vault PIN at App Lock unlocks app (and unencrypted vault only)
          if (!KV.Store.isVaultEncrypted()) ctx.vaultUnlocked = true;
          hideLock();
          KV.Utils.toast(KV.Store.isVaultEncrypted() ? 'App unlocked (Vault requires passphrase)' : 'Unlocked with Secret Vault access');
          render();
        } else {
          err.textContent = 'Incorrect PIN — try again';
          pinBuffer = '';
          updatePinDots();
        }
      }
    }
  }

  function bindLockEvents() {
    document.getElementById('pin-pad')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-key]');
      if (btn) handlePinKey(btn.dataset.key);
    });
    document.getElementById('lock-cancel-btn')?.addEventListener('click', hideLock);
    document.addEventListener('keydown', (e) => {
      if (!lockMode) return;
      if (/^\d$/.test(e.key)) handlePinKey(e.key);
      else if (e.key === 'Backspace') handlePinKey('back');
      else if (e.key === 'Escape' && lockMode === 'vault') hideLock();
    });
  }

  return {
    ctx, render, navigate, openEntity, refreshChrome,
    applyThemeAndStealth, openModal, closeModal,
    showLock, hideLock, bindLockEvents, closeDrawer,
    lockVaultNow, requestVaultUnlock, resetIdleTimer, bindAutoLock
  };
})();
