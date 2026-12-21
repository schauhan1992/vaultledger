window.KV = window.KV || {};

KV.Secrets = (() => {
  const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const LOWER = 'abcdefghijkmnopqrstuvwxyz';
  const DIGITS = '23456789';
  const SYMBOLS = '!@#$%^&*_-+=?';

  function generatePassword(opts = {}) {
    const len = Math.max(8, Math.min(48, Number(opts.length || 20)));
    const useUpper = opts.upper !== false;
    const useLower = opts.lower !== false;
    const useDigits = opts.digits !== false;
    const useSymbols = opts.symbols !== false;

    let pool = '';
    const guaranteed = [];
    const pick = (str) => {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return str[arr[0] % str.length];
    };

    if (useUpper) { pool += UPPER; guaranteed.push(pick(UPPER)); }
    if (useLower) { pool += LOWER; guaranteed.push(pick(LOWER)); }
    if (useDigits) { pool += DIGITS; guaranteed.push(pick(DIGITS)); }
    if (useSymbols) { pool += SYMBOLS; guaranteed.push(pick(SYMBOLS)); }
    if (!pool) pool = LOWER + DIGITS;

    const chars = [...guaranteed];
    while (chars.length < len) chars.push(pick(pool));

    // Cryptographic Fisher-Yates shuffle
    for (let i = chars.length - 1; i > 0; i--) {
      const r = new Uint32Array(1);
      crypto.getRandomValues(r);
      const j = r[0] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  function maskAccount(acct) {
    const s = String(acct || '').replace(/\s+/g, '');
    if (!s) return '—';
    if (s.length <= 4) return '••••';
    return `${'•'.repeat(Math.min(8, s.length - 4))}${s.slice(-4)}`;
  }

  function safeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return `https://${s}`;
  }

  return { generatePassword, maskAccount, safeUrl };
})();
