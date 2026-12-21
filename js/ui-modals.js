window.KV = window.KV || {};

KV.Modals = (() => {
  const U = () => KV.Utils;
  const S = () => KV.Store;
  const SP = () => KV.Splits;

  // =========================================================================
  // 1. ADD / EDIT TRANSACTION MODAL (Full Splitwise + Multi-Mode + Linked)
  // =========================================================================
  function openTxModal(prefill = {}, editingTxId = null) {
    const state = S().get();
    const editing = editingTxId ? state.transactions.find((t) => t.id === editingTxId) : null;
    const base = editing || prefill || {};
    const entities = S().visibleEntities(KV.UI.ctx.vaultUnlocked);
    const defaultEntityId = base.entityId || KV.UI.ctx.selectedEntityId || entities[0]?.id || state.entities[0]?.id;

    let draft = {
      type: base.type || 'expense',
      entityId: defaultEntityId,
      linkedEntityId: base.linkedEntityId || (entities.find((e) => e.id !== defaultEntityId)?.id || ''),
      title: base.title || '',
      amount: base.amountPaise ? (base.amountPaise / 100) : '',
      mode: base.mode || 'cash',
      category: base.category || 'General',
      whereSpent: base.whereSpent || '',
      date: base.date || U().todayISO(),
      notes: base.notes || '',
      fromUserId: base.fromUserId || state.activeUserId,
      toUserId: base.toUserId || (state.members.find((m) => m.id !== state.activeUserId)?.id || state.activeUserId),
      splitMode: base.splitMode || 'equal',
      multiPayer: editing ? (editing.payers?.length > 1) : false,
      payers: editing?.payers?.length
        ? editing.payers.map((p) => ({ userId: p.userId, amount: p.paise / 100 }))
        : [{ userId: base.fromUserId || state.activeUserId, amount: base.amountPaise ? base.amountPaise / 100 : '' }],
      participants: [],
      items: editing?.items?.length
        ? editing.items.map((it) => ({ name: it.name, amount: (it.paise || 0) / 100, userIds: [...(it.userIds || [])] }))
        : [{ name: '', amount: '', userIds: [] }],
      receiptData: base.receiptData || null,
      autoConfirm: !!base.autoConfirm
    };

    function syncParticipantsForEntity() {
      const ent = S().getEntity(draft.entityId);
      const memIds = ent?.members?.length ? ent.members.map((m) => m.userId) : state.members.map((m) => m.id);
      const preSplit = base.splitUserIds;
      draft.participants = memIds.map((uid) => {
        const old = editing?.splits?.find((s) => s.userId === uid);
        const included = editing
          ? !!old
          : (preSplit ? preSplit.includes(uid) : true);
        let value = '';
        if (old) {
          if (draft.splitMode === 'exact') value = old.paise / 100;
          else if (draft.splitMode === 'percent' || draft.splitMode === 'shares' || draft.splitMode === 'adjustment') value = old.meta ?? '';
        } else if (draft.splitMode === 'shares') value = 1;
        else if (draft.splitMode === 'percent') value = '';
        return { userId: uid, included, value };
      });
      if (draft.items.length === 1 && !draft.items[0].userIds.length) {
        draft.items[0].userIds = [...memIds];
      }
      if (!draft.multiPayer && !memIds.includes(draft.payers[0]?.userId)) {
        draft.payers[0].userId = memIds[0] || state.activeUserId;
      }
    }
    syncParticipantsForEntity();

    const html = `
      <div class="modal-header">
        <h3>${editing ? 'Edit Entry (Tracked in Audit Log)' : 'New Ledger / Splitwise Entry'}</h3>
        <button class="icon-btn" data-close-modal aria-label="Close">&times;</button>
      </div>
      <form id="tx-form" class="modal-body">
        <div class="form-grid">
          <div class="field">
            <label>Entry Type</label>
            <select class="select" name="type" id="tx-type">
              ${Object.entries(U().TX_META).map(([k, v]) =>
                `<option value="${k}" ${draft.type === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label>Entity / Group</label>
            <select class="select" name="entityId" id="tx-entity">
              ${entities.map((e) =>
                `<option value="${U().esc(e.id)}" ${draft.entityId === e.id ? 'selected' : ''}>${U().esc(e.icon)} ${U().esc(e.name)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field span-2">
            <label>Title / Purpose</label>
            <input class="input" name="title" id="tx-title" required placeholder="e.g., Warehouse Rent, Cash given to Daniel, Coastal Dinner..." value="${U().esc(draft.title)}" />
          </div>
          <div class="field">
            <label>Amount (₹)</label>
            <input class="input num" type="number" step="0.01" min="0.01" name="amount" id="tx-amount" required placeholder="0.00" value="${U().esc(draft.amount)}" />
          </div>
          <div class="field">
            <label>Payment Mode</label>
            <select class="select" name="mode" id="tx-mode">
              ${Object.entries(U().MODE_LABELS).map(([k, v]) =>
                `<option value="${k}" ${draft.mode === k ? 'selected' : ''}>${v}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label>Date</label>
            <input class="input" type="date" name="date" id="tx-date" value="${U().esc(draft.date)}" required />
          </div>
          <div class="field">
            <label>Category</label>
            <select class="select" name="category" id="tx-category">
              ${U().CATEGORIES.map((c) => `<option value="${U().esc(c)}" ${draft.category === c ? 'selected' : ''}>${U().esc(c)}</option>`).join('')}
            </select>
          </div>
          <div class="field span-2">
            <label>Where Spent / Handover Place / Bank Ref</label>
            <input class="input" name="whereSpent" id="tx-where" placeholder="e.g., Highway Fuel Station, Office Safe, Bank Ref #41928..." value="${U().esc(draft.whereSpent)}" />
          </div>
        </div>

        <div id="tx-dynamic-section"></div>

        <div class="form-grid">
          <div class="field">
            <label>Receipt / Cash Slip / UPI Screenshot</label>
            <input class="input" type="file" accept="image/*" id="tx-receipt" style="padding:6px;" />
            <div id="tx-receipt-preview">${draft.receiptData ? `<img src="${draft.receiptData}" class="receipt-preview" alt="Receipt" /><button type="button" class="btn btn-xs btn-danger-soft" id="tx-rm-receipt">Remove</button>` : ''}</div>
          </div>
          <div class="field">
            <label>Notes</label>
            <textarea class="textarea" name="notes" id="tx-notes" placeholder="Optional details...">${U().esc(draft.notes)}</textarea>
          </div>
        </div>
        ${!editing ? `<label style="display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--text-secondary);cursor:pointer;">
          <input type="checkbox" id="tx-autoconfirm" ${draft.autoConfirm ? 'checked' : ''} /> Auto-confirm immediately (skip pending handshake)
        </label>` : ''}
      </form>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" form="tx-form" class="btn btn-primary">${editing ? 'Save Changes' : 'Save Entry'}</button>
      </div>
    `;

    KV.UI.openModal(html, {
      size: 'wide',
      onMount: (dialog) => {
        const dyn = dialog.querySelector('#tx-dynamic-section');

        function renderDynamic() {
          const t = draft.type;
          const totalPaise = U().toPaise(dialog.querySelector('#tx-amount').value || draft.amount || 0);
          const ent = S().getEntity(draft.entityId);
          const cur = ent?.currency || 'INR';

          if (t === 'income' || t === 'capital_in') {
            dyn.innerHTML = `
              <div class="split-box">
                <div class="field">
                  <label>${t === 'capital_in' ? 'Partner Putting Capital In' : 'Received Into Account / Person'}</label>
                  <select class="select" id="dyn-from">
                    ${state.members.map((m) => `<option value="${U().esc(m.id)}" ${draft.fromUserId === m.id ? 'selected' : ''}>${U().esc(m.name)}</option>`).join('')}
                  </select>
                </div>
              </div>`;
            dyn.querySelector('#dyn-from')?.addEventListener('change', (e) => { draft.fromUserId = e.target.value; });
            return;
          }

          if (t === 'cash_transfer' || t === 'repayment' || t === 'drawing' || t === 'inter_entity') {
            dyn.innerHTML = `
              <div class="split-box">
                <div class="form-grid">
                  <div class="field">
                    <label>From (Who Gave / Paid)</label>
                    <select class="select" id="dyn-from">
                      ${state.members.map((m) => `<option value="${U().esc(m.id)}" ${draft.fromUserId === m.id ? 'selected' : ''}>${U().esc(m.name)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label>To (Who Received)</label>
                    <select class="select" id="dyn-to">
                      ${state.members.map((m) => `<option value="${U().esc(m.id)}" ${draft.toUserId === m.id ? 'selected' : ''}>${U().esc(m.name)}</option>`).join('')}
                    </select>
                  </div>
                  ${t === 'inter_entity' ? `
                    <div class="field span-2">
                      <label>Target Entity (Auto-creates linked mirror entry!)</label>
                      <select class="select" id="dyn-linked-ent">
                        ${entities.filter((e) => e.id !== draft.entityId).map((e) =>
                          `<option value="${U().esc(e.id)}" ${draft.linkedEntityId === e.id ? 'selected' : ''}>${U().esc(e.icon)} ${U().esc(e.name)}</option>`
                        ).join('')}
                      </select>
                    </div>` : ''}
                </div>
              </div>`;
            dyn.querySelector('#dyn-from')?.addEventListener('change', (e) => { draft.fromUserId = e.target.value; });
            dyn.querySelector('#dyn-to')?.addEventListener('change', (e) => { draft.toUserId = e.target.value; });
            dyn.querySelector('#dyn-linked-ent')?.addEventListener('change', (e) => { draft.linkedEntityId = e.target.value; });
            return;
          }

          // Full Splitwise Expense UI
          const computed = SP().computeSplits(draft.splitMode, totalPaise, draft.participants, draft.items);
          const sumPaise = computed.reduce((s, x) => s + x.paise, 0);
          const diffPaise = totalPaise - sumPaise;
          const isValid = totalPaise <= 0 || Math.abs(diffPaise) <= 1;

          dyn.innerHTML = `
            <div class="split-box">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                <strong style="font-size:13px;">Paid By</strong>
                <label style="font-size:12px;color:var(--text-secondary);cursor:pointer;display:flex;align-items:center;gap:5px;">
                  <input type="checkbox" id="sp-multipayer" ${draft.multiPayer ? 'checked' : ''} /> Multiple people paid
                </label>
              </div>
              ${draft.multiPayer
                ? `<div style="display:flex;flex-direction:column;gap:6px;">
                     ${draft.participants.map((p) => {
                       const existing = draft.payers.find((x) => x.userId === p.userId);
                       return `<div class="split-row">
                         <span class="split-name">${U().esc(S().memberName(p.userId))}</span>
                         <input type="number" step="0.01" min="0" class="input num" data-mp="${U().esc(p.userId)}" placeholder="0" value="${existing ? U().esc(existing.amount) : ''}" />
                       </div>`;
                     }).join('')}
                   </div>`
                : `<select class="select" id="sp-single-payer">
                     ${state.members.map((m) => `<option value="${U().esc(m.id)}" ${draft.payers[0]?.userId === m.id ? 'selected' : ''}>${U().esc(m.name)}</option>`).join('')}
                   </select>`}

              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:4px;">
                <strong style="font-size:13px;">Split Between (Equally / Unequally)</strong>
                <div class="seg" style="flex-wrap:wrap;">
                  ${[['equal', 'Equal'], ['exact', 'Exact ₹'], ['percent', '%'], ['shares', 'Shares'], ['adjustment', '+Adj'], ['itemized', 'Itemized']].map(([k, lbl]) =>
                    `<button type="button" data-smode="${k}" class="${draft.splitMode === k ? 'active' : ''}">${lbl}</button>`
                  ).join('')}
                </div>
              </div>

              ${draft.splitMode === 'itemized'
                ? `<div style="display:flex;flex-direction:column;gap:8px;">
                     ${draft.items.map((it, idx) => `
                       <div class="itemized-row">
                         <input class="input" placeholder="Item name (e.g. Drinks)" data-it-name="${idx}" value="${U().esc(it.name)}" />
                         <input class="input num" type="number" step="0.01" placeholder="₹" data-it-amt="${idx}" value="${U().esc(it.amount)}" />
                         <button type="button" class="btn btn-xs btn-danger-soft" data-it-rm="${idx}">✕</button>
                         <div class="itemized-checks">
                           ${draft.participants.map((p) => {
                             const sel = it.userIds.includes(p.userId);
                             return `<span class="check-chip ${sel ? 'selected' : ''}" data-it-u="${idx}::${U().esc(p.userId)}">${U().esc(S().memberName(p.userId, true))}</span>`;
                           }).join('')}
                         </div>
                       </div>
                     `).join('')}
                     <button type="button" class="btn btn-xs btn-soft" id="btn-add-item" style="align-self:flex-start;">+ Add Bill Item</button>
                   </div>`
                : `<div style="display:flex;flex-direction:column;gap:6px;">
                     ${draft.participants.map((p, idx) => {
                       const c = computed.find((x) => x.userId === p.userId);
                       const suffix = draft.splitMode === 'percent' ? '%' : draft.splitMode === 'shares' ? 'sh' : draft.splitMode === 'adjustment' ? '+₹' : '₹';
                       return `<div class="split-row">
                         <input type="checkbox" data-sp-inc="${idx}" ${p.included ? 'checked' : ''} />
                         <span class="split-name">${U().esc(S().memberName(p.userId))}</span>
                         ${draft.splitMode !== 'equal' ? `<input type="number" step="0.01" class="input num" data-sp-val="${idx}" placeholder="${suffix}" value="${U().esc(p.value)}" ${!p.included ? 'disabled' : ''} />` : ''}
                         <span class="num muted" style="min-width:78px;text-align:right;font-size:12px;">${c ? U().formatMoney(c.paise, cur) : '₹0'}</span>
                       </div>`;
                     }).join('')}
                   </div>`}

              <div class="split-summary">
                <span>Split Total: <strong class="num">${U().formatMoney(sumPaise, cur)}</strong> / ${U().formatMoney(totalPaise, cur)}</span>
                <span class="${isValid ? 'pos' : 'neg'}">${isValid ? '✓ Balanced' : `Diff: ${U().formatMoney(diffPaise, cur, { plus: true })}`}</span>
              </div>
            </div>
          `;

          // Bind dynamic split events
          dyn.querySelector('#sp-multipayer')?.addEventListener('change', (e) => {
            draft.multiPayer = e.target.checked;
            if (draft.multiPayer && draft.payers.length === 1) {
              draft.payers = [{ userId: draft.payers[0].userId, amount: dialog.querySelector('#tx-amount').value || '' }];
            }
            renderDynamic();
          });
          dyn.querySelector('#sp-single-payer')?.addEventListener('change', (e) => {
            draft.payers = [{ userId: e.target.value, amount: dialog.querySelector('#tx-amount').value || '' }];
          });
          dyn.querySelectorAll('[data-mp]').forEach((inp) => {
            inp.addEventListener('input', () => {
              const uid = inp.dataset.mp;
              const v = inp.value;
              const hit = draft.payers.find((x) => x.userId === uid);
              if (hit) hit.amount = v;
              else draft.payers.push({ userId: uid, amount: v });
            });
          });
          dyn.querySelectorAll('[data-smode]').forEach((btn) => {
            btn.addEventListener('click', () => {
              draft.splitMode = btn.dataset.smode;
              if (draft.splitMode === 'shares') draft.participants.forEach((p) => { if (!p.value) p.value = 1; });
              renderDynamic();
            });
          });
          dyn.querySelectorAll('[data-sp-inc]').forEach((cb) => {
            cb.addEventListener('change', () => { draft.participants[Number(cb.dataset.spInc)].included = cb.checked; renderDynamic(); });
          });
          dyn.querySelectorAll('[data-sp-val]').forEach((inp) => {
            inp.addEventListener('input', () => {
              draft.participants[Number(inp.dataset.spVal)].value = inp.value;
              // Live update preview amounts without losing focus
              const tp = U().toPaise(dialog.querySelector('#tx-amount').value || 0);
              const comp = SP().computeSplits(draft.splitMode, tp, draft.participants, draft.items);
              dyn.querySelectorAll('.split-row').forEach((row, i) => {
                const p = draft.participants[i];
                const c = comp.find((x) => x.userId === p?.userId);
                const span = row.querySelector('span.num');
                if (span) span.textContent = c ? U().formatMoney(c.paise, cur) : '₹0';
              });
              const sP = comp.reduce((s, x) => s + x.paise, 0);
              const sumEl = dyn.querySelector('.split-summary');
              if (sumEl) {
                const diff = tp - sP;
                const ok = tp <= 0 || Math.abs(diff) <= 1;
                sumEl.innerHTML = `<span>Split Total: <strong class="num">${U().formatMoney(sP, cur)}</strong> / ${U().formatMoney(tp, cur)}</span><span class="${ok ? 'pos' : 'neg'}">${ok ? '✓ Balanced' : `Diff: ${U().formatMoney(diff, cur, { plus: true })}`}</span>`;
              }
            });
          });
          dyn.querySelector('#btn-add-item')?.addEventListener('click', () => {
            draft.items.push({ name: '', amount: '', userIds: draft.participants.map((p) => p.userId) });
            renderDynamic();
          });
          dyn.querySelectorAll('[data-it-name]').forEach((inp) => inp.addEventListener('input', () => { draft.items[Number(inp.dataset.itName)].name = inp.value; }));
          dyn.querySelectorAll('[data-it-amt]').forEach((inp) => inp.addEventListener('input', () => {
            draft.items[Number(inp.dataset.itAmt)].amount = inp.value;
            const totalIt = draft.items.reduce((s, it) => s + U().toPaise(it.amount || 0), 0);
            dialog.querySelector('#tx-amount').value = totalIt > 0 ? (totalIt / 100).toFixed(2) : '';
            draft.amount = dialog.querySelector('#tx-amount').value;
            const comp = SP().computeSplits('itemized', totalIt, draft.participants, draft.items);
            const sP = comp.reduce((s, x) => s + x.paise, 0);
            const sumEl = dyn.querySelector('.split-summary');
            if (sumEl) {
              const diff = totalIt - sP;
              const ok = totalIt <= 0 || Math.abs(diff) <= 1;
              sumEl.innerHTML = `<span>Split Total: <strong class="num">${U().formatMoney(sP, cur)}</strong> / ${U().formatMoney(totalIt, cur)}</span><span class="${ok ? 'pos' : 'neg'}">${ok ? '✓ Balanced' : `Diff: ${U().formatMoney(diff, cur, { plus: true })}`}</span>`;
            }
          }));
          dyn.querySelectorAll('[data-it-rm]').forEach((btn) => btn.addEventListener('click', () => {
            if (draft.items.length > 1) { draft.items.splice(Number(btn.dataset.itRm), 1); renderDynamic(); }
          }));
          dyn.querySelectorAll('[data-it-u]').forEach((chip) => chip.addEventListener('click', () => {
            const [idx, uid] = chip.dataset.itU.split('::');
            const arr = draft.items[Number(idx)].userIds;
            const pos = arr.indexOf(uid);
            if (pos >= 0) arr.splice(pos, 1); else arr.push(uid);
            renderDynamic();
          }));
        }

        renderDynamic();

        dialog.querySelector('#tx-type').addEventListener('change', (e) => { draft.type = e.target.value; renderDynamic(); });
        dialog.querySelector('#tx-entity').addEventListener('change', (e) => { draft.entityId = e.target.value; syncParticipantsForEntity(); renderDynamic(); });
        dialog.querySelector('#tx-amount').addEventListener('input', (e) => { draft.amount = e.target.value; if (draft.type === 'expense') renderDynamic(); });

        dialog.querySelector('#tx-receipt').addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            draft.receiptData = await U().compressImage(file);
            dialog.querySelector('#tx-receipt-preview').innerHTML = `<img src="${draft.receiptData}" class="receipt-preview" alt="Receipt" /><button type="button" class="btn btn-xs btn-danger-soft" id="tx-rm-receipt">Remove</button>`;
            dialog.querySelector('#tx-rm-receipt')?.addEventListener('click', () => { draft.receiptData = null; dialog.querySelector('#tx-receipt-preview').innerHTML = ''; });
          } catch (err) {
            U().toast('Could not attach image', 'error');
          }
        });
        dialog.querySelector('#tx-rm-receipt')?.addEventListener('click', () => {
          draft.receiptData = null;
          dialog.querySelector('#tx-receipt-preview').innerHTML = '';
        });

        dialog.querySelector('#tx-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = dialog.querySelector('#tx-title').value.trim();
          const amountPaise = U().toPaise(dialog.querySelector('#tx-amount').value);
          if (!title || amountPaise <= 0) { U().toast('Enter a valid title and positive amount', 'error'); return; }

          const payload = {
            entityId: dialog.querySelector('#tx-entity').value,
            type: dialog.querySelector('#tx-type').value,
            title,
            amountPaise,
            mode: dialog.querySelector('#tx-mode').value,
            date: dialog.querySelector('#tx-date').value,
            category: dialog.querySelector('#tx-category').value,
            whereSpent: dialog.querySelector('#tx-where').value.trim(),
            notes: dialog.querySelector('#tx-notes').value.trim(),
            receiptData: draft.receiptData,
            autoConfirm: !!dialog.querySelector('#tx-autoconfirm')?.checked
          };

          if (payload.type === 'income' || payload.type === 'capital_in') {
            payload.fromUserId = draft.fromUserId;
            payload.payers = [{ userId: draft.fromUserId, paise: amountPaise }];
            payload.splits = [{ userId: draft.fromUserId, paise: amountPaise }];
          } else if (payload.type === 'cash_transfer' || payload.type === 'repayment' || payload.type === 'drawing' || payload.type === 'inter_entity') {
            payload.fromUserId = draft.fromUserId;
            payload.toUserId = draft.toUserId;
            payload.linkedEntityId = payload.type === 'inter_entity' ? draft.linkedEntityId : null;
            payload.payers = [{ userId: draft.fromUserId, paise: amountPaise }];
            payload.splits = [{ userId: draft.toUserId, paise: amountPaise }];
          } else {
            payload.splitMode = draft.splitMode;
            const payers = draft.multiPayer
              ? draft.payers.filter((p) => U().toPaise(p.amount) > 0).map((p) => ({ userId: p.userId, paise: U().toPaise(p.amount) }))
              : [{ userId: draft.payers[0]?.userId || state.activeUserId, paise: amountPaise }];
            const payerSum = payers.reduce((s, p) => s + p.paise, 0);
            if (Math.abs(payerSum - amountPaise) > 1) {
              U().toast(`Multi-payer sum (${U().formatMoney(payerSum)}) must equal total (${U().formatMoney(amountPaise)})`, 'error');
              return;
            }
            const cleanItems = draft.items
              .filter((it) => U().toPaise(it.amount) > 0)
              .map((it) => ({ name: it.name.trim() || 'Item', paise: U().toPaise(it.amount), userIds: it.userIds }));
            const splits = SP().computeSplits(draft.splitMode, amountPaise, draft.participants, cleanItems);
            const splitSum = splits.reduce((s, x) => s + x.paise, 0);
            if (Math.abs(splitSum - amountPaise) > 1) {
              U().toast(`Splits (${U().formatMoney(splitSum)}) must equal total (${U().formatMoney(amountPaise)})`, 'error');
              return;
            }
            payload.payers = payers;
            payload.splits = splits;
            payload.items = draft.splitMode === 'itemized' ? cleanItems : [];
          }

          try {
            if (editing) {
              S().updateTransaction(editing.id, payload);
              U().toast('Entry updated & logged in Audit Trail');
            } else {
              S().addTransaction(payload);
              U().toast(payload.type === 'inter_entity' ? 'Linked transfer saved in both entities!' : 'Entry saved!');
            }
            KV.UI.closeModal();
            KV.UI.render();
          } catch (err) {
            U().toast(err.message, 'error');
          }
        });
      }
    });
  }

  // =========================================================================
  // 2. TRANSACTION DETAIL & HANDSHAKE MODAL
  // =========================================================================
  function openTxDetailModal(txId) {
    const state = S().get();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    const ent = S().getEntity(tx.entityId);
    const cur = ent?.currency || 'INR';
    const meta = U().TX_META[tx.type] || U().TX_META.expense;
    const history = state.auditLogs.filter((l) => l.txId === tx.id);

    const html = `
      <div class="modal-header">
        <h3>${meta.icon} ${U().esc(tx.title)}</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div>
            <div style="font-size:28px;font-weight:800;" class="num">${U().moneySpan(tx.amountPaise, cur)}</div>
            <div class="muted" style="font-size:12px;">${U().esc(ent?.icon || '')} ${U().esc(ent?.name || '')} &bull; ${U().formatDate(tx.date)} &bull; ${U().esc(U().MODE_LABELS[tx.mode] || tx.mode)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge ${meta.badge}">${meta.label}</span>
            <span class="badge ${tx.status === 'confirmed' ? 'badge-brand' : tx.status === 'disputed' ? 'badge-danger' : 'badge-warn'}">${tx.status}</span>
            ${tx.isDeleted ? `<span class="badge badge-muted">Soft-Deleted</span>` : ''}
          </div>
        </div>

        <div class="split-box" style="font-size:13px;">
          <div><strong>Category:</strong> ${U().esc(tx.category || 'General')}</div>
          ${tx.whereSpent ? `<div><strong>Where / Ref:</strong> ${U().esc(tx.whereSpent)}</div>` : ''}
          ${tx.notes ? `<div><strong>Notes:</strong> ${U().esc(tx.notes)}</div>` : ''}
          <div><strong>Paid by:</strong> ${(tx.payers || []).map((p) => `${U().esc(S().memberName(p.userId))} (${U().formatMoney(p.paise, cur)})`).join(', ') || U().esc(S().memberName(tx.fromUserId))}</div>
          ${tx.splits?.length ? `<div><strong>Split (${U().esc(tx.splitMode || 'direct')}):</strong>
            <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;">
              ${tx.splits.map((s) => `<span class="badge badge-muted">${U().esc(S().memberName(s.userId, true))}: ${U().formatMoney(s.paise, cur)}</span>`).join('')}
            </div>
          </div>` : ''}
          ${tx.items?.length ? `<div><strong>Itemized Bill:</strong>
            <ul style="margin:6px 0 0;padding-left:18px;font-size:12px;">
              ${tx.items.map((it) => `<li>${U().esc(it.name)} — ${U().formatMoney(it.paise, cur)} (${it.userIds.map((u) => S().memberName(u, true)).join(', ')})</li>`).join('')}
            </ul>
          </div>` : ''}
          <div><strong>Confirmed by:</strong> ${(tx.confirmedBy || []).map((u) => S().memberName(u, true)).join(', ') || 'None yet'}</div>
        </div>

        ${tx.receiptData ? `<div><label class="micro-label">Attached Proof</label><img src="${tx.receiptData}" class="receipt-preview" alt="Receipt" /></div>` : ''}

        ${history.length ? `<div>
          <label class="micro-label">Audit History (${history.length})</label>
          <div style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text-secondary);">
            ${history.map((h) => `<div>• <strong>${U().esc(S().memberName(h.actorId, true))}</strong>: ${U().esc(h.summary)} <span class="muted">(${U().formatDateTime(h.at)})</span></div>`).join('')}
          </div>
        </div>` : ''}
      </div>
      <div class="modal-footer" style="justify-content:space-between;flex-wrap:wrap;">
        <div style="display:flex;gap:6px;">
          ${!tx.isDeleted
            ? `<button class="btn btn-sm btn-danger-soft" id="td-del">Soft Delete</button>
               <button class="btn btn-sm btn-outline" id="td-dispute">Flag Dispute</button>`
            : `<button class="btn btn-sm btn-soft" id="td-restore">Restore</button>`}
        </div>
        <div style="display:flex;gap:6px;">
          ${!tx.isDeleted && tx.status !== 'confirmed' ? `<button class="btn btn-sm btn-soft" id="td-confirm">✓ Confirm</button>` : ''}
          ${!tx.isDeleted ? `<button class="btn btn-sm btn-primary" id="td-edit">Edit Entry</button>` : ''}
          <button class="btn btn-sm btn-ghost" data-close-modal>Close</button>
        </div>
      </div>
    `;

    KV.UI.openModal(html, {
      onMount: (d) => {
        d.querySelector('#td-edit')?.addEventListener('click', () => openTxModal({}, tx.id));
        d.querySelector('#td-confirm')?.addEventListener('click', () => { S().setTxStatus(tx.id, 'confirmed'); U().toast('Confirmed!'); KV.UI.closeModal(); KV.UI.render(); });
        d.querySelector('#td-dispute')?.addEventListener('click', () => { S().setTxStatus(tx.id, 'disputed'); U().toast('Flagged as disputed', 'warn'); KV.UI.closeModal(); KV.UI.render(); });
        d.querySelector('#td-del')?.addEventListener('click', () => {
          try { S().softDeleteTransaction(tx.id); U().toast('Soft-deleted (recoverable in Approvals & Audit)'); KV.UI.closeModal(); KV.UI.render(); }
          catch (err) { U().toast(err.message, 'error'); }
        });
        d.querySelector('#td-restore')?.addEventListener('click', () => { S().restoreTransaction(tx.id); U().toast('Entry restored'); KV.UI.closeModal(); KV.UI.render(); });
      }
    });
  }

  // =========================================================================
  // 3. CREATE / EDIT ENTITY MODAL
  // =========================================================================
  function openEntityModal(entityId = null, defaultType = 'company') {
    const state = S().get();
    const editing = entityId ? S().getEntity(entityId) : null;
    const type = editing?.type || defaultType;
    const selectedMembers = new Map((editing?.members || state.members.filter((m) => type === 'company' ? m.isPartner : m.id === state.activeUserId).map((m) => ({ userId: m.id, role: m.id === state.activeUserId ? 'owner' : (type === 'company' ? 'partner' : 'member') }))).map((x) => [x.userId, x.role]));

    const html = `
      <div class="modal-header">
        <h3>${editing ? 'Edit Entity' : 'Create Unlimited Entity / Group'}</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="ent-form" class="modal-body">
        <div class="form-grid">
          <div class="field span-2">
            <label>Entity Name</label>
            <input class="input" id="ef-name" required placeholder="e.g., Horizon Exports, Mountain Trip, Personal Savings..." value="${U().esc(editing?.name || '')}" />
          </div>
          <div class="field">
            <label>Type</label>
            <select class="select" id="ef-type">
              ${Object.entries(U().ENTITY_TYPES).map(([k, v]) =>
                `<option value="${k}" ${type === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label>Currency</label>
            <select class="select" id="ef-cur">
              ${Object.entries(U().CURRENCIES).map(([k, v]) =>
                `<option value="${k}" ${(editing?.currency || 'INR') === k ? 'selected' : ''}>${k} (${v.symbol.trim()})</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label>Icon (Emoji)</label>
            <input class="input" id="ef-icon" value="${U().esc(editing?.icon || U().ENTITY_TYPES[type].icon)}" />
          </div>
          <div class="field">
            <label>Budget Limit (optional)</label>
            <input class="input num" type="number" step="1" min="0" id="ef-budget" value="${editing?.budgetPaise ? editing.budgetPaise / 100 : ''}" placeholder="e.g. 500000" />
          </div>
          <div class="field span-2">
            <label>Accent Color</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;" id="ef-colors">
              ${U().PALETTE.map((c) => `<button type="button" data-col="${c}" style="width:28px;height:28px;border-radius:50%;background:${c};border:2px solid ${(editing?.color || U().PALETTE[0]) === c ? '#fff' : 'transparent'};cursor:pointer;"></button>`).join('')}
            </div>
          </div>
          <div class="field span-2">
            <label>Members &amp; Roles</label>
            <div class="split-box" style="gap:6px;">
              ${state.members.map((m) => `
                <div class="split-row">
                  <input type="checkbox" data-em="${U().esc(m.id)}" ${selectedMembers.has(m.id) ? 'checked' : ''} />
                  <span class="split-name">${U().esc(m.name)}</span>
                  <select class="select-sm" style="width:120px;" data-er="${U().esc(m.id)}">
                    ${['owner', 'partner', 'member', 'viewer'].map((r) =>
                      `<option value="${r}" ${(selectedMembers.get(m.id) || 'partner') === r ? 'selected' : ''}>${r}</option>`
                    ).join('')}
                  </select>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="field span-2">
            <label>Notes</label>
            <textarea class="textarea" id="ef-notes" placeholder="Business purpose, trip dates, or secret reminder...">${U().esc(editing?.notes || '')}</textarea>
          </div>
        </div>
      </form>
      <div class="modal-footer" style="justify-content:space-between;">
        <div>${editing ? `<button type="button" class="btn btn-sm btn-danger-soft" id="ef-archive">Archive Entity</button>` : ''}</div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" form="ent-form" class="btn btn-primary">${editing ? 'Save Entity' : 'Create Entity'}</button>
        </div>
      </div>
    `;

    let chosenColor = editing?.color || U().PALETTE[state.entities.length % U().PALETTE.length];
    KV.UI.openModal(html, {
      onMount: (d) => {
        d.querySelectorAll('[data-col]').forEach((b) => {
          b.addEventListener('click', () => {
            chosenColor = b.dataset.col;
            d.querySelectorAll('[data-col]').forEach((x) => { x.style.borderColor = x.dataset.col === chosenColor ? '#fff' : 'transparent'; });
          });
        });
        d.querySelector('#ef-archive')?.addEventListener('click', () => {
          S().archiveEntity(editing.id, true);
          U().toast(`Archived ${editing.name}`);
          KV.UI.closeModal();
          KV.UI.navigate('entities');
        });
        d.querySelector('#ent-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = d.querySelector('#ef-name').value.trim();
          if (!name) return;
          const members = [];
          d.querySelectorAll('[data-em]').forEach((cb) => {
            if (cb.checked) {
              const role = d.querySelector(`[data-er="${cb.dataset.em}"]`).value;
              members.push({ userId: cb.dataset.em, role });
            }
          });
          if (!members.length) members.push({ userId: state.activeUserId, role: 'owner' });

          const saved = S().saveEntity({
            id: editing?.id,
            name,
            type: d.querySelector('#ef-type').value,
            currency: d.querySelector('#ef-cur').value,
            icon: d.querySelector('#ef-icon').value.trim() || '🏢',
            color: chosenColor,
            budget: d.querySelector('#ef-budget').value || 0,
            notes: d.querySelector('#ef-notes').value,
            members
          });
          U().toast(editing ? 'Entity updated' : `Created "${saved.name}"`);
          KV.UI.closeModal();
          if (saved.isSecret) KV.UI.ctx.vaultUnlocked = true;
          KV.UI.openEntity(saved.id);
        });
      }
    });
  }

  // =========================================================================
  // 4. ADD PARTNER / FRIEND MODAL
  // =========================================================================
  function openAddMemberModal() {
    const html = `
      <div class="modal-header">
        <h3>Add Partner / Friend</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="mem-form" class="modal-body">
        <div class="field"><label>Full Name</label><input class="input" id="mf-name" required placeholder="e.g., Sam Parker" /></div>
        <div class="field"><label>Phone / WhatsApp (optional)</label><input class="input" id="mf-phone" placeholder="98XXXXXXXX" /></div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
          <input type="checkbox" id="mf-partner" /> Mark as Business Partner (appears in Master Company Matrix)
        </label>
      </form>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" form="mem-form" class="btn btn-primary">Add Person</button>
      </div>
    `;
    KV.UI.openModal(html, {
      size: 'narrow',
      onMount: (d) => {
        d.querySelector('#mem-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const m = S().addMember({
            name: d.querySelector('#mf-name').value,
            phone: d.querySelector('#mf-phone').value,
            isPartner: d.querySelector('#mf-partner').checked
          });
          U().toast(`Added ${m.name}`);
          KV.UI.closeModal();
          KV.UI.render();
        });
      }
    });
  }

  // =========================================================================
  // 5. SETTINGS, AES-256 VAULT ENCRYPTION, AUTO-LOCK & BACKUP MODAL
  // =========================================================================
  function openVaultUnlockModal(onSuccess) {
    const hint = S().get().settings.vaultHint;
    const html = `
      <div class="modal-header">
        <h3>🛡️ Unlock Encrypted Secret Vault</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="vu-form" class="modal-body">
        <p class="muted" style="margin:0;font-size:13px;">Your secret records are stored as <strong>AES-256-GCM</strong> ciphertext. Enter your passphrase to decrypt them into memory for this session.</p>
        ${hint ? `<div class="badge badge-info" style="align-self:flex-start;">Hint: ${U().esc(hint)}</div>` : ''}
        <div class="field">
          <label>Vault Passphrase</label>
          <input class="input" type="password" id="vu-pass" required autocomplete="current-password" placeholder="Enter your vault passphrase" autofocus />
        </div>
        <div id="vu-err" style="color:var(--danger);font-size:12.5px;min-height:16px;"></div>
      </form>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" form="vu-form" class="btn btn-primary" id="vu-submit">Decrypt &amp; Unlock</button>
      </div>
    `;
    KV.UI.openModal(html, {
      size: 'narrow',
      onMount: (d) => {
        d.querySelector('#vu-pass')?.focus();
        d.querySelector('#vu-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const pw = d.querySelector('#vu-pass').value;
          const err = d.querySelector('#vu-err');
          const btn = d.querySelector('#vu-submit');
          err.textContent = '';
          btn.disabled = true;
          btn.textContent = 'Decrypting...';
          try {
            const res = await S().unlockEncryptedVault(pw);
            KV.UI.closeModal();
            U().toast(`Vault decrypted (${res.count} secret ${res.count === 1 ? 'entity' : 'entities'})`);
            if (onSuccess) onSuccess();
          } catch (ex) {
            err.textContent = ex.message || 'Incorrect passphrase';
            btn.disabled = false;
            btn.textContent = 'Decrypt & Unlock';
          }
        });
      }
    });
  }

  function openVaultEncryptModal(mode = 'enable') {
    // mode: 'enable' | 'change' | 'disable'
    const titles = {
      enable: '🛡️ Enable AES-256-GCM Vault Encryption',
      change: 'Change Vault Passphrase',
      disable: 'Disable Vault Encryption'
    };
    const html = `
      <div class="modal-header">
        <h3>${titles[mode]}</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="ve-form" class="modal-body">
        ${mode === 'enable' ? `<p class="muted" style="margin:0;font-size:12.5px;">Encrypts all Secret Vault entities, transactions, notes &amp; receipt images using <strong>PBKDF2-SHA256 (150k rounds) + AES-256-GCM</strong>. <strong>Warning:</strong> if you forget this passphrase, encrypted records cannot be recovered.</p>` : ''}
        ${mode !== 'enable' ? `
          <div class="field">
            <label>Current Vault Passphrase</label>
            <input class="input" type="password" id="ve-cur" required placeholder="Current passphrase" />
          </div>` : ''}
        ${mode !== 'disable' ? `
          <div class="field">
            <label>${mode === 'change' ? 'New' : 'Choose'} Vault Passphrase (min 4 chars)</label>
            <input class="input" type="password" id="ve-new" required minlength="4" placeholder="Strong passphrase recommended" />
            <div class="progress" style="margin-top:4px;"><div id="ve-str-bar" style="width:0%;background:var(--danger);"></div></div>
            <span class="field-hint" id="ve-str-lbl">Passphrase strength</span>
          </div>
          <div class="field">
            <label>Confirm Passphrase</label>
            <input class="input" type="password" id="ve-confirm" required placeholder="Re-enter passphrase" />
          </div>
          <div class="field">
            <label>Optional Hint (stored in plaintext — don't put password here)</label>
            <input class="input" id="ve-hint" placeholder="e.g., First office street + year" value="${U().esc(S().get().settings.vaultHint || '')}" />
          </div>` : `<p style="margin:0;font-size:12.5px;color:var(--warn);">Disabling encryption will revert your Secret Vault back to PIN-only protection and store records as readable JSON in browser storage.</p>`}
        <div id="ve-err" style="color:var(--danger);font-size:12.5px;min-height:16px;"></div>
      </form>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" form="ve-form" class="btn ${mode === 'disable' ? 'btn-danger' : 'btn-primary'}" id="ve-submit">
          ${mode === 'enable' ? 'Encrypt Vault Now' : mode === 'change' ? 'Re-Encrypt Vault' : 'Disable Encryption'}
        </button>
      </div>
    `;
    KV.UI.openModal(html, {
      size: 'narrow',
      onMount: (d) => {
        const newInp = d.querySelector('#ve-new');
        newInp?.addEventListener('input', () => {
          const sc = KV.Crypto.scorePassphrase(newInp.value);
          d.querySelector('#ve-str-bar').style.width = newInp.value ? sc.pct + '%' : '0%';
          d.querySelector('#ve-str-bar').style.background = sc.color;
          d.querySelector('#ve-str-lbl').textContent = newInp.value ? `Strength: ${sc.label}` : 'Passphrase strength';
        });
        d.querySelector('#ve-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const err = d.querySelector('#ve-err');
          const btn = d.querySelector('#ve-submit');
          err.textContent = '';
          btn.disabled = true;
          try {
            if (mode === 'enable') {
              const p1 = d.querySelector('#ve-new').value;
              const p2 = d.querySelector('#ve-confirm').value;
              if (p1 !== p2) throw new Error('Passphrases do not match.');
              await S().enableVaultEncryption(p1, d.querySelector('#ve-hint').value);
              KV.UI.ctx.vaultUnlocked = true;
              U().toast('Secret Vault encrypted with AES-256-GCM!');
            } else if (mode === 'change') {
              const cur = d.querySelector('#ve-cur').value;
              const p1 = d.querySelector('#ve-new').value;
              const p2 = d.querySelector('#ve-confirm').value;
              if (p1 !== p2) throw new Error('New passphrases do not match.');
              await S().changeVaultPassphrase(cur, p1, d.querySelector('#ve-hint').value);
              U().toast('Vault re-encrypted with new passphrase!');
            } else {
              const cur = d.querySelector('#ve-cur').value;
              await S().disableVaultEncryption(cur);
              U().toast('Vault encryption disabled', 'warn');
            }
            KV.UI.closeModal();
            KV.UI.render();
          } catch (ex) {
            err.textContent = ex.message || 'Operation failed';
            btn.disabled = false;
          }
        });
      }
    });
  }

  function openEncryptedBackupModal() {
    const html = `
      <div class="modal-header">
        <h3>🔒 Export AES-256 Encrypted Backup</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="eb-form" class="modal-body">
        <p class="muted" style="margin:0;font-size:12.5px;">Locks the entire backup file (all companies, trips, secret vault &amp; receipts) inside an <strong>AES-256-GCM</strong> envelope so it's safe to store on Google Drive, WhatsApp, or email.</p>
        <div class="field">
          <label>Backup Passphrase</label>
          <input class="input" type="password" id="eb-p1" required minlength="4" placeholder="Enter backup passphrase" />
        </div>
        <div class="field">
          <label>Confirm Passphrase</label>
          <input class="input" type="password" id="eb-p2" required minlength="4" placeholder="Re-enter passphrase" />
        </div>
        <div id="eb-err" style="color:var(--danger);font-size:12.5px;"></div>
      </form>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" form="eb-form" class="btn btn-primary">Encrypt &amp; Download</button>
      </div>
    `;
    KV.UI.openModal(html, {
      size: 'narrow',
      onMount: (d) => {
        d.querySelector('#eb-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const p1 = d.querySelector('#eb-p1').value;
          const p2 = d.querySelector('#eb-p2').value;
          if (p1 !== p2) { d.querySelector('#eb-err').textContent = 'Passphrases do not match.'; return; }
          try {
            const encrypted = await S().exportEncryptedJSON(p1);
            U().downloadFile(`vaultledger_encrypted_${U().todayISO()}.vlbak.json`, encrypted, 'application/json');
            U().toast('Encrypted AES-256 backup downloaded!');
            KV.UI.closeModal();
          } catch (ex) {
            d.querySelector('#eb-err').textContent = ex.message;
          }
        });
      }
    });
  }

  function openDecryptRestoreModal(jsonText) {
    const html = `
      <div class="modal-header">
        <h3>🔓 Restore Encrypted Backup</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="dr-form" class="modal-body">
        <p class="muted" style="margin:0;font-size:12.5px;">This backup is protected with <strong>AES-256-GCM</strong>. Enter its passphrase to decrypt and restore.</p>
        <div class="field">
          <label>Backup Passphrase</label>
          <input class="input" type="password" id="dr-pass" required placeholder="Enter backup passphrase" />
        </div>
        <div id="dr-err" style="color:var(--danger);font-size:12.5px;"></div>
      </form>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" form="dr-form" class="btn btn-primary">Decrypt &amp; Restore</button>
      </div>
    `;
    KV.UI.openModal(html, {
      size: 'narrow',
      onMount: (d) => {
        d.querySelector('#dr-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await S().importEncryptedJSON(jsonText, d.querySelector('#dr-pass').value);
            U().toast('Encrypted backup restored!');
            KV.UI.closeModal();
            KV.UI.render();
          } catch (ex) {
            d.querySelector('#dr-err').textContent = ex.message;
          }
        });
      }
    });
  }

  function openSettingsModal() {
    const s = S().get().settings;
    const encActive = S().isVaultEncrypted();
    const html = `
      <div class="modal-header">
        <h3>⚙️ Security, AES-256 Vault &amp; Backup</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <div class="modal-body">
        <div class="split-box" style="border-color:${encActive ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.35)'};">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
            <strong style="font-size:13px;">🛡️ Secret Vault Encryption</strong>
            <span class="badge ${encActive ? 'badge-brand' : 'badge-warn'}">${encActive ? 'AES-256-GCM Active' : 'PIN Only'}</span>
          </div>
          <p class="field-hint" style="margin:0;">${encActive
            ? 'All secret entities, amounts, notes &amp; receipts are encrypted client-side before saving to browser storage (ciphertext only on disk).'
            : 'Upgrade from simple PIN gating to true client-side AES-256-GCM encryption so localStorage never stores plaintext secret records.'}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${encActive
              ? `<button class="btn btn-xs btn-soft" id="st-chg-enc">Change Passphrase</button>
                 <button class="btn btn-xs btn-danger-soft" id="st-dis-enc">Disable Encryption</button>`
              : `<button class="btn btn-xs btn-primary" id="st-en-enc">Enable AES-256 Encryption</button>`}
          </div>
        </div>

        <div class="split-box">
          <strong style="font-size:13px;">⏱️ App Lock &amp; Auto-Lock Timer</strong>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input type="checkbox" id="st-pin-en" ${s.pinEnabled ? 'checked' : ''} /> Require 4-digit App PIN on launch
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
            <input type="checkbox" id="st-lock-hide" ${s.lockOnHide !== false ? 'checked' : ''} /> Auto-lock immediately when switching tabs / minimizing
          </label>
          <div class="form-grid">
            <div class="field">
              <label>Inactivity Auto-Lock</label>
              <select class="select" id="st-autolock">
                ${[[0, 'Off (Manual lock)'], [1, 'After 1 minute'], [2, 'After 2 minutes'], [5, 'After 5 minutes'], [15, 'After 15 minutes']].map(([val, lbl]) =>
                  `<option value="${val}" ${Number(s.autoLockMinutes ?? 2) === val ? 'selected' : ''}>${lbl}</option>`
                ).join('')}
              </select>
            </div>
            <div class="field">
              <label>New App PIN (4 digits)</label>
              <input class="input mono" id="st-app-pin" maxlength="4" inputmode="numeric" placeholder="Default: 1234" />
            </div>
            <div class="field span-2">
              <label>New Secret Vault PIN (4 digits — used if AES-256 is off)</label>
              <input class="input mono" id="st-vault-pin" maxlength="4" inputmode="numeric" placeholder="Default: 9999" />
            </div>
          </div>
          <button class="btn btn-sm btn-primary" id="st-save-pins" style="align-self:flex-start;">Save Security Settings</button>
        </div>

        <div class="split-box">
          <strong style="font-size:13px;">Backup &amp; Restore Data</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" id="st-export-enc">🔒 Encrypted Backup</button>
            <button class="btn btn-sm btn-soft" id="st-export-json">Plain JSON</button>
            <label class="btn btn-sm btn-outline" style="cursor:pointer;">
              Restore File
              <input type="file" accept=".json" id="st-import-json" class="hidden" />
            </label>
          </div>
          <p class="field-hint" style="margin:0;">Encrypted backups can be safely saved on Google Drive or email. Restore auto-detects encrypted files.</p>
        </div>

        <div class="split-box" style="border-color:rgba(244,63,94,0.3);">
          <strong style="font-size:13px;color:var(--danger);">Danger Zone</strong>
          <button class="btn btn-sm btn-danger-soft" id="st-reset-demo" style="align-self:flex-start;">Reset to Demo Data (3 Partners × 5 Companies)</button>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" data-close-modal>Close</button>
      </div>
    `;

    KV.UI.openModal(html, {
      onMount: (d) => {
        d.querySelector('#st-en-enc')?.addEventListener('click', () => openVaultEncryptModal('enable'));
        d.querySelector('#st-chg-enc')?.addEventListener('click', () => openVaultEncryptModal('change'));
        d.querySelector('#st-dis-enc')?.addEventListener('click', () => openVaultEncryptModal('disable'));
        d.querySelector('#st-export-enc')?.addEventListener('click', () => openEncryptedBackupModal());

        d.querySelector('#st-save-pins').addEventListener('click', async () => {
          const upd = {
            pinEnabled: d.querySelector('#st-pin-en').checked,
            lockOnHide: d.querySelector('#st-lock-hide').checked,
            autoLockMinutes: Number(d.querySelector('#st-autolock').value || 0)
          };
          const ap = d.querySelector('#st-app-pin').value.trim();
          const vp = d.querySelector('#st-vault-pin').value.trim();
          if (ap) {
            if (!/^\d{4}$/.test(ap)) { U().toast('App PIN must be exactly 4 digits', 'error'); return; }
            upd.appPinHash = await U().hashPin(ap);
          }
          if (vp) {
            if (!/^\d{4}$/.test(vp)) { U().toast('Vault PIN must be exactly 4 digits', 'error'); return; }
            upd.vaultPinHash = await U().hashPin(vp);
          }
          S().updateSettings(upd);
          KV.UI.resetIdleTimer();
          U().toast('Security & auto-lock settings saved!');
        });
        d.querySelector('#st-export-json').addEventListener('click', () => {
          U().downloadFile(`vaultledger_backup_${U().todayISO()}.json`, S().exportJSON(), 'application/json');
          U().toast('Plain JSON backup downloaded');
        });
        d.querySelector('#st-import-json').addEventListener('change', (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              S().importJSON(reader.result);
              U().toast('Backup restored!');
              KV.UI.closeModal();
              KV.UI.render();
            } catch (err) {
              if (err.message === 'ENCRYPTED_BACKUP') openDecryptRestoreModal(reader.result);
              else U().toast(err.message, 'error');
            }
          };
          reader.readAsText(file);
        });
        d.querySelector('#st-reset-demo').addEventListener('click', () => {
          if (confirm('Reset all local data back to the 3-partner, 5-company demo dataset?')) {
            S().resetDemo();
            KV.UI.ctx.vaultUnlocked = false;
            U().toast('Demo data restored');
            KV.UI.closeModal();
            KV.UI.render();
          }
        });
      }
    });
  }

  // =========================================================================
  // 6. BITWARDEN-STYLE ENCRYPTED CREDIT CARD MODAL
  // =========================================================================
  function openCardModal(cardId = null) {
    const state = S().get();
    const C = KV.Cards;
    const editing = cardId ? S().getCards().find((c) => c.id === cardId) : null;
    const companies = state.entities.filter((e) => !e.isArchived && e.type === 'company');

    const html = `
      <div class="modal-header">
        <h3>${editing ? 'Edit Encrypted Card' : 'Add Card to Encrypted Vault'}</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="crd-form" class="modal-body">
        ${!S().isVaultEncrypted() ? `<div class="badge badge-warn" style="align-self:stretch;justify-content:space-between;padding:8px 10px;border-radius:10px;white-space:normal;">
          <span>⚠ Enable AES-256-GCM encryption first so this card is never stored in plaintext.</span>
          <button type="button" class="btn btn-xs btn-primary" id="crd-enc-now">Encrypt Now</button>
        </div>` : `<div class="badge badge-brand" style="align-self:flex-start;">🛡️ Protected by AES-256-GCM</div>`}

        <div class="form-grid">
          <div class="field span-2">
            <label>Card Nickname</label>
            <input class="input" id="cf-nick" required placeholder="e.g., Apex Corporate Visa, Personal Travel Card" value="${U().esc(editing?.nickname || '')}" />
          </div>
          <div class="field span-2">
            <label>Card Number <span id="cf-brand-badge" class="badge badge-muted" style="margin-left:6px;">${editing ? U().esc(C.BRANDS[editing.brand]?.label || 'Card') : 'Auto-detect'}</span></label>
            <div style="display:flex;gap:6px;">
              <input class="input mono" id="cf-number" required inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 0000" value="${editing ? U().esc(C.formatNumber(editing.number)) : ''}" />
            </div>
            <span class="field-hint" id="cf-luhn-hint">Enter card digits — brand &amp; Luhn checksum auto-validate</span>
          </div>
          <div class="field span-2">
            <label>Cardholder Name</label>
            <input class="input" id="cf-holder" required placeholder="Name as printed on card" value="${U().esc(editing?.holderName || '')}" />
          </div>
          <div class="field">
            <label>Expiry (MM/YY)</label>
            <input class="input mono" id="cf-expiry" required maxlength="5" inputmode="numeric" placeholder="08/29" value="${U().esc(editing?.expiry || '')}" />
          </div>
          <div class="field">
            <label>CVV / Security Code</label>
            <div style="display:flex;gap:5px;">
              <input class="input mono" type="password" id="cf-cvv" maxlength="4" inputmode="numeric" autocomplete="new-password" placeholder="•••" value="${U().esc(editing?.cvv || '')}" />
              <button type="button" class="icon-btn" id="cf-toggle-cvv" title="Show/Hide CVV">👁</button>
            </div>
          </div>
          <div class="field">
            <label>Card PIN (optional)</label>
            <div style="display:flex;gap:5px;">
              <input class="input mono" type="password" id="cf-pin" maxlength="6" inputmode="numeric" autocomplete="new-password" placeholder="••••" value="${U().esc(editing?.pin || '')}" />
              <button type="button" class="icon-btn" id="cf-toggle-pin" title="Show/Hide PIN">👁</button>
            </div>
          </div>
          <div class="field">
            <label>Issuing Bank</label>
            <input class="input" id="cf-bank" placeholder="e.g., Chase, HDFC, Amex, Citi" value="${U().esc(editing?.bank || '')}" />
          </div>
          <div class="field">
            <label>Card Type</label>
            <select class="select" id="cf-type">
              <option value="credit" ${(editing?.cardType || 'credit') === 'credit' ? 'selected' : ''}>Credit Card</option>
              <option value="debit" ${editing?.cardType === 'debit' ? 'selected' : ''}>Debit Card</option>
              <option value="virtual" ${editing?.cardType === 'virtual' ? 'selected' : ''}>Virtual Card</option>
            </select>
          </div>
          <div class="field">
            <label>Scope</label>
            <select class="select" id="cf-scope">
              <option value="business" ${(editing?.scope || 'business') === 'business' ? 'selected' : ''}>🏢 Business</option>
              <option value="personal" ${editing?.scope === 'personal' ? 'selected' : ''}>👤 Personal</option>
            </select>
          </div>
          <div class="field">
            <label>Linked Entity (optional)</label>
            <select class="select" id="cf-entity">
              <option value="">None / General</option>
              ${companies.map((e) => `<option value="${U().esc(e.id)}" ${editing?.entityId === e.id ? 'selected' : ''}>${U().esc(e.icon)} ${U().esc(e.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Credit Limit (optional)</label>
            <input class="input num" type="number" step="1" min="0" id="cf-limit" placeholder="e.g., 250000" value="${editing?.creditLimitPaise ? editing.creditLimitPaise / 100 : ''}" />
          </div>
          <div class="field">
            <label>Billing Cycle Day (1–31)</label>
            <input class="input num" type="number" min="1" max="31" id="cf-billday" placeholder="e.g., 15" value="${editing?.billingDay || ''}" />
          </div>
          <div class="field">
            <label>Network Override</label>
            <select class="select" id="cf-brand">
              <option value="auto">Auto-detect</option>
              ${Object.entries(C.BRANDS).map(([k, v]) => `<option value="${k}" ${editing?.brand === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>
          <div class="field span-2">
            <label>Billing Address / ZIP (optional)</label>
            <input class="input" id="cf-addr" placeholder="Street, City, Postal Code" value="${U().esc(editing?.billingAddress || '')}" />
          </div>
          <div class="field span-2">
            <label>Encrypted Notes</label>
            <textarea class="textarea" id="cf-notes" placeholder="Customer care number, rewards tier, autopay details...">${U().esc(editing?.notes || '')}</textarea>
          </div>
        </div>
      </form>
      <div class="modal-footer" style="justify-content:space-between;">
        <div>${editing ? `<button type="button" class="btn btn-sm btn-danger-soft" id="cf-delete">Delete Card</button>` : ''}</div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" form="crd-form" class="btn btn-primary">${editing ? 'Save Card' : 'Save Encrypted Card'}</button>
        </div>
      </div>
    `;

    KV.UI.openModal(html, {
      size: 'wide',
      onMount: (d) => {
        const numInp = d.querySelector('#cf-number');
        const expInp = d.querySelector('#cf-expiry');
        const brandBadge = d.querySelector('#cf-brand-badge');
        const luhnHint = d.querySelector('#cf-luhn-hint');

        const updateCardMeta = () => {
          const digits = C.digitsOnly(numInp.value);
          const brand = C.detectBrand(digits);
          brandBadge.textContent = digits.length ? (C.BRANDS[brand]?.label || 'Card') : 'Auto-detect';
          if (digits.length >= 13) {
            const ok = C.luhnCheck(digits);
            luhnHint.textContent = ok ? '✓ Valid card number checksum (Luhn passed)' : '⚠ Checksum warning — double-check digits (still saveable)';
            luhnHint.style.color = ok ? 'var(--brand)' : 'var(--warn)';
          } else {
            luhnHint.textContent = 'Enter card digits — brand & Luhn checksum auto-validate';
            luhnHint.style.color = '';
          }
        };
        numInp.addEventListener('input', () => {
          numInp.value = C.formatNumber(numInp.value);
          updateCardMeta();
        });
        expInp.addEventListener('input', () => { expInp.value = C.formatExpiry(expInp.value); });
        updateCardMeta();

        d.querySelector('#cf-toggle-cvv').addEventListener('click', () => {
          const inp = d.querySelector('#cf-cvv');
          inp.type = inp.type === 'password' ? 'text' : 'password';
        });
        d.querySelector('#cf-toggle-pin').addEventListener('click', () => {
          const inp = d.querySelector('#cf-pin');
          inp.type = inp.type === 'password' ? 'text' : 'password';
        });
        d.querySelector('#crd-enc-now')?.addEventListener('click', () => openVaultEncryptModal('enable'));
        d.querySelector('#cf-delete')?.addEventListener('click', () => {
          if (confirm(`Permanently delete "${editing.nickname}" from your vault?`)) {
            S().deleteCard(editing.id);
            U().toast('Card deleted');
            KV.UI.closeModal();
            KV.UI.render();
          }
        });
        d.querySelector('#crd-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const digits = C.digitsOnly(numInp.value);
          if (digits.length < 12) { U().toast('Enter a valid card number (at least 12 digits)', 'error'); return; }
          S().saveCard({
            id: editing?.id,
            nickname: d.querySelector('#cf-nick').value,
            number: digits,
            holderName: d.querySelector('#cf-holder').value,
            expiry: d.querySelector('#cf-expiry').value,
            cvv: d.querySelector('#cf-cvv').value,
            pin: d.querySelector('#cf-pin').value,
            bank: d.querySelector('#cf-bank').value,
            cardType: d.querySelector('#cf-type').value,
            scope: d.querySelector('#cf-scope').value,
            entityId: d.querySelector('#cf-entity').value,
            creditLimit: d.querySelector('#cf-limit').value || 0,
            billingDay: d.querySelector('#cf-billday').value || null,
            brand: d.querySelector('#cf-brand').value,
            billingAddress: d.querySelector('#cf-addr').value,
            notes: d.querySelector('#cf-notes').value
          });
          KV.UI.ctx.vaultTab = 'cards';
          U().toast(S().isVaultEncrypted() ? 'Card saved & encrypted with AES-256-GCM!' : 'Card saved (enable AES-256 encryption for full safety)');
          KV.UI.closeModal();
          KV.UI.render();
        });
      }
    });
  }

  // =========================================================================
  // 7. ENCRYPTED LOGIN & BANK ACCOUNT MODAL (WITH PASSWORD GENERATOR)
  // =========================================================================
  function openCredentialModal(credId = null, defaultKind = 'login') {
    const state = S().get();
    const editing = credId ? S().getCredentials().find((c) => c.id === credId) : null;
    let kind = editing?.kind || defaultKind;
    const companies = state.entities.filter((e) => !e.isArchived && e.type === 'company');

    const html = `
      <div class="modal-header">
        <h3>${editing ? 'Edit Encrypted Entry' : (kind === 'bank' ? 'Add Encrypted Bank Account' : 'Add Encrypted Login')}</h3>
        <button class="icon-btn" data-close-modal>&times;</button>
      </div>
      <form id="cred-form" class="modal-body">
        ${!S().isVaultEncrypted() ? `<div class="badge badge-warn" style="align-self:stretch;justify-content:space-between;padding:8px 10px;border-radius:10px;white-space:normal;">
          <span>⚠ Enable AES-256-GCM encryption first so secrets are never stored in plaintext.</span>
          <button type="button" class="btn btn-xs btn-primary" id="cred-enc-now">Encrypt Now</button>
        </div>` : `<div class="badge badge-brand" style="align-self:flex-start;">🛡️ Protected by AES-256-GCM</div>`}

        <div class="seg" style="align-self:flex-start;">
          <button type="button" data-mkind="login" class="${kind === 'login' ? 'active' : ''}">🔑 Login / Password</button>
          <button type="button" data-mkind="bank" class="${kind === 'bank' ? 'active' : ''}">🏦 Bank Account</button>
        </div>

        <div class="form-grid">
          <div class="field span-2">
            <label>Title / Label</label>
            <input class="input" id="crf-title" required placeholder="e.g., AWS Console, Apex Checking Account" value="${U().esc(editing?.title || '')}" />
          </div>
          <div id="crf-kind-fields" class="span-2 form-grid"></div>
          <div class="field span-2">
            <label>Password / NetBanking Password</label>
            <div style="display:flex;gap:5px;">
              <input class="input mono" type="password" id="crf-pass" autocomplete="new-password" placeholder="••••••••••••" value="${U().esc(editing?.password || '')}" />
              <button type="button" class="icon-btn" id="crf-toggle-pass" title="Show/Hide Password">👁</button>
              <button type="button" class="btn btn-sm btn-soft" id="crf-gen-pass" title="Generate strong password">⚡ Generate</button>
            </div>
            <div class="progress" style="margin-top:4px;"><div id="crf-str-bar" style="width:0%;background:var(--danger);"></div></div>
            <span class="field-hint" id="crf-str-lbl">Password strength</span>
          </div>
          <div class="field">
            <label>Transaction / Login PIN (optional)</label>
            <input class="input mono" type="password" id="crf-pin" autocomplete="new-password" placeholder="••••" value="${U().esc(editing?.pin || '')}" />
          </div>
          <div class="field">
            <label>Linked Entity (optional)</label>
            <select class="select" id="crf-entity">
              <option value="">None / General</option>
              ${companies.map((e) => `<option value="${U().esc(e.id)}" ${editing?.entityId === e.id ? 'selected' : ''}>${U().esc(e.icon)} ${U().esc(e.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field span-2">
            <label>2FA / Recovery Codes / Notes (encrypted)</label>
            <textarea class="textarea" id="crf-notes" placeholder="Backup codes, branch phone, security Qs...">${U().esc(editing?.notes || '')}</textarea>
          </div>
        </div>
      </form>
      <div class="modal-footer" style="justify-content:space-between;">
        <div>${editing ? `<button type="button" class="btn btn-sm btn-danger-soft" id="crf-delete">Delete</button>` : ''}</div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" form="cred-form" class="btn btn-primary">${editing ? 'Save Changes' : 'Save Encrypted'}</button>
        </div>
      </div>
    `;

    KV.UI.openModal(html, {
      size: 'wide',
      onMount: (d) => {
        const dyn = d.querySelector('#crf-kind-fields');
        const passInp = d.querySelector('#crf-pass');

        function renderKindFields() {
          if (kind === 'bank') {
            dyn.innerHTML = `
              <div class="field"><label>Bank Name</label><input class="input" id="crf-bank" placeholder="e.g., First National Bank" value="${U().esc(editing?.bankName || '')}" /></div>
              <div class="field"><label>Account Holder</label><input class="input" id="crf-holder" placeholder="Company or personal name" value="${U().esc(editing?.accountHolder || '')}" /></div>
              <div class="field"><label>Account Number</label><input class="input mono" id="crf-acct" placeholder="Account number" value="${U().esc(editing?.accountNumber || '')}" /></div>
              <div class="field"><label>IFSC / Routing / SWIFT</label><input class="input mono" id="crf-routing" placeholder="Routing or IFSC code" value="${U().esc(editing?.routingCode || '')}" /></div>
              <div class="field"><label>UPI ID (optional)</label><input class="input mono" id="crf-upi" placeholder="name@bank" value="${U().esc(editing?.upiId || '')}" /></div>
              <div class="field"><label>NetBanking Username</label><input class="input mono" id="crf-user" placeholder="Customer ID / Username" value="${U().esc(editing?.username || '')}" /></div>
            `;
          } else {
            dyn.innerHTML = `
              <div class="field"><label>Website / App URL</label><input class="input" id="crf-url" placeholder="https://console.aws.amazon.com" value="${U().esc(editing?.url || '')}" /></div>
              <div class="field"><label>Username / Email</label><input class="input mono" id="crf-user" placeholder="alex@company.com" value="${U().esc(editing?.username || '')}" /></div>
            `;
          }
        }
        function updateStrength() {
          const val = passInp.value;
          const sc = KV.Crypto.scorePassphrase(val);
          d.querySelector('#crf-str-bar').style.width = val ? sc.pct + '%' : '0%';
          d.querySelector('#crf-str-bar').style.background = sc.color;
          d.querySelector('#crf-str-lbl').textContent = val ? `Strength: ${sc.label} (${val.length} chars)` : 'Password strength';
        }
        renderKindFields();
        updateStrength();

        d.querySelectorAll('[data-mkind]').forEach((b) => {
          b.addEventListener('click', () => {
            kind = b.dataset.mkind;
            d.querySelectorAll('[data-mkind]').forEach((x) => x.classList.toggle('active', x.dataset.mkind === kind));
            renderKindFields();
          });
        });
        passInp.addEventListener('input', updateStrength);
        d.querySelector('#crf-toggle-pass').addEventListener('click', () => {
          passInp.type = passInp.type === 'password' ? 'text' : 'password';
        });
        d.querySelector('#crf-gen-pass').addEventListener('click', () => {
          const pw = KV.Secrets.generatePassword({ length: 20, upper: true, lower: true, digits: true, symbols: true });
          passInp.value = pw;
          passInp.type = 'text';
          updateStrength();
          U().toast('Generated strong 20-char password');
        });
        d.querySelector('#cred-enc-now')?.addEventListener('click', () => openVaultEncryptModal('enable'));
        d.querySelector('#crf-delete')?.addEventListener('click', () => {
          if (confirm(`Permanently delete "${editing.title}" from your vault?`)) {
            S().deleteCredential(editing.id);
            U().toast('Entry deleted');
            KV.UI.closeModal();
            KV.UI.render();
          }
        });
        d.querySelector('#cred-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = d.querySelector('#crf-title').value.trim();
          if (!title) return;
          S().saveCredential({
            id: editing?.id,
            kind,
            title,
            url: d.querySelector('#crf-url')?.value || '',
            username: d.querySelector('#crf-user')?.value || '',
            password: passInp.value,
            pin: d.querySelector('#crf-pin').value,
            bankName: d.querySelector('#crf-bank')?.value || '',
            accountHolder: d.querySelector('#crf-holder')?.value || '',
            accountNumber: d.querySelector('#crf-acct')?.value || '',
            routingCode: d.querySelector('#crf-routing')?.value || '',
            upiId: d.querySelector('#crf-upi')?.value || '',
            entityId: d.querySelector('#crf-entity').value,
            notes: d.querySelector('#crf-notes').value
          });
          KV.UI.ctx.vaultTab = 'creds';
          U().toast(S().isVaultEncrypted() ? 'Saved & encrypted with AES-256-GCM!' : 'Saved (enable AES-256 encryption for full safety)');
          KV.UI.closeModal();
          KV.UI.render();
        });
      }
    });
  }

  return {
    openTxModal, openTxDetailModal, openEntityModal, openAddMemberModal,
    openSettingsModal, openVaultUnlockModal, openVaultEncryptModal, openEncryptedBackupModal,
    openCardModal, openCredentialModal
  };
})();
