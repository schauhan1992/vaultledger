window.KV = window.KV || {};

KV.Splits = (() => {
  // Distribute integer paise evenly so sum ALWAYS equals totalPaise
  function distributeEqual(totalPaise, userIds) {
    const n = userIds.length;
    if (n === 0) return [];
    const base = Math.floor(totalPaise / n);
    let rem = totalPaise - base * n;
    return userIds.map((userId) => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem--;
      return { userId, paise: base + extra };
    });
  }

  // Compute exact paise split array from any Splitwise mode
  function computeSplits(mode, totalPaise, participants, items = []) {
    if (!participants || participants.length === 0) return [];
    const active = participants.filter((p) => p.included !== false);
    if (active.length === 0) return [];

    if (mode === 'equal') {
      return distributeEqual(totalPaise, active.map((p) => p.userId));
    }

    if (mode === 'exact') {
      return active.map((p) => ({
        userId: p.userId,
        paise: KV.Utils.toPaise(p.value || 0),
        meta: Number(p.value || 0)
      }));
    }

    if (mode === 'percent') {
      const raw = active.map((p) => {
        const pct = Number(p.value || 0);
        const exact = (totalPaise * pct) / 100;
        return { userId: p.userId, floor: Math.floor(exact), frac: exact - Math.floor(exact), pct };
      });
      const sumPct = raw.reduce((s, r) => s + r.pct, 0);
      let rem = Math.abs(sumPct - 100) < 0.01 ? totalPaise - raw.reduce((s, r) => s + r.floor, 0) : 0;
      raw.sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < raw.length && rem > 0; i++) {
        raw[i].floor += 1;
        rem--;
      }
      return active.map((p) => {
        const hit = raw.find((r) => r.userId === p.userId);
        return { userId: p.userId, paise: hit.floor, meta: hit.pct };
      });
    }

    if (mode === 'shares') {
      const totalShares = active.reduce((s, p) => s + Math.max(0, Number(p.value || 0)), 0);
      if (totalShares <= 0) return active.map((p) => ({ userId: p.userId, paise: 0, meta: 0 }));
      const raw = active.map((p) => {
        const sh = Math.max(0, Number(p.value || 0));
        const exact = (totalPaise * sh) / totalShares;
        return { userId: p.userId, floor: Math.floor(exact), frac: exact - Math.floor(exact), sh };
      });
      let rem = totalPaise - raw.reduce((s, r) => s + r.floor, 0);
      raw.sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < raw.length && rem > 0; i++) {
        raw[i].floor += 1;
        rem--;
      }
      return active.map((p) => {
        const hit = raw.find((r) => r.userId === p.userId);
        return { userId: p.userId, paise: hit.floor, meta: hit.sh };
      });
    }

    if (mode === 'adjustment') {
      const totalAdj = active.reduce((s, p) => s + KV.Utils.toPaise(p.value || 0), 0);
      const remaining = totalPaise - totalAdj;
      const baseEq = distributeEqual(remaining, active.map((p) => p.userId));
      return active.map((p) => {
        const eq = baseEq.find((b) => b.userId === p.userId)?.paise || 0;
        const adj = KV.Utils.toPaise(p.value || 0);
        return { userId: p.userId, paise: Math.max(0, eq + adj), meta: Number(p.value || 0) };
      });
    }

    if (mode === 'itemized') {
      const map = new Map();
      participants.forEach((p) => map.set(p.userId, 0));
      (items || []).forEach((it) => {
        const paise = Number(it.paise || KV.Utils.toPaise(it.amount || 0));
        const uids = (it.userIds || []).filter((id) => map.has(id));
        if (paise > 0 && uids.length > 0) {
          distributeEqual(paise, uids).forEach((s) => {
            map.set(s.userId, (map.get(s.userId) || 0) + s.paise);
          });
        }
      });
      return Array.from(map.entries())
        .filter(([, p]) => p > 0)
        .map(([userId, paise]) => ({ userId, paise }));
    }

    return distributeEqual(totalPaise, active.map((p) => p.userId));
  }

  // How a single transaction affects each user's ledger balance (+ means owed to user, - means user owes)
  function txDeltas(tx) {
    const deltas = {};
    if (!tx || tx.isDeleted) return deltas;
    const add = (uid, amt) => {
      if (!uid || !amt) return;
      deltas[uid] = (deltas[uid] || 0) + amt;
    };

    if (tx.type === 'income' || tx.type === 'capital_in') {
      // Entity-level inflow, does not create partner debt between people
      return deltas;
    }

    // For expense, cash_transfer, repayment, drawing, inter_entity:
    // Payers get +amount, split recipients get -share
    const payers = (tx.payers && tx.payers.length > 0)
      ? tx.payers
      : (tx.fromUserId ? [{ userId: tx.fromUserId, paise: tx.amountPaise }] : []);
    const splits = (tx.splits && tx.splits.length > 0)
      ? tx.splits
      : (tx.toUserId ? [{ userId: tx.toUserId, paise: tx.amountPaise }] : []);

    // Guard: inter_entity mirror entries should not double-count in cross-entity rollups
    payers.forEach((p) => add(p.userId, p.paise));
    splits.forEach((s) => add(s.userId, -s.paise));
    return deltas;
  }

  // Compute net balances per user for an array of transactions
  function computeNetBalances(transactions, opts = {}) {
    const balances = {};
    const skipInterEntity = !!opts.skipInterEntityMirror;
    transactions.forEach((tx) => {
      if (tx.isDeleted) return;
      // In cross-entity rollups, inter-entity transfers between scoped entities net to zero (both legs cancel out)
      if (skipInterEntity && tx.type === 'inter_entity' && tx.linkedEntityId) return;
      const d = txDeltas(tx);
      Object.entries(d).forEach(([uid, amt]) => {
        balances[uid] = (balances[uid] || 0) + amt;
      });
    });
    return balances;
  }

  // Compute exact pairwise debts (unsimplified): who owes whom from raw transactions
  function computePairwiseDebts(transactions, opts = {}) {
    const skipInterEntity = !!opts.skipInterEntityMirror;
    // pair[from][to] = paise (from owes to)
    const netPair = {};
    const key = (a, b) => (a < b ? `${a}::${b}` : `${b}::${a}`);

    transactions.forEach((tx) => {
      if (tx.isDeleted) return;
      if (skipInterEntity && tx.type === 'inter_entity' && tx.linkedEntityId) return;
      if (tx.type === 'income' || tx.type === 'capital_in') return;

      const d = txDeltas(tx);
      const pos = Object.entries(d).filter(([, v]) => v > 0).map(([u, v]) => ({ u, v }));
      const neg = Object.entries(d).filter(([, v]) => v < 0).map(([u, v]) => ({ u, v: -v }));
      let i = 0, j = 0;
      while (i < neg.length && j < pos.length) {
        const amt = Math.min(neg[i].v, pos[j].v);
        if (amt > 0) {
          const from = neg[i].u;
          const to = pos[j].u;
          const k = key(from, to);
          const sign = from < to ? 1 : -1;
          netPair[k] = (netPair[k] || 0) + amt * sign;
        }
        neg[i].v -= amt;
        pos[j].v -= amt;
        if (neg[i].v === 0) i++;
        if (pos[j].v === 0) j++;
      }
    });

    const edges = [];
    Object.entries(netPair).forEach(([k, val]) => {
      if (Math.abs(val) < 1) return;
      const [a, b] = k.split('::');
      if (val > 0) edges.push({ from: a, to: b, paise: val });
      else edges.push({ from: b, to: a, paise: -val });
    });
    return edges.sort((a, b) => b.paise - a.paise);
  }

  // Greedy minimum-cash-flow Simplify Debts algorithm
  function simplifyDebts(balances) {
    const debtors = [];
    const creditors = [];
    Object.entries(balances).forEach(([userId, val]) => {
      if (val < -1) debtors.push({ userId, paise: -val });
      else if (val > 1) creditors.push({ userId, paise: val });
    });
    debtors.sort((a, b) => b.paise - a.paise);
    creditors.sort((a, b) => b.paise - a.paise);

    const edges = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const amt = Math.min(debtors[i].paise, creditors[j].paise);
      if (amt > 0) {
        edges.push({ from: debtors[i].userId, to: creditors[j].userId, paise: amt });
      }
      debtors[i].paise -= amt;
      creditors[j].paise -= amt;
      if (debtors[i].paise === 0) i++;
      if (creditors[j].paise === 0) j++;
    }
    return edges;
  }

  // Cash-in-Hand / Wallet movement per user across selected transactions
  function computeCashWallets(transactions) {
    const wallets = {}; // userId -> { cashNet, bankNet, upiNet, cardNet, cashHeld }
    const ensure = (uid) => {
      if (!wallets[uid]) wallets[uid] = { cash: 0, bank: 0, upi: 0, card: 0, petty_cash: 0, paidTotal: 0, receivedTotal: 0 };
      return wallets[uid];
    };

    transactions.forEach((tx) => {
      if (tx.isDeleted) return;
      if (tx.type === 'inter_entity' && (tx.isMirror || (tx.linkedTxId && tx.id.endsWith('b')))) return;
      const mode = tx.mode || 'cash';
      if (tx.type === 'cash_transfer' || tx.type === 'repayment' || tx.type === 'drawing') {
        if (tx.fromUserId) {
          ensure(tx.fromUserId)[mode] -= tx.amountPaise;
          ensure(tx.fromUserId).paidTotal += tx.amountPaise;
        }
        if (tx.toUserId) {
          ensure(tx.toUserId)[mode] += tx.amountPaise;
          ensure(tx.toUserId).receivedTotal += tx.amountPaise;
        }
      } else if (tx.type === 'expense') {
        (tx.payers || []).forEach((p) => {
          ensure(p.userId)[mode] -= p.paise;
          ensure(p.userId).paidTotal += p.paise;
        });
      } else if (tx.type === 'income' || tx.type === 'capital_in') {
        (tx.payers || []).forEach((p) => {
          ensure(p.userId)[mode] += p.paise;
          ensure(p.userId).receivedTotal += p.paise;
        });
      }
    });
    return wallets;
  }

  function entitySummary(entityId, allTransactions) {
    const txs = allTransactions.filter((t) => t.entityId === entityId && !t.isDeleted);
    let totalSpend = 0;
    let totalIncome = 0;
    let totalCapital = 0;
    let pendingCount = 0;
    const catTotals = {};

    txs.forEach((tx) => {
      if (tx.status === 'pending') pendingCount++;
      if (tx.type === 'expense') {
        totalSpend += tx.amountPaise;
        catTotals[tx.category || 'General'] = (catTotals[tx.category || 'General'] || 0) + tx.amountPaise;
      } else if (tx.type === 'income') {
        totalIncome += tx.amountPaise;
      } else if (tx.type === 'capital_in') {
        totalCapital += tx.amountPaise;
      }
    });

    const balances = computeNetBalances(txs);
    return { txs, totalSpend, totalIncome, totalCapital, pendingCount, catTotals, balances };
  }

  return {
    distributeEqual, computeSplits, txDeltas,
    computeNetBalances, computePairwiseDebts, simplifyDebts,
    computeCashWallets, entitySummary
  };
})();
