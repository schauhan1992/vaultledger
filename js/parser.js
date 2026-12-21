window.KV = window.KV || {};

KV.Parser = (() => {
  // Natural language quick-add parser
  // Examples:
  //   "gave 50k cash to Daniel from Apex"
  //   "1800 dinner equal Alex Daniel Ryan Coastal"
  //   "ryan repaid 15000 upi to alex"
  //   "paid 2400 fuel for GreenLeaf card"
  function parse(text, state) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();

    // 1. Amount (supports 50k, 1.5l, 12,500, ₹4500)
    let amountPaise = 0;
    const amtMatch = lower.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:[.,]\d+)?)\s*(k|l|lac|lakh|cr)?\b/i);
    if (amtMatch) {
      let num = parseFloat(amtMatch[1].replace(/,/g, ''));
      const mult = (amtMatch[2] || '').toLowerCase();
      if (mult === 'k') num *= 1000;
      else if (mult === 'l' || mult === 'lac' || mult === 'lakh') num *= 100000;
      else if (mult === 'cr') num *= 10000000;
      amountPaise = Math.round(num * 100);
    }

    // 2. Transaction Type
    let type = 'expense';
    if (/\b(repaid|returned|settled|settle|paid back)\b/.test(lower)) type = 'repayment';
    else if (/\b(gave|given|advance|loan|cash transfer|transfer to)\b/.test(lower)) type = 'cash_transfer';
    else if (/\b(received|income|revenue|retainer|payment in)\b/.test(lower)) type = 'income';
    else if (/\b(capital|invested|put in)\b/.test(lower)) type = 'capital_in';
    else if (/\b(drawing|withdrew|personal draw)\b/.test(lower)) type = 'drawing';

    // 3. Mode
    let mode = 'cash';
    if (/\b(upi|instant pay|online pay|wallet)\b/.test(lower)) mode = 'upi';
    else if (/\b(bank|neft|rtgs|imps|account|cheque|wire|online)\b/.test(lower)) mode = 'bank';
    else if (/\b(card|credit|debit|visa|master)\b/.test(lower)) mode = 'card';
    else if (/\b(petty)\b/.test(lower)) mode = 'petty_cash';
    else if (/\b(cash)\b/.test(lower)) mode = 'cash';

    // 4. Entity matching
    let entity = null;
    for (const e of state.entities) {
      if (e.isSecret && !KV.UI?.vaultUnlocked) continue;
      const tokens = e.name.toLowerCase().split(/\s+/);
      if (lower.includes(e.name.toLowerCase()) || (tokens[0] && tokens[0].length >= 3 && lower.includes(tokens[0]))) {
        entity = e;
        break;
      }
    }
    if (!entity) entity = state.entities.find((e) => !e.isSecret && !e.isArchived) || state.entities[0];

    // 5. People matching
    const matchedUsers = [];
    for (const m of state.members) {
      const first = m.name.toLowerCase().split(/\s+/)[0];
      if (new RegExp(`\\b${first}\\b`, 'i').test(lower)) {
        matchedUsers.push(m);
      }
    }

    let fromUserId = state.activeUserId;
    let toUserId = null;
    const toMatch = lower.match(/\bto\s+([a-z]+)/);
    if (toMatch) {
      const target = state.members.find((m) => m.name.toLowerCase().startsWith(toMatch[1]));
      if (target) toUserId = target.id;
    }
    if (!toUserId && (type === 'cash_transfer' || type === 'repayment' || type === 'drawing')) {
      const other = matchedUsers.find((u) => u.id !== fromUserId);
      if (other) toUserId = other.id;
    }

    // 6. Category guess
    let category = 'General';
    if (/\b(lunch|dinner|food|chai|tea|coffee|meal|restaurant|pizza)\b/.test(lower)) category = 'Food & Dining';
    else if (/\b(petrol|diesel|fuel|flight|cab|uber|taxi|toll|scooter|travel)\b/.test(lower)) category = 'Travel & Fuel';
    else if (/\b(hotel|villa|stay|room|resort)\b/.test(lower)) category = 'Hotel & Stay';
    else if (/\b(rent|warehouse|office)\b/.test(lower)) category = 'Office Rent';
    else if (/\b(salary|wage|staff|labour|helper)\b/.test(lower)) category = 'Salary & Staff';
    else if (/\b(ad|ads|meta|google|marketing)\b/.test(lower)) category = 'Marketing';
    else if (type === 'cash_transfer') category = 'Loan / Advance';
    else if (type === 'repayment') category = 'Settlement';

    // 7. Split mode
    const splitMode = /\b(equal|equally|divide|split)\b/.test(lower) ? 'equal' : 'equal';

    // Clean title
    let title = raw.charAt(0).toUpperCase() + raw.slice(1);
    if (title.length > 60) title = title.slice(0, 57) + '...';

    return {
      title,
      amountPaise,
      type,
      mode,
      entityId: entity ? entity.id : '',
      category,
      splitMode,
      fromUserId,
      toUserId,
      splitUserIds: matchedUsers.length > 0 ? matchedUsers.map((u) => u.id) : null
    };
  }

  return { parse };
})();
