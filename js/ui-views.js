window.KV = window.KV || {};

KV.Views = (() => {
  const U = () => KV.Utils;
  const S = () => KV.Store;
  const SP = () => KV.Splits;

  function avatarHtml(userId, sizeCls = '') {
    const m = S().getMember(userId);
    if (!m) return `<span class="avatar ${sizeCls}" style="background:#64748b">?</span>`;
    return `<span class="avatar ${sizeCls}" style="background:${U().esc(m.color)}" title="${U().esc(m.name)}">${U().esc(U().initials(m.name))}</span>`;
  }

  function statusBadge(tx) {
    if (tx.isDeleted) return `<span class="badge badge-muted">Deleted</span>`;
    if (tx.status === 'confirmed') return `<span class="badge badge-brand">✓ Confirmed</span>`;
    if (tx.status === 'disputed') return `<span class="badge badge-danger">⚠ Disputed</span>`;
    return `<span class="badge badge-warn">⏳ Pending</span>`;
  }

  function masterEntities(state, ctx) {
    return state.entities.filter((e) => {
      if (e.isArchived) return false;
      if (e.isSecret && !ctx.vaultUnlocked) return false;
      if (e.type === 'company') return true;
      if (e.type === 'trip') return !!state.settings.includeTripsInMaster;
      if (e.type === 'personal' || e.type === 'vault') return !!state.settings.includePersonalInMaster;
      return true;
    });
  }

  function renderTxRow(tx, { showEntity = true } = {}) {
    const state = S().get();
    const activeId = state.activeUserId;
    const ent = S().getEntity(tx.entityId);
    const meta = U().TX_META[tx.type] || U().TX_META.expense;
    const cur = ent?.currency || 'INR';
    const deltas = SP().txDeltas(tx);
    const myDelta = deltas[activeId] || 0;
    const payersText = (tx.payers && tx.payers.length)
      ? tx.payers.map((p) => `${S().memberName(p.userId, true)}${tx.payers.length > 1 ? ` ${U().formatMoney(p.paise, cur)}` : ''}`).join(' + ')
      : S().memberName(tx.fromUserId, true);

    let impactHtml = `<span class="muted">Entity record</span>`;
    if (myDelta > 0) impactHtml = `<span class="pos">you get ${U().moneySpan(myDelta, cur)}</span>`;
    else if (myDelta < 0) impactHtml = `<span class="neg">you owe ${U().moneySpan(Math.abs(myDelta), cur)}</span>`;

    return `
      <div class="tx-row" data-open-tx="${U().esc(tx.id)}" style="cursor:pointer;">
        <div class="tx-icon" style="background:${meta.color}22;color:${meta.color}">${meta.icon}</div>
        <div class="tx-main">
          <div class="tx-title">
            <span>${U().esc(tx.title)}</span>
            ${tx.linkedEntityId ? `<span class="badge badge-info">⇄ Linked</span>` : ''}
            ${tx.receiptData ? `<span class="badge badge-muted">📎 Proof</span>` : ''}
            ${tx.status === 'pending' ? `<span class="badge badge-warn">Pending</span>` : ''}
            ${tx.status === 'disputed' ? `<span class="badge badge-danger">Disputed</span>` : ''}
          </div>
          <div class="tx-sub">
            ${showEntity && ent ? `<span style="color:${U().esc(ent.color)};font-weight:600;">${U().esc(ent.name)}</span> &bull;` : ''}
            <span>${U().esc(U().formatDate(tx.date))}</span> &bull;
            <span>${U().esc(U().MODE_LABELS[tx.mode] || tx.mode)}</span> &bull;
            <span>Paid: ${U().esc(payersText)}</span>
            ${tx.whereSpent ? ` &bull; <span>📍 ${U().esc(tx.whereSpent)}</span>` : ''}
          </div>
        </div>
        <div class="tx-amount-col">
          <div class="tx-amount">${U().moneySpan(tx.amountPaise, cur)}</div>
          <div class="tx-impact">${impactHtml}</div>
        </div>
      </div>`;
  }

  function renderBarChart(entries, currency = 'INR', emptyMsg = 'No expenses recorded yet.') {
    if (!entries.length) return `<div class="muted" style="font-size:13px;padding:12px 0;">${U().esc(emptyMsg)}</div>`;
    const max = Math.max(...entries.map((e) => e.value), 1);
    return `<div class="bar-list">${entries.map((e, i) => {
      const pct = Math.max(4, Math.round((e.value / max) * 100));
      const color = e.color || U().PALETTE[i % U().PALETTE.length];
      return `
        <div class="bar-row">
          <div class="bar-meta">
            <span>${U().esc(e.label)}</span>
            <strong class="num">${U().moneySpan(e.value, currency)}</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${U().esc(color)}"></div></div>
        </div>`;
    }).join('')}</div>`;
  }

  // =========================================================================
  // 1. MASTER LEDGER DASHBOARD
  // =========================================================================
  function renderDashboard(root, ctx) {
    const state = S().get();
    const active = S().getActiveUser();
    const scopedEntities = masterEntities(state, ctx);
    const scopedIds = new Set(scopedEntities.map((e) => e.id));
    const scopedTxs = state.transactions.filter((t) => !t.isDeleted && scopedIds.has(t.entityId));

    const balances = SP().computeNetBalances(scopedTxs, { skipInterEntityMirror: true });
    const myNet = balances[active.id] || 0;
    const wallets = SP().computeCashWallets(scopedTxs);
    const myCash = wallets[active.id]?.cash || 0;

    const totalExpense = scopedTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountPaise, 0);
    const totalIncome = scopedTxs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountPaise, 0);
    const pendingTxs = state.transactions.filter((t) => !t.isDeleted && t.status === 'pending' && scopedIds.has(t.entityId));

    const simplified = SP().simplifyDebts(balances);
    const myEdges = simplified.filter((e) => e.from === active.id || e.to === active.id);

    // Partner × Company Matrix
    const partners = state.members.filter((m) => m.isPartner);
    const matrixEntities = state.entities.filter((e) => !e.isArchived && (!e.isSecret || ctx.vaultUnlocked) && (e.type === 'company' || (state.settings.includeTripsInMaster && e.type === 'trip')));

    // Category breakdown
    const catMap = {};
    scopedTxs.filter((t) => t.type === 'expense').forEach((t) => {
      catMap[t.category || 'General'] = (catMap[t.category || 'General'] || 0) + t.amountPaise;
    });
    const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value }));

    const companySpendEntries = matrixEntities.map((e) => ({
      label: `${e.icon} ${e.name}`,
      value: scopedTxs.filter((t) => t.entityId === e.id && t.type === 'expense').reduce((s, t) => s + t.amountPaise, 0),
      color: e.color
    })).filter((e) => e.value > 0).sort((a, b) => b.value - a.value);

    root.innerHTML = `
      <div class="toolbar">
        <div class="filters">
          <button class="toggle-pill ${state.settings.includeTripsInMaster ? 'on' : ''}" id="toggle-inc-trips">
            <span>✈️</span> Include Trips ${state.settings.includeTripsInMaster ? 'ON' : 'OFF'}
          </button>
          <button class="toggle-pill ${state.settings.includePersonalInMaster ? 'on' : ''}" id="toggle-inc-personal">
            <span>📒</span> Include Personal ${state.settings.includePersonalInMaster ? 'ON' : 'OFF'}
          </button>
        </div>
        <div class="filters">
          <button class="btn btn-sm btn-outline" data-nav="splits">⇄ Simplify &amp; Settle</button>
          <button class="btn btn-sm btn-soft" id="dash-new-entity">+ New Entity</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card hero ${myNet < 0 ? 'neg-card' : ''}">
          <div class="kpi-label">Net Master Balance (${U().esc(active.shortName)})</div>
          <div class="kpi-val ${myNet > 0 ? 'pos' : myNet < 0 ? 'neg' : ''}">${U().moneySpan(myNet, 'INR', { plus: true })}</div>
          <div class="kpi-foot">${myNet > 0 ? 'Partners/group owe you net' : myNet < 0 ? 'You owe net across entities' : 'All settled up!'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">💵 Cash-in-Hand Flow</div>
          <div class="kpi-val">${U().moneySpan(myCash, 'INR', { plus: true })}</div>
          <div class="kpi-foot">Net cash movement for ${U().esc(active.shortName)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">🧾 Total Expenses (${scopedEntities.length} entities)</div>
          <div class="kpi-val">${U().moneySpan(totalExpense)}</div>
          <div class="kpi-foot">Income recorded: ${U().moneySpan(totalIncome)}</div>
        </div>
        <div class="kpi-card" style="cursor:pointer;" data-nav="approvals">
          <div class="kpi-label">⏳ Pending Handshakes</div>
          <div class="kpi-val" style="color:${pendingTxs.length ? 'var(--warn)' : 'var(--brand)'}">${pendingTxs.length}</div>
          <div class="kpi-foot">${pendingTxs.length ? 'Tap to confirm or flag' : 'Everything verified ✓'}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Partner × Entity Master Matrix</h3>
            <p class="card-sub">Live net position across every company (+ means owed to partner, - means partner owes)</p>
          </div>
          <button class="btn btn-xs btn-outline" id="btn-copy-master-wa">Copy WhatsApp Summary</button>
        </div>
        <div class="table-wrap">
          <table class="matrix-table">
            <thead>
              <tr>
                <th>Entity</th>
                ${partners.map((p) => `<th>${U().esc(p.shortName)}</th>`).join('')}
                <th>Spend</th>
              </tr>
            </thead>
            <tbody>
              ${matrixEntities.map((ent) => {
                const s = SP().entitySummary(ent.id, state.transactions);
                return `
                  <tr style="cursor:pointer;" data-open-entity="${U().esc(ent.id)}">
                    <td><strong>${U().esc(ent.icon)} ${U().esc(ent.name)}</strong></td>
                    ${partners.map((p) => {
                      const v = s.balances[p.id] || 0;
                      return `<td class="${v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted'}">${U().moneySpan(v, ent.currency, { plus: true })}</td>`;
                    }).join('')}
                    <td><strong>${U().moneySpan(s.totalSpend, ent.currency)}</strong></td>
                  </tr>`;
              }).join('')}
              <tr style="background:var(--surface-muted);font-weight:700;">
                <td>TOTAL NET (Combined)</td>
                ${partners.map((p) => {
                  const v = balances[p.id] || 0;
                  return `<td class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${U().moneySpan(v, 'INR', { plus: true })}</td>`;
                }).join('')}
                <td>${U().moneySpan(totalExpense)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Smart Settle Suggestions</h3>
              <p class="card-sub">Minimum transfers to clear combined master balances</p>
            </div>
            <button class="btn btn-xs btn-soft" data-nav="splits">View All</button>
          </div>
          ${simplified.length ? `<div style="display:flex;flex-direction:column;gap:9px;">
            ${simplified.slice(0, 5).map((edge) => `
              <div class="settle-row">
                ${avatarHtml(edge.from, 'avatar-sm')}
                <div class="settle-flow">
                  <strong>${U().esc(S().memberName(edge.from, true))}</strong>
                  <span class="settle-arrow">→</span>
                  <strong>${U().esc(S().memberName(edge.to, true))}</strong>
                  <span class="badge ${edge.to === active.id ? 'badge-brand' : edge.from === active.id ? 'badge-danger' : 'badge-muted'}">
                    ${U().moneySpan(edge.paise)}
                  </span>
                </div>
                <button class="btn btn-xs btn-primary" data-settle-from="${U().esc(edge.from)}" data-settle-to="${U().esc(edge.to)}" data-settle-amt="${edge.paise}" data-settle-entity="${U().esc(matrixEntities[0]?.id || '')}">Settle</button>
              </div>
            `).join('')}
          </div>` : `<div class="empty-state"><div class="empty-icon">🎉</div><div>All partners are completely settled up!</div></div>`}
          ${myEdges.length === 0 && simplified.length > 0 ? `<p class="muted" style="margin:10px 0 0;font-size:12px;">You personally have ₹0 net pending.</p>` : ''}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Spend by Category</h3>
              <p class="card-sub">Where money was spent across active entities</p>
            </div>
          </div>
          ${renderBarChart(catEntries)}
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Entity Spend Comparison</h3>
          </div>
          ${renderBarChart(companySpendEntries, 'INR', 'Add expenses to compare companies.')}
        </div>
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Recent Entries</h3>
              <p class="card-sub">Tap any entry to edit, confirm or inspect proof</p>
            </div>
            <button class="btn btn-xs btn-ghost" data-nav="ledger">Open Ledger →</button>
          </div>
          <div class="tx-list">
            ${scopedTxs.slice(0, 6).map((tx) => renderTxRow(tx)).join('') || `<div class="muted">No entries yet.</div>`}
          </div>
        </div>
      </div>
    `;

    root.querySelector('#toggle-inc-trips')?.addEventListener('click', () => {
      S().updateSettings({ includeTripsInMaster: !state.settings.includeTripsInMaster });
      KV.UI.render();
    });
    root.querySelector('#toggle-inc-personal')?.addEventListener('click', () => {
      S().updateSettings({ includePersonalInMaster: !state.settings.includePersonalInMaster });
      KV.UI.render();
    });
    root.querySelector('#dash-new-entity')?.addEventListener('click', () => KV.Modals.openEntityModal());
    root.querySelector('#btn-copy-master-wa')?.addEventListener('click', () => copyWhatsAppSummary(null, scopedEntities, scopedTxs, simplified));
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 2. ENTITIES & GROUPS DIRECTORY (+ Secret Vault Ledgers & Card Vault Tabs)
  // =========================================================================
  let revealedCards = new Set();
  let revealedCreds = new Set();
  const remaskTimers = new Map();

  function renderCredsVaultSection(root, ctx) {
    const SEC = KV.Secrets;
    const allCreds = S().getCredentials();
    const cf = ctx.credFilter || { q: '', kind: 'all' };
    const q = (cf.q || '').toLowerCase().trim();

    const filtered = allCreds.filter((c) => {
      if (cf.kind !== 'all' && c.kind !== cf.kind) return false;
      if (!q) return true;
      const ent = c.entityId ? S().getEntity(c.entityId) : null;
      return `${c.title} ${c.username} ${c.bankName} ${c.url} ${c.upiId} ${ent?.name || ''}`.toLowerCase().includes(q);
    });

    return `
      <div class="toolbar">
        <div class="filters">
          <input class="input" id="cr-search" placeholder="Search logins, banks, UPI..." value="${U().esc(cf.q || '')}" style="max-width:250px;padding:6px 10px;" />
          <div class="seg">
            ${[['all', 'All'], ['login', 'Logins'], ['bank', 'Bank Accounts']].map(([k, lbl]) =>
              `<button data-ckind="${k}" class="${cf.kind === k ? 'active' : ''}">${lbl}</button>`
            ).join('')}
          </div>
        </div>
        <div class="filters">
          <button class="btn btn-sm btn-outline" id="btn-add-bank">+ Bank Account</button>
          <button class="btn btn-sm btn-primary" id="btn-add-login">+ Add Login</button>
        </div>
      </div>

      ${!S().isVaultEncrypted() ? `<div class="card" style="border-color:rgba(245,158,11,0.38);background:var(--warn-soft);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div style="font-size:12.5px;"><strong>Enable AES-256-GCM before saving real passwords or bank accounts.</strong></div>
        <button class="btn btn-xs btn-primary" id="btn-card-enc-prompt">Encrypt Vault Now</button>
      </div>` : ''}

      <div class="grid-auto">
        ${filtered.map((item) => {
          const isRev = revealedCreds.has(item.id);
          const ent = item.entityId ? S().getEntity(item.entityId) : null;
          const isBank = item.kind === 'bank';
          const safeHref = item.url ? SEC.safeUrl(item.url) : '';
          return `
            <div class="card" style="display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;align-items:flex-start;gap:10px;">
                <div class="entity-icon" style="background:${isBank ? 'var(--sky-soft)' : 'var(--info-soft)'};width:38px;height:38px;font-size:17px;">${isBank ? '🏦' : '🔑'}</div>
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:700;font-size:14.5px;" class="truncate">${U().esc(item.title)}</div>
                  <div class="muted" style="font-size:11.5px;">${isBank ? U().esc(item.bankName || 'Bank Account') : U().esc(item.username || 'Login')}${ent ? ` • ${U().esc(ent.name)}` : ''}</div>
                </div>
                <span class="badge ${isBank ? 'badge-sky' : 'badge-info'}">${isBank ? 'Bank' : 'Login'}</span>
              </div>

              <div class="split-box" style="gap:6px;padding:10px;font-size:12.5px;">
                ${isBank ? `
                  <div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">Account #</span><span class="mono">${U().esc(isRev ? (item.accountNumber || '—') : SEC.maskAccount(item.accountNumber))}</span></div>
                  ${item.routingCode ? `<div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">IFSC / Routing</span><span class="mono">${U().esc(item.routingCode)}</span></div>` : ''}
                  ${item.upiId ? `<div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">UPI ID</span><span class="mono">${U().esc(item.upiId)}</span></div>` : ''}
                ` : `
                  ${safeHref ? `<div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">URL</span><a href="${U().esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="truncate" style="max-width:190px;">${U().esc(item.url)}</a></div>` : ''}
                  <div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">Username</span><span class="mono truncate" style="max-width:190px;">${U().esc(item.username || '—')}</span></div>
                `}
                <div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">Password</span><span class="mono">${isRev ? U().esc(item.password || '—') : (item.password ? '••••••••••••' : '—')}</span></div>
                ${item.pin ? `<div style="display:flex;justify-content:space-between;gap:8px;"><span class="muted">Tx PIN</span><span class="mono">${isRev ? U().esc(item.pin) : '••••'}</span></div>` : ''}
              </div>

              <div class="bc-actions">
                <button class="btn btn-xs ${isRev ? 'btn-soft' : 'btn-outline'}" data-toggle-cred="${U().esc(item.id)}">${isRev ? '🙈 Hide' : '👁 Reveal (20s)'}</button>
                ${isBank && item.accountNumber ? `<button class="btn btn-xs btn-outline" data-copy-cred="${U().esc(item.id)}::accountNumber">Copy Acct</button>` : ''}
                ${!isBank && item.username ? `<button class="btn btn-xs btn-outline" data-copy-cred="${U().esc(item.id)}::username">Copy User</button>` : ''}
                ${item.password ? `<button class="btn btn-xs btn-outline" data-copy-cred="${U().esc(item.id)}::password">Copy Pass</button>` : ''}
                ${isBank && item.upiId ? `<button class="btn btn-xs btn-outline" data-copy-cred="${U().esc(item.id)}::upiId">Copy UPI</button>` : ''}
                <button class="btn btn-xs btn-ghost" style="margin-left:auto;" data-edit-cred="${U().esc(item.id)}">Edit</button>
              </div>
            </div>`;
        }).join('') || `
          <div class="card empty-state" style="grid-column:1 / -1;">
            <div class="empty-icon">🔑</div>
            <div><strong>No logins or bank accounts saved yet.</strong></div>
            <div style="font-size:12.5px;">Encrypted with AES-256-GCM, masked by default, with a built-in strong password generator.</div>
            <div style="display:flex;gap:8px;margin-top:6px;">
              <button class="btn btn-outline btn-sm" id="btn-empty-add-bank">+ Bank Account</button>
              <button class="btn btn-primary btn-sm" id="btn-empty-add-login">+ Add Login</button>
            </div>
          </div>`}
      </div>
    `;
  }

  function renderCardsVaultSection(root, ctx) {
    const state = S().get();
    const C = KV.Cards;
    const allCards = S().getCards();
    const cf = ctx.cardFilter || { q: '', scope: 'all' };
    const q = (cf.q || '').toLowerCase().trim();

    const filtered = allCards.filter((c) => {
      if (cf.scope === 'business' && c.scope !== 'business') return false;
      if (cf.scope === 'personal' && c.scope !== 'personal') return false;
      if ((cf.scope === 'credit' || cf.scope === 'debit' || cf.scope === 'virtual') && c.cardType !== cf.scope) return false;
      if (!q) return true;
      const ent = c.entityId ? S().getEntity(c.entityId) : null;
      return `${c.nickname} ${c.bank} ${c.holderName} ${c.number.slice(-4)} ${c.brand} ${ent?.name || ''}`.toLowerCase().includes(q);
    });

    return `
      <div class="toolbar">
        <div class="filters">
          <input class="input" id="cv-search" placeholder="Search bank, last 4, nickname..." value="${U().esc(cf.q || '')}" style="max-width:250px;padding:6px 10px;" />
          <div class="seg" id="cv-scope-seg">
            ${[['all', 'All'], ['business', 'Business'], ['personal', 'Personal'], ['virtual', 'Virtual']].map(([k, lbl]) =>
              `<button data-cscope="${k}" class="${cf.scope === k ? 'active' : ''}">${lbl}</button>`
            ).join('')}
          </div>
        </div>
        <button class="btn btn-primary btn-sm" id="btn-add-card">+ Add Card</button>
      </div>

      ${!S().isVaultEncrypted() ? `<div class="card" style="border-color:rgba(245,158,11,0.38);background:var(--warn-soft);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div style="font-size:12.5px;"><strong>Enable AES-256-GCM before storing real cards:</strong> Right now your vault is PIN-gated only. Encrypt it so card numbers, CVVs &amp; PINs are never saved as readable JSON in browser storage.</div>
        <button class="btn btn-xs btn-primary" id="btn-card-enc-prompt">Encrypt Vault Now</button>
      </div>` : ''}

      <div class="card-vault-grid">
        ${filtered.map((card) => {
          const b = C.BRANDS[card.brand] || C.BRANDS.other;
          const isRev = revealedCards.has(card.id);
          const expSt = C.expiryStatus(card.expiry);
          const ent = card.entityId ? S().getEntity(card.entityId) : null;
          return `
            <div class="bank-card-wrap">
              <div class="bank-card-visual" style="background:${b.grad};">
                <div class="bc-top">
                  <div>
                    <div class="bc-nick">${U().esc(card.nickname)}</div>
                    <div class="bc-bank">${U().esc(card.bank || (card.cardType.charAt(0).toUpperCase() + card.cardType.slice(1) + ' Card'))}</div>
                  </div>
                  <span class="bc-brand">${U().esc(b.label)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <div class="bc-chip"></div>
                  ${expSt.state === 'expired' ? `<span class="badge badge-danger">Expired</span>` : expSt.state === 'soon' ? `<span class="badge badge-warn">Expiring Soon</span>` : ''}
                  ${card.cardType === 'virtual' ? `<span class="badge badge-sky">Virtual</span>` : ''}
                </div>
                <div class="bc-number">${U().esc(isRev ? C.formatNumber(card.number) : C.maskNumber(card.number))}</div>
                <div class="bc-bottom">
                  <div style="min-width:0;flex:1;">
                    <div class="bc-lbl">Cardholder</div>
                    <div class="bc-val truncate" style="font-family:var(--font);">${U().esc(card.holderName || '—')}</div>
                  </div>
                  <div>
                    <div class="bc-lbl">Expires</div>
                    <div class="bc-val">${U().esc(card.expiry || '—')}</div>
                  </div>
                  <div>
                    <div class="bc-lbl">CVV</div>
                    <div class="bc-val">${isRev ? U().esc(card.cvv || '—') : (card.cvv ? '•••' : '—')}</div>
                  </div>
                  ${card.pin ? `<div>
                    <div class="bc-lbl">PIN</div>
                    <div class="bc-val">${isRev ? U().esc(card.pin) : '••••'}</div>
                  </div>` : ''}
                </div>
              </div>

              <div class="bc-meta">
                <span>${card.scope === 'business' ? '🏢 Business' : '👤 Personal'}${ent ? ` • ${U().esc(ent.name)}` : ''}</span>
                <span>${card.creditLimitPaise > 0 ? `Limit ${U().formatMoney(card.creditLimitPaise)}` : ''}${card.billingDay ? ` • Bill day ${card.billingDay}` : ''}</span>
              </div>

              <div class="bc-actions">
                <button class="btn btn-xs ${isRev ? 'btn-soft' : 'btn-outline'}" data-toggle-card="${U().esc(card.id)}">${isRev ? '🙈 Hide' : '👁 Reveal (20s)'}</button>
                <button class="btn btn-xs btn-outline" data-copy-card="${U().esc(card.id)}::number">Copy #</button>
                ${card.cvv ? `<button class="btn btn-xs btn-outline" data-copy-card="${U().esc(card.id)}::cvv">Copy CVV</button>` : ''}
                ${card.expiry ? `<button class="btn btn-xs btn-outline" data-copy-card="${U().esc(card.id)}::expiry">Copy Exp</button>` : ''}
                <button class="btn btn-xs btn-ghost" style="margin-left:auto;" data-edit-card="${U().esc(card.id)}">Edit</button>
              </div>
            </div>`;
        }).join('') || `
          <div class="card empty-state" style="grid-column:1 / -1;">
            <div class="empty-icon">💳</div>
            <div><strong>No cards saved yet.</strong></div>
            <div style="font-size:12.5px;">Store business or personal credit, debit &amp; virtual cards securely — masked by default, encrypted with AES-256-GCM, and auto-cleared from memory on lock.</div>
            <button class="btn btn-primary btn-sm" id="btn-empty-add-card" style="margin-top:6px;">+ Add Your First Card</button>
          </div>`}
      </div>
    `;
  }

  function renderEntities(root, ctx, forceVaultOnly = false) {
    const state = S().get();
    const activeId = state.activeUserId;
    let list = state.entities.filter((e) => !e.isArchived);
    if (forceVaultOnly) {
      list = list.filter((e) => e.isSecret);
    } else {
      list = list.filter((e) => !e.isSecret || ctx.vaultUnlocked);
      if (ctx.entityFilter !== 'all') list = list.filter((e) => e.type === ctx.entityFilter);
    }

    const vTab = forceVaultOnly ? (ctx.vaultTab || 'ledgers') : 'ledgers';
    const cardCount = S().getCards().length;
    const credCount = S().getCredentials().length;

    root.innerHTML = `
      <div class="toolbar">
        ${forceVaultOnly
          ? `<div class="filters">
               <span class="badge ${S().isVaultEncrypted() ? 'badge-brand' : 'badge-warn'}">${S().isVaultEncrypted() ? '🛡️ AES-256-GCM Encrypted' : '🔓 PIN-Only (Not Yet Encrypted)'}</span>
               ${!S().isVaultEncrypted() ? `<button class="btn btn-xs btn-primary" id="btn-upgrade-enc">Enable AES-256 Encryption</button>` : ''}
               <button class="btn btn-xs btn-outline" id="btn-relock-vault">🔒 Re-lock &amp; Wipe RAM</button>
             </div>`
          : `<div class="seg" id="entity-filter-seg">
               ${['all', 'company', 'trip', 'personal'].map((f) =>
                 `<button data-ef="${f}" class="${ctx.entityFilter === f ? 'active' : ''}">${f === 'all' ? 'All' : U().ENTITY_TYPES[f].label}</button>`
               ).join('')}
             </div>`}
        ${(!forceVaultOnly || vTab === 'ledgers') ? `<button class="btn btn-primary btn-sm" id="btn-create-entity">
          + ${forceVaultOnly ? 'New Secret Ledger' : 'Create Entity'}
        </button>` : ''}
      </div>

      ${forceVaultOnly ? `
        <div class="card" style="border-color:${S().isVaultEncrypted() ? 'rgba(16,185,129,0.32)' : 'rgba(245,158,11,0.32)'};background:${S().isVaultEncrypted() ? 'var(--brand-soft)' : 'var(--warn-soft)'};">
          <div style="font-size:13px;">${S().isVaultEncrypted()
            ? `<strong>AES-256-GCM Active:</strong> Secret entities, amounts, notes, receipts <strong>and saved cards</strong> are encrypted client-side with PBKDF2-SHA256 before writing to storage. Re-locking wipes plaintext from memory immediately. Auto-lock: <strong>${S().get().settings.autoLockMinutes ? S().get().settings.autoLockMinutes + ' min' : 'Off'}</strong>.`
            : `<strong>Upgrade Recommended:</strong> Right now your Secret Vault is hidden behind PIN <code>9999</code>, but stored as readable JSON in browser storage. Enable <strong>AES-256-GCM Encryption</strong> so even inspecting browser storage reveals only ciphertext.`}</div>
        </div>
        <div class="seg" style="align-self:flex-start;flex-wrap:wrap;">
          <button data-vtab="ledgers" class="${vTab === 'ledgers' ? 'active' : ''}">📒 Private Ledgers (${list.length})</button>
          <button data-vtab="cards" class="${vTab === 'cards' ? 'active' : ''}">💳 Cards Vault (${cardCount})</button>
          <button data-vtab="creds" class="${vTab === 'creds' ? 'active' : ''}">🔑 Logins &amp; Banks (${credCount})</button>
        </div>` : ''}

      ${(forceVaultOnly && vTab === 'cards') ? renderCardsVaultSection(root, ctx) : (forceVaultOnly && vTab === 'creds') ? renderCredsVaultSection(root, ctx) : `<div class="grid-auto">
        ${list.map((e) => {
          const s = SP().entitySummary(e.id, state.transactions);
          const myBal = s.balances[activeId] || 0;
          const budgetPct = e.budgetPaise > 0 ? Math.min(100, Math.round((s.totalSpend / e.budgetPaise) * 100)) : 0;
          return `
            <div class="entity-card" data-open-entity="${U().esc(e.id)}">
              <div class="entity-accent" style="background:${U().esc(e.color)}"></div>
              <div class="entity-head">
                <div class="entity-icon" style="background:${U().esc(e.color)}22">${U().esc(e.icon)}</div>
                <div class="entity-meta">
                  <div class="entity-name">${U().esc(e.name)}</div>
                  <div class="muted" style="font-size:11.5px;margin-top:2px;">
                    ${U().ENTITY_TYPES[e.type]?.label || e.type} &bull; ${s.txs.length} ${s.txs.length === 1 ? 'entry' : 'entries'}
                    ${s.pendingCount ? ` &bull; <span style="color:var(--warn)">${s.pendingCount} pending</span>` : ''}
                  </div>
                </div>
                ${e.isSecret ? `<span class="badge badge-danger">🔒</span>` : ''}
              </div>
              <div class="avatar-stack">
                ${(e.members || []).slice(0, 6).map((m) => avatarHtml(m.userId, 'avatar-sm')).join('')}
              </div>
              ${e.budgetPaise > 0 ? `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-bottom:4px;">
                    <span>Budget Used (${budgetPct}%)</span>
                    <span class="num">${U().formatMoney(e.budgetPaise, e.currency)}</span>
                  </div>
                  <div class="progress"><div style="width:${budgetPct}%;background:${budgetPct > 90 ? 'var(--danger)' : e.color}"></div></div>
                </div>` : ''}
              <div class="entity-stats">
                <div>
                  <div class="es-label">Spend</div>
                  <div class="es-val">${U().moneySpan(s.totalSpend, e.currency)}</div>
                </div>
                <div>
                  <div class="es-label">Inflow</div>
                  <div class="es-val">${U().moneySpan(s.totalIncome + s.totalCapital, e.currency)}</div>
                </div>
                <div>
                  <div class="es-label">Your Net</div>
                  <div class="es-val ${myBal > 0 ? 'pos' : myBal < 0 ? 'neg' : ''}">${U().moneySpan(myBal, e.currency, { plus: true })}</div>
                </div>
              </div>
            </div>`;
        }).join('') || `<div class="card empty-state"><div class="empty-icon">📂</div><div>No entities found in this filter.</div></div>`}
      </div>`}`;
    if (!ctx.vaultUnlocked && (revealedCards.size || revealedCreds.size)) { revealedCards.clear(); revealedCreds.clear(); }
    root.querySelector('#btn-create-entity')?.addEventListener('click', () =>
      KV.Modals.openEntityModal(null, forceVaultOnly ? 'vault' : 'company')
    );
    root.querySelector('#btn-relock-vault')?.addEventListener('click', () => {
      revealedCards.clear();
      revealedCreds.clear();
      KV.UI.lockVaultNow();
    });
    root.querySelector('#btn-upgrade-enc')?.addEventListener('click', () => {
      KV.Modals.openVaultEncryptModal('enable');
    });
    root.querySelector('#btn-card-enc-prompt')?.addEventListener('click', () => {
      KV.Modals.openVaultEncryptModal('enable');
    });
    root.querySelectorAll('[data-vtab]').forEach((b) => {
      b.addEventListener('click', () => { ctx.vaultTab = b.dataset.vtab; KV.UI.render(); });
    });
    root.querySelector('#btn-add-card')?.addEventListener('click', () => KV.Modals.openCardModal());
    root.querySelector('#btn-empty-add-card')?.addEventListener('click', () => KV.Modals.openCardModal());
    root.querySelectorAll('[data-edit-card]').forEach((b) => {
      b.addEventListener('click', () => KV.Modals.openCardModal(b.dataset.editCard));
    });
    root.querySelectorAll('[data-cscope]').forEach((b) => {
      b.addEventListener('click', () => { ctx.cardFilter.scope = b.dataset.cscope; KV.UI.render(); });
    });
    let csTimer;
    root.querySelector('#cv-search')?.addEventListener('input', (e) => {
      ctx.cardFilter.q = e.target.value;
      clearTimeout(csTimer);
      csTimer = setTimeout(() => KV.UI.render(), 180);
    });
    root.querySelectorAll('[data-toggle-card]').forEach((b) => {
      b.addEventListener('click', () => {
        const cid = b.dataset.toggleCard;
        if (revealedCards.has(cid)) {
          revealedCards.delete(cid);
          if (remaskTimers.has(cid)) { clearTimeout(remaskTimers.get(cid)); remaskTimers.delete(cid); }
        } else {
          revealedCards.add(cid);
          if (remaskTimers.has(cid)) clearTimeout(remaskTimers.get(cid));
          remaskTimers.set(cid, setTimeout(() => {
            revealedCards.delete(cid);
            remaskTimers.delete(cid);
            if (KV.UI.ctx.view === 'vault' && KV.UI.ctx.vaultTab === 'cards') KV.UI.render();
          }, 20000));
        }
        KV.UI.render();
      });
    });
    root.querySelectorAll('[data-copy-card]').forEach((b) => {
      b.addEventListener('click', () => {
        const [cid, field] = b.dataset.copyCard.split('::');
        const card = S().getCards().find((c) => c.id === cid);
        if (!card) return;
        const map = { number: ['Card number', card.number], cvv: ['CVV', card.cvv], expiry: ['Expiry', card.expiry], holder: ['Cardholder', card.holderName] };
        const [lbl, val] = map[field] || ['Field', ''];
        KV.Cards.copySensitive(val, lbl, 30);
      });
    });
    // Credentials & Bank Accounts Vault events
    root.querySelector('#btn-add-login')?.addEventListener('click', () => KV.Modals.openCredentialModal(null, 'login'));
    root.querySelector('#btn-add-bank')?.addEventListener('click', () => KV.Modals.openCredentialModal(null, 'bank'));
    root.querySelector('#btn-empty-add-login')?.addEventListener('click', () => KV.Modals.openCredentialModal(null, 'login'));
    root.querySelector('#btn-empty-add-bank')?.addEventListener('click', () => KV.Modals.openCredentialModal(null, 'bank'));
    root.querySelectorAll('[data-edit-cred]').forEach((b) => {
      b.addEventListener('click', () => KV.Modals.openCredentialModal(b.dataset.editCred));
    });
    root.querySelectorAll('[data-ckind]').forEach((b) => {
      b.addEventListener('click', () => { ctx.credFilter.kind = b.dataset.ckind; KV.UI.render(); });
    });
    let crTimer;
    root.querySelector('#cr-search')?.addEventListener('input', (e) => {
      ctx.credFilter.q = e.target.value;
      clearTimeout(crTimer);
      crTimer = setTimeout(() => KV.UI.render(), 180);
    });
    root.querySelectorAll('[data-toggle-cred]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.toggleCred;
        if (revealedCreds.has(id)) {
          revealedCreds.delete(id);
          if (remaskTimers.has('c_' + id)) { clearTimeout(remaskTimers.get('c_' + id)); remaskTimers.delete('c_' + id); }
        } else {
          revealedCreds.add(id);
          if (remaskTimers.has('c_' + id)) clearTimeout(remaskTimers.get('c_' + id));
          remaskTimers.set('c_' + id, setTimeout(() => {
            revealedCreds.delete(id);
            remaskTimers.delete('c_' + id);
            if (KV.UI.ctx.view === 'vault' && KV.UI.ctx.vaultTab === 'creds') KV.UI.render();
          }, 20000));
        }
        KV.UI.render();
      });
    });
    root.querySelectorAll('[data-copy-cred]').forEach((b) => {
      b.addEventListener('click', () => {
        const [id, field] = b.dataset.copyCred.split('::');
        const item = S().getCredentials().find((c) => c.id === id);
        if (!item) return;
        const labels = { accountNumber: 'Account #', username: 'Username', password: 'Password', upiId: 'UPI ID' };
        KV.Cards.copySensitive(item[field] || '', labels[field] || 'Value', 30);
      });
    });
    root.querySelectorAll('[data-ef]').forEach((b) => {
      b.addEventListener('click', () => { ctx.entityFilter = b.dataset.ef; KV.UI.render(); });
    });
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 3. SINGLE ENTITY DETAIL VIEW
  // =========================================================================
  function renderEntityDetail(root, ctx) {
    const state = S().get();
    const ent = S().getEntity(ctx.selectedEntityId);
    if (!ent) { KV.UI.navigate('entities'); return; }

    const s = SP().entitySummary(ent.id, state.transactions);
    const cur = ent.currency;
    const rawDebts = SP().computePairwiseDebts(s.txs);
    const simpleDebts = SP().simplifyDebts(s.balances);
    const activeDebts = state.settings.simplifyDebts ? simpleDebts : rawDebts;
    const catEntries = Object.entries(s.catTotals).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));

    // Unique months in this entity for sign-off lock
    const months = Array.from(new Set([U().monthKey(U().todayISO()), ...s.txs.map((t) => U().monthKey(t.date))])).sort().reverse();

    let tabHtml = '';
    if (ctx.entityTab === 'ledger') {
      tabHtml = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Transactions (${s.txs.length})</h3>
            <div class="filters">
              <button class="btn btn-xs btn-outline" id="ent-export-csv">CSV</button>
              <button class="btn btn-xs btn-outline" id="ent-copy-wa">WhatsApp Summary</button>
              <button class="btn btn-xs btn-primary" id="ent-add-tx">+ Add Entry</button>
            </div>
          </div>
          <div class="tx-list">
            ${s.txs.map((t) => renderTxRow(t, { showEntity: false })).join('') || `<div class="empty-state"><div class="empty-icon">📝</div><div>No entries yet in ${U().esc(ent.name)}.</div></div>`}
          </div>
        </div>`;
    } else if (ctx.entityTab === 'splits') {
      tabHtml = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Member Net Balances</h3>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${(ent.members || []).map((em) => {
                const v = s.balances[em.userId] || 0;
                return `
                  <div class="settle-row">
                    ${avatarHtml(em.userId)}
                    <div style="flex:1;">
                      <div style="font-weight:600;">${U().esc(S().memberName(em.userId))}</div>
                      <div class="muted" style="font-size:11px;text-transform:capitalize;">${U().esc(em.role)}</div>
                    </div>
                    <strong class="num ${v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted'}">${U().moneySpan(v, cur, { plus: true })}</strong>
                  </div>`;
              }).join('')}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Who Owes Whom</h3>
                <p class="card-sub">${state.settings.simplifyDebts ? `Simplified: ${simpleDebts.length} transfers (vs ${rawDebts.length} raw)` : `Raw pairwise: ${rawDebts.length} transfers`}</p>
              </div>
              <button class="toggle-pill ${state.settings.simplifyDebts ? 'on' : ''}" id="ent-toggle-simplify">Simplify Debts</button>
            </div>
            ${activeDebts.length ? `<div style="display:flex;flex-direction:column;gap:9px;">
              ${activeDebts.map((edge) => `
                <div class="settle-row">
                  ${avatarHtml(edge.from, 'avatar-sm')}
                  <div class="settle-flow">
                    <strong>${U().esc(S().memberName(edge.from, true))}</strong>
                    <span class="settle-arrow">→</span>
                    <strong>${U().esc(S().memberName(edge.to, true))}</strong>
                    <span class="badge badge-brand">${U().moneySpan(edge.paise, cur)}</span>
                  </div>
                  <button class="btn btn-xs btn-primary" data-settle-from="${U().esc(edge.from)}" data-settle-to="${U().esc(edge.to)}" data-settle-amt="${edge.paise}" data-settle-entity="${U().esc(ent.id)}">Settle Up</button>
                </div>
              `).join('')}
            </div>` : `<div class="empty-state"><div class="empty-icon">✅</div><div>All settled up in ${U().esc(ent.name)}!</div></div>`}
          </div>
        </div>`;
    } else {
      tabHtml = `
        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h3 class="card-title">Expense Breakdown</h3></div>
            ${renderBarChart(catEntries, cur)}
          </div>
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Monthly Reconciliation Lock</h3>
                <p class="card-sub">Lock past months after all partners reconcile balances</p>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${months.map((mk) => {
                const lock = state.monthLocks[`${ent.id}::${mk}`];
                return `
                  <div class="settle-row">
                    <div style="flex:1;">
                      <strong>${U().esc(U().monthLabel(mk))}</strong>
                      <div class="muted" style="font-size:11px;">${lock ? `Locked by ${U().esc(S().memberName(lock.lockedBy, true))} on ${U().formatDate(lock.lockedAt)}` : 'Open for entries & edits'}</div>
                    </div>
                    <button class="btn btn-xs ${lock ? 'btn-danger-soft' : 'btn-soft'}" data-toggle-lock="${mk}">
                      ${lock ? '🔒 Unlock' : '🔓 Lock Month'}
                    </button>
                  </div>`;
              }).join('')}
            </div>
          </div>
        </div>`;
    }

    root.innerHTML = `
      <div class="toolbar">
        <div class="filters">
          <button class="btn btn-sm btn-ghost" data-nav="entities">← All Entities</button>
          <span class="badge badge-muted">${U().ENTITY_TYPES[ent.type]?.label || ent.type}</span>
          ${ent.isSecret ? `<span class="badge badge-danger">🔒 Secret Vault</span>` : ''}
        </div>
        <div class="filters">
          <button class="btn btn-sm btn-outline" id="ent-edit-btn">Edit Entity</button>
          <button class="btn btn-sm btn-primary" id="ent-top-add-tx">+ Add Entry</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Total Expenses</div>
          <div class="kpi-val">${U().moneySpan(s.totalSpend, cur)}</div>
          <div class="kpi-foot">${ent.budgetPaise ? `Budget: ${U().formatMoney(ent.budgetPaise, cur)}` : 'No budget cap set'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Income &amp; Capital</div>
          <div class="kpi-val pos">${U().moneySpan(s.totalIncome + s.totalCapital, cur)}</div>
          <div class="kpi-foot">Income ${U().formatMoney(s.totalIncome, cur)} &bull; Cap ${U().formatMoney(s.totalCapital, cur)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Your Net Balance</div>
          <div class="kpi-val ${(s.balances[state.activeUserId] || 0) >= 0 ? 'pos' : 'neg'}">${U().moneySpan(s.balances[state.activeUserId] || 0, cur, { plus: true })}</div>
          <div class="kpi-foot">${ent.members.length} members involved</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pending Confirmations</div>
          <div class="kpi-val" style="color:${s.pendingCount ? 'var(--warn)' : 'var(--brand)'}">${s.pendingCount}</div>
          <div class="kpi-foot">${s.txs.length} total active entries</div>
        </div>
      </div>

      <div class="seg" style="align-self:flex-start;">
        <button data-etab="ledger" class="${ctx.entityTab === 'ledger' ? 'active' : ''}">Ledger</button>
        <button data-etab="splits" class="${ctx.entityTab === 'splits' ? 'active' : ''}">Balances &amp; Splitwise</button>
        <button data-etab="analytics" class="${ctx.entityTab === 'analytics' ? 'active' : ''}">Analytics &amp; Locks</button>
      </div>

      ${tabHtml}
    `;

    root.querySelectorAll('[data-etab]').forEach((b) => {
      b.addEventListener('click', () => { ctx.entityTab = b.dataset.etab; KV.UI.render(); });
    });
    root.querySelector('#ent-edit-btn')?.addEventListener('click', () => KV.Modals.openEntityModal(ent.id));
    root.querySelector('#ent-top-add-tx')?.addEventListener('click', () => KV.Modals.openTxModal({ entityId: ent.id }));
    root.querySelector('#ent-add-tx')?.addEventListener('click', () => KV.Modals.openTxModal({ entityId: ent.id }));
    root.querySelector('#ent-export-csv')?.addEventListener('click', () => exportCSV(s.txs, `${ent.name.replace(/\s+/g, '_')}_ledger.csv`));
    root.querySelector('#ent-copy-wa')?.addEventListener('click', () => copyWhatsAppSummary(ent, [ent], s.txs, simpleDebts));
    root.querySelector('#ent-toggle-simplify')?.addEventListener('click', () => {
      S().updateSettings({ simplifyDebts: !state.settings.simplifyDebts });
      KV.UI.render();
    });
    root.querySelectorAll('[data-toggle-lock]').forEach((b) => {
      b.addEventListener('click', () => {
        S().toggleMonthLock(ent.id, b.dataset.toggleLock);
        U().toast('Month lock updated');
        KV.UI.render();
      });
    });
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 4. FULL LEDGER (Filterable Table)
  // =========================================================================
  function renderLedger(root, ctx) {
    const state = S().get();
    const f = ctx.ledgerFilters;
    const allowedIds = new Set(S().visibleEntities(ctx.vaultUnlocked).map((e) => e.id));

    let txs = state.transactions.filter((t) => allowedIds.has(t.entityId));
    if (!f.showDeleted) txs = txs.filter((t) => !t.isDeleted);
    if (f.entityId !== 'all') txs = txs.filter((t) => t.entityId === f.entityId);
    if (f.type !== 'all') txs = txs.filter((t) => t.type === f.type);
    if (f.mode !== 'all') txs = txs.filter((t) => t.mode === f.mode);
    if (f.status !== 'all') txs = txs.filter((t) => t.status === f.status);
    if (f.q.trim()) {
      const q = f.q.toLowerCase();
      txs = txs.filter((t) =>
        `${t.title} ${t.whereSpent} ${t.notes} ${t.category}`.toLowerCase().includes(q)
      );
    }

    const totalSum = txs.filter((t) => !t.isDeleted).reduce((s, t) => s + t.amountPaise, 0);

    root.innerHTML = `
      <div class="card">
        <div class="form-grid-3" style="margin-bottom:10px;">
          <input class="input" id="lf-q" placeholder="Search title, vendor, notes..." value="${U().esc(f.q)}" />
          <select class="select" id="lf-entity">
            <option value="all">All Entities</option>
            ${S().visibleEntities(ctx.vaultUnlocked).map((e) =>
              `<option value="${U().esc(e.id)}" ${f.entityId === e.id ? 'selected' : ''}>${U().esc(e.icon)} ${U().esc(e.name)}</option>`
            ).join('')}
          </select>
          <select class="select" id="lf-type">
            <option value="all">All Types</option>
            ${Object.entries(U().TX_META).map(([k, v]) =>
              `<option value="${k}" ${f.type === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`
            ).join('')}
          </select>
        </div>
        <div class="toolbar">
          <div class="filters">
            <select class="select-sm" id="lf-mode" style="width:auto;">
              <option value="all">All Modes</option>
              ${Object.entries(U().MODE_LABELS).map(([k, v]) =>
                `<option value="${k}" ${f.mode === k ? 'selected' : ''}>${v}</option>`
              ).join('')}
            </select>
            <select class="select-sm" id="lf-status" style="width:auto;">
              <option value="all">All Status</option>
              <option value="pending" ${f.status === 'pending' ? 'selected' : ''}>Pending</option>
              <option value="confirmed" ${f.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
              <option value="disputed" ${f.status === 'disputed' ? 'selected' : ''}>Disputed</option>
            </select>
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-secondary);cursor:pointer;">
              <input type="checkbox" id="lf-deleted" ${f.showDeleted ? 'checked' : ''} /> Show deleted
            </label>
          </div>
          <div class="filters">
            <span class="badge badge-muted">${txs.length} rows &bull; Total ${U().moneySpan(totalSum)}</span>
            <button class="btn btn-xs btn-outline" id="lf-csv">Export CSV</button>
            <button class="btn btn-xs btn-primary" id="lf-clear">Reset Filters</button>
          </div>
        </div>
      </div>

      <div class="card" style="padding:8px 12px;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Entity</th>
                <th>Description / Where</th>
                <th>Type</th>
                <th>Mode</th>
                <th>Paid By</th>
                <th>Status</th>
                <th class="right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${txs.map((tx) => {
                const ent = S().getEntity(tx.entityId);
                const meta = U().TX_META[tx.type] || U().TX_META.expense;
                const payers = (tx.payers && tx.payers.length)
                  ? tx.payers.map((p) => S().memberName(p.userId, true)).join(' + ')
                  : S().memberName(tx.fromUserId, true);
                return `
                  <tr class="${tx.isDeleted ? 'is-deleted' : ''}" data-open-tx="${U().esc(tx.id)}" style="cursor:pointer;">
                    <td class="num" style="white-space:nowrap;">${U().formatDate(tx.date)}</td>
                    <td style="white-space:nowrap;"><span style="color:${U().esc(ent?.color || '#999')}">●</span> ${U().esc(ent?.name || '—')}</td>
                    <td>
                      <div style="font-weight:600;">${U().esc(tx.title)}</div>
                      <div class="muted" style="font-size:11px;">${U().esc(tx.whereSpent || tx.category || '')} ${tx.receiptData ? '📎' : ''}</div>
                    </td>
                    <td><span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span></td>
                    <td>${U().esc(U().MODE_LABELS[tx.mode] || tx.mode)}</td>
                    <td>${U().esc(payers)}</td>
                    <td>${statusBadge(tx)}</td>
                    <td class="right"><strong>${U().moneySpan(tx.amountPaise, ent?.currency || 'INR')}</strong></td>
                  </tr>`;
              }).join('') || `<tr><td colspan="8" style="text-align:center;padding:28px;" class="muted">No matching transactions.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const apply = () => KV.UI.render();
    let qTimer;
    root.querySelector('#lf-q')?.addEventListener('input', (e) => {
      f.q = e.target.value;
      clearTimeout(qTimer);
      qTimer = setTimeout(apply, 180);
    });
    root.querySelector('#lf-entity')?.addEventListener('change', (e) => { f.entityId = e.target.value; apply(); });
    root.querySelector('#lf-type')?.addEventListener('change', (e) => { f.type = e.target.value; apply(); });
    root.querySelector('#lf-mode')?.addEventListener('change', (e) => { f.mode = e.target.value; apply(); });
    root.querySelector('#lf-status')?.addEventListener('change', (e) => { f.status = e.target.value; apply(); });
    root.querySelector('#lf-deleted')?.addEventListener('change', (e) => { f.showDeleted = e.target.checked; apply(); });
    root.querySelector('#lf-clear')?.addEventListener('click', () => {
      ctx.ledgerFilters = { entityId: 'all', type: 'all', mode: 'all', status: 'all', q: '', showDeleted: false };
      apply();
    });
    root.querySelector('#lf-csv')?.addEventListener('click', () => exportCSV(txs, 'vaultledger_ledger.csv'));
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 5. SPLITWISE & SETTLE UP
  // =========================================================================
  function renderSplits(root, ctx) {
    const state = S().get();
    const visible = S().visibleEntities(ctx.vaultUnlocked);
    const scopeId = ctx.splitsEntityId || 'master';
    const isMaster = scopeId === 'master';
    const ent = isMaster ? null : S().getEntity(scopeId);
    const cur = ent?.currency || 'INR';

    const scopedTxs = isMaster
      ? state.transactions.filter((t) => !t.isDeleted && visible.some((e) => e.id === t.entityId) && (S().getEntity(t.entityId)?.type !== 'vault'))
      : state.transactions.filter((t) => !t.isDeleted && t.entityId === scopeId);

    const balances = SP().computeNetBalances(scopedTxs, { skipInterEntityMirror: isMaster });
    const rawEdges = SP().computePairwiseDebts(scopedTxs, { skipInterEntityMirror: isMaster });
    const simpleEdges = SP().simplifyDebts(balances);
    const activeEdges = state.settings.simplifyDebts ? simpleEdges : rawEdges;
    const savedTxCount = Math.max(0, rawEdges.length - simpleEdges.length);

    root.innerHTML = `
      <div class="toolbar">
        <div class="filters">
          <select class="select-sm" id="sp-scope" style="min-width:220px;">
            <option value="master" ${isMaster ? 'selected' : ''}>🌐 All Entities Combined (Master Offset)</option>
            ${visible.map((e) =>
              `<option value="${U().esc(e.id)}" ${scopeId === e.id ? 'selected' : ''}>${U().esc(e.icon)} ${U().esc(e.name)}</option>`
            ).join('')}
          </select>
          <button class="toggle-pill ${state.settings.simplifyDebts ? 'on' : ''}" id="sp-toggle-simplify">
            ⚡ Simplify Debts: ${state.settings.simplifyDebts ? 'ON' : 'OFF'}
          </button>
        </div>
        <div class="filters">
          <button class="btn btn-sm btn-outline" id="sp-wa">Copy Reminder Text</button>
          <button class="btn btn-sm btn-primary" id="sp-new-split">+ Split Expense</button>
        </div>
      </div>

      ${savedTxCount > 0 ? `<div class="card" style="padding:12px 16px;background:var(--brand-soft);border-color:rgba(16,185,129,0.3);">
        <strong>Smart Simplify saved ${savedTxCount} payment${savedTxCount > 1 ? 's' : ''}!</strong>
        Reduced from ${rawEdges.length} raw pairwise IOUs down to ${simpleEdges.length} optimal transfer${simpleEdges.length === 1 ? '' : 's'}.
      </div>` : ''}

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Settlement Plan (${activeEdges.length})</h3>
          </div>
          ${activeEdges.length ? `<div style="display:flex;flex-direction:column;gap:10px;">
            ${activeEdges.map((edge) => `
              <div class="settle-row">
                ${avatarHtml(edge.from)}
                <div class="settle-flow">
                  <strong>${U().esc(S().memberName(edge.from))}</strong>
                  <span class="settle-arrow">owes</span>
                  <strong>${U().esc(S().memberName(edge.to))}</strong>
                  <span class="badge ${edge.to === state.activeUserId ? 'badge-brand' : 'badge-danger'}">${U().moneySpan(edge.paise, cur)}</span>
                </div>
                <button class="btn btn-xs btn-primary"
                  data-settle-from="${U().esc(edge.from)}"
                  data-settle-to="${U().esc(edge.to)}"
                  data-settle-amt="${edge.paise}"
                  data-settle-entity="${U().esc(isMaster ? (visible[0]?.id || '') : scopeId)}">Settle Up</button>
              </div>
            `).join('')}
          </div>` : `<div class="empty-state"><div class="empty-icon">🎉</div><div>Everyone is settled up!</div></div>`}
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Net Balance per Person</h3>
          </div>
          <div style="display:flex;flex-direction:column;gap:9px;">
            ${state.members.filter((m) => balances[m.id] !== undefined || !isMaster && ent?.members.some((em) => em.userId === m.id)).map((m) => {
              const v = balances[m.id] || 0;
              return `
                <div class="settle-row">
                  ${avatarHtml(m.id)}
                  <div style="flex:1;">
                    <div style="font-weight:600;">${U().esc(m.name)}</div>
                    <div class="muted" style="font-size:11px;">${U().esc(m.roleLabel || '')} ${m.phone ? '• ' + U().esc(m.phone) : ''}</div>
                  </div>
                  <div style="text-align:right;">
                    <div class="num ${v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted'}" style="font-weight:700;">${U().moneySpan(v, cur, { plus: true })}</div>
                    <div class="muted" style="font-size:10.5px;">${v > 0 ? 'gets back' : v < 0 ? 'owes' : 'settled'}</div>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Recent Shared Expenses in Scope</h3>
        </div>
        <div class="tx-list">
          ${scopedTxs.filter((t) => t.type === 'expense' || t.type === 'repayment').slice(0, 8).map((t) => renderTxRow(t, { showEntity: isMaster })).join('') || `<div class="muted">No shared expenses yet.</div>`}
        </div>
      </div>
    `;

    root.querySelector('#sp-scope')?.addEventListener('change', (e) => { ctx.splitsEntityId = e.target.value; KV.UI.render(); });
    root.querySelector('#sp-toggle-simplify')?.addEventListener('click', () => {
      S().updateSettings({ simplifyDebts: !state.settings.simplifyDebts });
      KV.UI.render();
    });
    root.querySelector('#sp-new-split')?.addEventListener('click', () =>
      KV.Modals.openTxModal({ type: 'expense', entityId: isMaster ? (visible[0]?.id || '') : scopeId })
    );
    root.querySelector('#sp-wa')?.addEventListener('click', () => copyWhatsAppSummary(ent, ent ? [ent] : visible, scopedTxs, activeEdges));
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 6. PARTNERS & CASH-IN-HAND WALLETS
  // =========================================================================
  function renderPeople(root, ctx) {
    const state = S().get();
    const visibleIds = new Set(S().visibleEntities(ctx.vaultUnlocked).filter((e) => !e.isSecret).map((e) => e.id));
    const txs = state.transactions.filter((t) => !t.isDeleted && visibleIds.has(t.entityId));
    const balances = SP().computeNetBalances(txs, { skipInterEntityMirror: true });
    const wallets = SP().computeCashWallets(txs);

    root.innerHTML = `
      <div class="toolbar">
        <div>
          <span class="muted" style="font-size:13px;">Track live cash-in-hand, bank transfers, UPI, and card spend per partner or friend.</span>
        </div>
        <button class="btn btn-primary btn-sm" id="btn-add-person">+ Add Partner / Friend</button>
      </div>

      <div class="grid-auto">
        ${state.members.map((m) => {
          const w = wallets[m.id] || { cash: 0, bank: 0, upi: 0, card: 0, petty_cash: 0, paidTotal: 0, receivedTotal: 0 };
          const net = balances[m.id] || 0;
          return `
            <div class="card" style="display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;align-items:center;gap:12px;">
                ${avatarHtml(m.id, 'avatar-lg')}
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:700;font-size:15px;">${U().esc(m.name)}</div>
                  <div class="muted" style="font-size:11.5px;">${m.isPartner ? '⭐ Business Partner' : 'Friend / Contact'} ${m.phone ? '• ' + U().esc(m.phone) : ''}</div>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:10px;background:var(--surface-muted);border-radius:10px;">
                <div>
                  <div class="es-label">Overall Net</div>
                  <div class="es-val ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}">${U().moneySpan(net, 'INR', { plus: true })}</div>
                </div>
                <div>
                  <div class="es-label">Cash Flow</div>
                  <div class="es-val">${U().moneySpan(w.cash, 'INR', { plus: true })}</div>
                </div>
                <div>
                  <div class="es-label">Bank Flow</div>
                  <div class="es-val">${U().moneySpan(w.bank, 'INR', { plus: true })}</div>
                </div>
                <div>
                  <div class="es-label">UPI / Card</div>
                  <div class="es-val">${U().moneySpan(w.upi + w.card, 'INR', { plus: true })}</div>
                </div>
              </div>
              <div style="display:flex;gap:8px;">
                <button class="btn btn-xs btn-soft" style="flex:1;" data-give-cash="${U().esc(m.id)}">💵 Give Cash</button>
                <button class="btn btn-xs btn-outline" style="flex:1;" data-settle-from="${U().esc(m.id)}" data-settle-to="${U().esc(state.activeUserId)}" data-settle-amt="${Math.max(0, -net)}">Record Repay</button>
              </div>
            </div>`;
        }).join('')}
      </div>
    `;

    root.querySelector('#btn-add-person')?.addEventListener('click', () => KV.Modals.openAddMemberModal());
    root.querySelectorAll('[data-give-cash]').forEach((b) => {
      b.addEventListener('click', () => KV.Modals.openTxModal({ type: 'cash_transfer', mode: 'cash', fromUserId: state.activeUserId, toUserId: b.dataset.giveCash }));
    });
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 7. APPROVALS (Two-Party Handshake) & IMMUTABLE AUDIT TRAIL
  // =========================================================================
  function renderApprovals(root, ctx) {
    const state = S().get();
    const visibleIds = new Set(S().visibleEntities(ctx.vaultUnlocked).map((e) => e.id));
    const pending = state.transactions.filter((t) => !t.isDeleted && t.status === 'pending' && visibleIds.has(t.entityId));
    const disputed = state.transactions.filter((t) => !t.isDeleted && t.status === 'disputed' && visibleIds.has(t.entityId));
    const deleted = state.transactions.filter((t) => t.isDeleted && visibleIds.has(t.entityId));
    const logs = state.auditLogs.filter((l) => !l.entityId || visibleIds.has(l.entityId)).slice(0, 60);

    root.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">⏳ Pending Handshakes (${pending.length})</h3>
              <p class="card-sub">Confirm cash handovers &amp; transfers to make records dispute-proof</p>
            </div>
          </div>
          ${pending.length ? `<div style="display:flex;flex-direction:column;gap:10px;">
            ${pending.map((tx) => {
              const ent = S().getEntity(tx.entityId);
              return `
                <div class="settle-row" style="flex-wrap:wrap;">
                  <div style="flex:1;min-width:200px;cursor:pointer;" data-open-tx="${U().esc(tx.id)}">
                    <div style="font-weight:600;">${U().esc(tx.title)}</div>
                    <div class="muted" style="font-size:11.5px;">${U().esc(ent?.name || '')} &bull; ${U().formatDate(tx.date)} &bull; By ${U().esc(S().memberName(tx.createdBy, true))}</div>
                  </div>
                  <strong class="num">${U().moneySpan(tx.amountPaise, ent?.currency || 'INR')}</strong>
                  <div style="display:flex;gap:6px;">
                    <button class="btn btn-xs btn-primary" data-confirm-tx="${U().esc(tx.id)}">✓ Confirm</button>
                    <button class="btn btn-xs btn-danger-soft" data-dispute-tx="${U().esc(tx.id)}">Flag</button>
                  </div>
                </div>`;
            }).join('')}
          </div>` : `<div class="empty-state"><div class="empty-icon">✅</div><div>All transactions confirmed!</div></div>`}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">⚠ Disputed (${disputed.length}) &amp; Deleted (${deleted.length})</h3>
              <p class="card-sub">No silent deletes — soft-deleted records remain recoverable</p>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:9px;">
            ${disputed.map((tx) => `
              <div class="settle-row">
                <div style="flex:1;cursor:pointer;" data-open-tx="${U().esc(tx.id)}">
                  <span class="badge badge-danger">Disputed</span> <strong>${U().esc(tx.title)}</strong>
                </div>
                <button class="btn btn-xs btn-soft" data-confirm-tx="${U().esc(tx.id)}">Resolve</button>
              </div>
            `).join('')}
            ${deleted.map((tx) => `
              <div class="settle-row">
                <div style="flex:1;opacity:0.75;">
                  <span class="badge badge-muted">Deleted</span> <span style="text-decoration:line-through;">${U().esc(tx.title)}</span>
                </div>
                <button class="btn btn-xs btn-outline" data-restore-tx="${U().esc(tx.id)}">Restore</button>
              </div>
            `).join('')}
            ${!disputed.length && !deleted.length ? `<div class="muted" style="padding:18px 0;text-align:center;">No disputes or deleted entries.</div>` : ''}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Immutable Audit Trail</h3>
            <p class="card-sub">Chronological record of every create, edit diff, confirmation, lock &amp; delete</p>
          </div>
        </div>
        <div class="tx-list">
          ${logs.map((l) => `
            <div class="tx-row">
              ${avatarHtml(l.actorId, 'avatar-sm')}
              <div class="tx-main">
                <div class="tx-title">
                  <span>${U().esc(l.summary)}</span>
                  <span class="badge badge-muted">${U().esc(l.action)}</span>
                </div>
                <div class="tx-sub">${U().esc(S().memberName(l.actorId, true))} &bull; ${U().formatDateTime(l.at)}</div>
              </div>
            </div>
          `).join('') || `<div class="muted">No audit events yet.</div>`}
        </div>
      </div>
    `;

    root.querySelectorAll('[data-confirm-tx]').forEach((b) => {
      b.addEventListener('click', () => { S().setTxStatus(b.dataset.confirmTx, 'confirmed'); U().toast('Entry confirmed (handshake)'); KV.UI.render(); });
    });
    root.querySelectorAll('[data-dispute-tx]').forEach((b) => {
      b.addEventListener('click', () => { S().setTxStatus(b.dataset.disputeTx, 'disputed'); U().toast('Flagged as disputed', 'warn'); KV.UI.render(); });
    });
    root.querySelectorAll('[data-restore-tx]').forEach((b) => {
      b.addEventListener('click', () => { S().restoreTransaction(b.dataset.restoreTx); U().toast('Entry restored'); KV.UI.render(); });
    });
    bindCommonRowEvents(root);
  }

  // =========================================================================
  // 8. REPORTS, WHATSAPP, CSV/EXCEL, PDF & BACKUP
  // =========================================================================
  function renderReports(root, ctx) {
    const state = S().get();
    const visible = S().visibleEntities(ctx.vaultUnlocked);
    const visibleIds = new Set(visible.map((e) => e.id));
    const txs = state.transactions.filter((t) => !t.isDeleted && visibleIds.has(t.entityId));
    const balances = SP().computeNetBalances(txs, { skipInterEntityMirror: true });
    const simple = SP().simplifyDebts(balances);

    const waPreview = buildWhatsAppText(null, visible, txs, simple);

    root.innerHTML = `
      <div class="grid-3">
        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:24px;">📊</div>
          <h3 class="card-title">CSV / Excel Export</h3>
          <p class="muted" style="font-size:12.5px;margin:0;">Open directly in Microsoft Excel or Google Sheets with full Indian rupee columns, modes, payers &amp; status.</p>
          <button class="btn btn-primary btn-sm" id="rep-csv-all" style="margin-top:auto;">Download Full CSV</button>
        </div>

        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:24px;">🖨️</div>
          <h3 class="card-title">Print-Ready PDF Statement</h3>
          <p class="muted" style="font-size:12.5px;margin:0;">Generates a clean black-and-white ledger statement using your browser's Save as PDF dialog.</p>
          <button class="btn btn-outline btn-sm" id="rep-print" style="margin-top:auto;">Print / Save as PDF</button>
        </div>

        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:24px;">💾</div>
          <h3 class="card-title">Full Vault Backup (JSON)</h3>
          <p class="muted" style="font-size:12.5px;margin:0;">Export or restore all entities, transactions, audit logs &amp; settings to move between devices safely.</p>
          <div style="display:flex;gap:8px;margin-top:auto;">
            <button class="btn btn-primary btn-sm" style="flex:1;" id="rep-enc-exp">🔒 Encrypted</button>
            <button class="btn btn-outline btn-sm" style="flex:1;" id="rep-json-exp">Plain JSON</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">WhatsApp Partner / Trip Summary</h3>
            <p class="card-sub">Ready-to-paste formatted message with pending balances &amp; settlement instructions</p>
          </div>
          <button class="btn btn-primary btn-sm" id="rep-copy-wa">Copy Message</button>
        </div>
        <textarea class="textarea mono" id="rep-wa-text" rows="11" readonly>${U().esc(waPreview)}</textarea>
      </div>
    `;

    root.querySelector('#rep-csv-all')?.addEventListener('click', () => exportCSV(txs, 'vaultledger_full_export.csv'));
    root.querySelector('#rep-print')?.addEventListener('click', () => { KV.UI.navigate('ledger'); setTimeout(() => window.print(), 250); });
    root.querySelector('#rep-enc-exp')?.addEventListener('click', () => KV.Modals.openEncryptedBackupModal());
    root.querySelector('#rep-json-exp')?.addEventListener('click', () => {
      U().downloadFile(`vaultledger_backup_${U().todayISO()}.json`, S().exportJSON(), 'application/json');
      U().toast('Plain JSON backup downloaded');
    });
    root.querySelector('#rep-settings')?.addEventListener('click', () => KV.Modals.openSettingsModal());
    root.querySelector('#rep-copy-wa')?.addEventListener('click', async () => {
      await U().copyText(waPreview);
      U().toast('WhatsApp summary copied to clipboard!');
    });
  }

  // ---------- Helpers ----------
  function exportCSV(txs, filename) {
    const header = ['Date', 'Entity', 'Type', 'Title', 'Category', 'Where Spent', 'Mode', 'Amount (INR)', 'Paid By', 'Status', 'Notes'];
    const rows = txs.map((t) => {
      const ent = S().getEntity(t.entityId);
      const payers = (t.payers || []).map((p) => S().memberName(p.userId, true)).join(' + ') || S().memberName(t.fromUserId, true);
      return [
        t.date, ent?.name || '', U().TX_META[t.type]?.label || t.type, t.title, t.category || '',
        t.whereSpent || '', U().MODE_LABELS[t.mode] || t.mode,
        (t.amountPaise / 100).toFixed(2), payers, t.status, t.notes || ''
      ].map(U().csvEscape).join(',');
    });
    U().downloadFile(filename, [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
    U().toast(`Exported ${txs.length} rows to CSV`);
  }

  function buildWhatsAppText(entity, entities, txs, edges) {
    const title = entity ? `${entity.icon} *${entity.name} — Balance Summary*` : `*VaultLedger — Master Balance Summary*`;
    const totalSpend = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountPaise, 0);
    const cur = entity?.currency || 'INR';
    const lines = [
      title,
      `Date: ${U().formatDate(U().todayISO())}`,
      `Entities: ${entities.map((e) => e.name).join(', ')}`,
      `Total Expenses: ${U().formatMoney(totalSpend, cur)}`,
      '',
      '*Settlement Plan:*'
    ];
    if (edges.length) {
      edges.forEach((e) => lines.push(`• ${S().memberName(e.from, true)} → ${S().memberName(e.to, true)}: *${U().formatMoney(e.paise, cur)}*`));
    } else {
      lines.push('• All settled up! 🎉');
    }
    lines.push('', '_Shared via VaultLedger_');
    return lines.join('\n');
  }

  async function copyWhatsAppSummary(entity, entities, txs, edges) {
    await U().copyText(buildWhatsAppText(entity, entities, txs, edges));
    U().toast('WhatsApp summary copied!');
  }

  function bindCommonRowEvents(root) {
    root.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => KV.UI.navigate(b.dataset.nav));
    });
    root.querySelectorAll('[data-open-entity]').forEach((b) => {
      b.addEventListener('click', () => KV.UI.openEntity(b.dataset.openEntity));
    });
    root.querySelectorAll('[data-open-tx]').forEach((b) => {
      b.addEventListener('click', () => KV.Modals.openTxDetailModal(b.dataset.openTx));
    });
    root.querySelectorAll('[data-settle-from]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        KV.Modals.openTxModal({
          type: 'repayment',
          mode: 'upi',
          fromUserId: b.dataset.settleFrom,
          toUserId: b.dataset.settleTo,
          amountPaise: Number(b.dataset.settleAmt || 0),
          entityId: b.dataset.settleEntity || undefined,
          title: `Settlement: ${S().memberName(b.dataset.settleFrom, true)} → ${S().memberName(b.dataset.settleTo, true)}`
        });
      });
    });
  }

  function renderView(root, ctx) {
    switch (ctx.view) {
      case 'dashboard': renderDashboard(root, ctx); break;
      case 'entities': renderEntities(root, ctx, false); break;
      case 'vault': renderEntities(root, ctx, true); break;
      case 'entity': renderEntityDetail(root, ctx); break;
      case 'ledger': renderLedger(root, ctx); break;
      case 'splits': renderSplits(root, ctx); break;
      case 'people': renderPeople(root, ctx); break;
      case 'approvals': renderApprovals(root, ctx); break;
      case 'reports': renderReports(root, ctx); break;
      default: renderDashboard(root, ctx);
    }
  }

  return { renderView, avatarHtml, exportCSV };
})();
